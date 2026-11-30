-- Academiu backend — schema extensions for the frontend at commit 17a9fca.
-- Safe to run twice: every statement is guarded.
-- Lines marked "CHECK:" change an existing constraint or existing data. Review those first.
-- Run this file in the Supabase SQL editor yourself. The backend never runs SQL.

-- 1. users: progress and preferences
alter table users
  add column if not exists total_stars int not null default 0 check (total_stars >= 0),
  add column if not exists win_streak int not null default 0 check (win_streak >= 0),
  add column if not exists loss_streak int not null default 0 check (loss_streak >= 0),
  add column if not exists default_format text not null default 'MCQ'
    check (default_format in ('MCQ','FILL_BLANK')),
  add column if not exists default_timer boolean not null default false,
  add column if not exists daily_reminder boolean not null default false;

-- 2. season
create table if not exists season (
  season_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(user_id) on delete cascade,
  name text not null,
  duration_years int not null default 0 check (duration_years >= 0),
  duration_months int not null default 0 check (duration_months between 0 and 11),
  is_current boolean not null default true,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  final_stars int,
  final_tier text,
  check (duration_years + duration_months > 0)
);
create unique index if not exists one_current_season_per_user
  on season (user_id) where is_current;

-- 3. subject
create table if not exists subject (
  subject_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(user_id) on delete cascade,
  season_id uuid not null references season(season_id) on delete cascade,
  name text not null,
  credit_hours int check (credit_hours is null or credit_hours > 0),
  created_at timestamptz not null default now()
);
create unique index if not exists subject_unique_name_per_season
  on subject (season_id, lower(name));

-- 4. practice_session: drill details and result
alter table practice_session
  add column if not exists season_id uuid references season(season_id) on delete set null,
  add column if not exists subject_id uuid references subject(subject_id) on delete cascade,
  add column if not exists subtopic text,
  add column if not exists format text check (format in ('MCQ','FILL_BLANK')),
  add column if not exists file_names text,
  add column if not exists timer_on boolean not null default false,
  add column if not exists status text not null default 'in_progress'
    check (status in ('in_progress','submitted')),
  add column if not exists submitted_at timestamptz,
  add column if not exists time_spent_seconds int check (time_spent_seconds >= 0),
  add column if not exists correct_count int,
  add column if not exists total_questions int,
  add column if not exists score numeric check (score between 0 and 100),
  add column if not exists stars_earned int check (stars_earned between 0 and 3),
  add column if not exists star_delta int,
  add column if not exists streak_event text,
  add column if not exists note text;

-- 5. question: belongs to a drill, supports fill-in-the-blank
alter table question
  add column if not exists session_id uuid references practice_session(session_id) on delete cascade,
  add column if not exists subtopic text,
  add column if not exists format text not null default 'MCQ' check (format in ('MCQ','FILL_BLANK')),
  add column if not exists explanation text,
  add column if not exists position int;

-- CHECK: options become nullable so fill-in-the-blank rows are valid.
alter table question
  alter column option_a drop not null,
  alter column option_b drop not null,
  alter column option_c drop not null,
  alter column option_d drop not null;

-- CHECK: removes any existing A-D restriction on the answer columns.
-- Constraint names are unknown, so find them by column instead of by name.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass as tbl, conname
    from pg_constraint
    where contype = 'c'
      and conrelid in ('question'::regclass, 'practice_attempt'::regclass)
      and pg_get_constraintdef(oid) ~* '(correct_answer|student_answer)'
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

-- MCQ keeps four options and an A-D answer; fill-in-the-blank stores the text answer in correct_answer.
alter table question drop constraint if exists question_format_answer_check;
alter table question add constraint question_format_answer_check check (
  (format = 'MCQ'
    and correct_answer in ('A','B','C','D')
    and option_a is not null and option_b is not null
    and option_c is not null and option_d is not null)
  or format = 'FILL_BLANK'
);

-- 6. practice_attempt: allow free-text answers (the old constraint is dropped above)

-- 7. system_config: one row
create table if not exists system_config (
  id int primary key default 1 check (id = 1),
  pass_target int not null default 60 check (pass_target between 10 and 100),
  win_streak_trigger int not null default 5 check (win_streak_trigger >= 2),
  loss_streak_trigger int not null default 2 check (loss_streak_trigger >= 2),
  min_questions int not null default 10 check (min_questions >= 5),
  countdown_minutes int not null default 5 check (countdown_minutes >= 1),
  announcement text not null default '',
  maintenance_mode boolean not null default false,
  tiers jsonb not null default
    '[{"name":"Warrior","min":0},{"name":"Elite","min":15},{"name":"Master","min":30},
      {"name":"Grandmaster","min":45},{"name":"Epic","min":60},{"name":"Legend","min":75},
      {"name":"Mythic","min":100}]'::jsonb,
  updated_at timestamptz not null default now()
);
insert into system_config (id) values (1) on conflict (id) do nothing;

-- 8. audit_log: append-only through the API (no update or delete endpoint).
-- The service key can still change rows, so append-only is an API guarantee, not a database one.
create table if not exists audit_log (
  log_id uuid primary key default gen_random_uuid(),
  admin_user_id uuid references users(user_id) on delete set null,
  admin_email text not null,
  action text not null,
  details text not null default '',
  severity text not null default 'info' check (severity in ('info','warn','danger')),
  created_at timestamptz not null default now()
);

-- 9. row level security on the new tables (the backend's secret key bypasses it)
alter table season enable row level security;
alter table subject enable row level security;
alter table system_config enable row level security;
alter table audit_log enable row level security;
