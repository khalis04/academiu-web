-- Academiu backend — atomic writes.
-- supabase-py has no transactions, so the two multi-row actions run as SQL functions.
-- Business rules stay in Python; the caller passes already-computed values.
-- Safe to re-run: create or replace.
-- Run this file in the Supabase SQL editor yourself. The backend never runs SQL.

-- Archive the current season, reset stars and streaks, and open a new season.
-- The final tier is read from system_config.tiers inside the same transaction.
create or replace function start_season(
  p_user_id uuid,
  p_name text,
  p_years int,
  p_months int
) returns uuid
language plpgsql
as $$
declare
  v_stars int;
  v_tier text;
  v_season_id uuid;
begin
  select total_stars into v_stars
    from users
   where user_id = p_user_id
   for update;

  if not found then
    raise exception 'USER_NOT_FOUND' using errcode = 'P0002';
  end if;

  select t->>'name' into v_tier
    from system_config, jsonb_array_elements(tiers) t
   where (t->>'min')::int <= v_stars
   order by (t->>'min')::int desc
   limit 1;

  update season
     set is_current = false,
         ended_at = now(),
         final_stars = v_stars,
         final_tier = v_tier
   where user_id = p_user_id
     and is_current;

  update users
     set total_stars = 0,
         win_streak = 0,
         loss_streak = 0
   where user_id = p_user_id;

  insert into season (user_id, name, duration_years, duration_months)
  values (p_user_id, p_name, p_years, p_months)
  returning season_id into v_season_id;

  return v_season_id;
end;
$$;

-- Write the attempts, mark the drill submitted, and update the user in one transaction.
-- p_attempts: [{"questionId": uuid, "studentAnswer": text, "isCorrect": bool}]
-- p_result:   {correctCount, totalQuestions, score, starsEarned, starDelta, streakEvent, timeSpentSeconds}
-- shortcut: streak values are computed in Python from a read that may be stale; two simultaneous
--   submits by one user could lose a streak update. Move the streak rules into SQL if that ever happens.
create or replace function submit_drill(
  p_user_id uuid,
  p_session_id uuid,
  p_attempts jsonb,
  p_result jsonb
) returns jsonb
language plpgsql
as $$
declare
  v_status text;
  v_stars int;
  v_win int;
  v_loss int;
begin
  select status into v_status
    from practice_session
   where session_id = p_session_id
     and user_id = p_user_id
   for update;

  if not found then
    raise exception 'DRILL_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_status <> 'in_progress' then
    raise exception 'DRILL_ALREADY_SUBMITTED' using errcode = 'P0001';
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
   where session_id = p_session_id;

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
