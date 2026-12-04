-- 004: new-user timer default + auto-submitted flag.
-- Run in the Supabase SQL editor (the backend never runs SQL).

-- New users now start with 5m Countdown (true). Existing rows keep their saved value.
alter table users alter column default_timer set default true;

-- True when the drill was submitted by the countdown reaching zero.
alter table practice_session add column if not exists auto_submitted boolean not null default false;
