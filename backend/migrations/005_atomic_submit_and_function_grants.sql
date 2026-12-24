-- 005: atomic drill submit + execute grants on every public-schema function.
-- Run this in the Supabase SQL editor. Safe to re-run (create or replace / revoke / grant).
--
-- BREAKING for anyone calling these functions directly through PostgREST with an
-- anon or authenticated key. The backend uses the service-role key, so the API
-- keeps working. If another client calls supabase.rpc('submit_drill' | 'start_season'),
-- that client must move behind the API.

-- 1. submit_drill: claim the session with a conditional update before writing anything.
--    A second concurrent submit updates 0 rows and gets DRILL_ALREADY_SUBMITTED.
--    The route maps that to 409 and DRILL_NOT_FOUND to 404.
create or replace function submit_drill(
  p_user_id uuid,
  p_session_id uuid,
  p_attempts jsonb,
  p_result jsonb
) returns jsonb
language plpgsql
as $$
declare
  v_session_id uuid;
  v_stars int;
  v_win int;
  v_loss int;
begin
  update practice_session
     set status = 'submitted',
         submitted_at = now(),
         correct_count = (p_result->>'correctCount')::int,
         total_questions = (p_result->>'totalQuestions')::int,
         score = (p_result->>'score')::numeric,
         stars_earned = (p_result->>'starsEarned')::int,
         star_delta = (p_result->>'starDelta')::int,
         streak_event = p_result->>'streakEvent',
         time_spent_seconds = (p_result->>'timeSpentSeconds')::int
   where session_id = p_session_id
     and user_id = p_user_id
     and status = 'in_progress'
   returning session_id into v_session_id;

  if v_session_id is null then
    if exists (
      select 1 from practice_session
       where session_id = p_session_id and user_id = p_user_id
    ) then
      raise exception 'DRILL_ALREADY_SUBMITTED' using errcode = 'P0001';
    end if;
    raise exception 'DRILL_NOT_FOUND' using errcode = 'P0002';
  end if;

  -- Every answered question must belong to this drill.
  if (
    select count(*)
      from jsonb_array_elements(p_attempts) a
      join question q
        on q.question_id = (a->>'questionId')::uuid
       and q.session_id = p_session_id
  ) <> jsonb_array_length(p_attempts) then
    raise exception 'INVALID_QUESTION' using errcode = 'P0001';
  end if;

  insert into practice_attempt (practice_id, user_id, question_id, session_id, student_answer, is_correct, answer_at)
  select gen_random_uuid(),
         p_user_id,
         (a->>'questionId')::uuid,
         p_session_id,
         a->>'studentAnswer',
         (a->>'isCorrect')::boolean,
         now()
    from jsonb_array_elements(p_attempts) a;

  update users
     set total_stars = greatest(0, total_stars + (p_result->>'starDelta')::int),
         win_streak = (p_result->>'winStreak')::int,
         loss_streak = (p_result->>'lossStreak')::int
   where user_id = p_user_id
  returning total_stars, win_streak, loss_streak into v_stars, v_win, v_loss;

  return jsonb_build_object(
    'totalStars', v_stars,
    'winStreak', v_win,
    'lossStreak', v_loss
  );
end;
$$;

-- 2. Functions in the public schema are callable through PostgREST by default.
--    Revoke that from public/anon/authenticated and keep it for the backend only.
--    BREAKING: see the header.
do $$
declare
  f record;
  has_anon boolean;
  has_service boolean;
begin
  select exists (select 1 from pg_roles where rolname = 'anon') into has_anon;
  select exists (select 1 from pg_roles where rolname = 'service_role') into has_service;

  for f in
    select p.oid::regprocedure as signature
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
  loop
    execute format('revoke all on function %s from public', f.signature);
    if has_anon then
      execute format('revoke all on function %s from anon, authenticated', f.signature);
    end if;
    if has_service then
      execute format('grant execute on function %s to service_role', f.signature);
    end if;
  end loop;
end $$;
