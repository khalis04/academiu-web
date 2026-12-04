-- practice_attempt FKs had no cascade, which blocked deleting a drill or a subject.
-- Constraint names are unknown, so drop by column lookup, then re-add with cascade.
-- Safe to run twice: the lookup drops whatever exists; the adds use fixed names.
do $$
declare
  c record;
begin
  for c in
    select conrelid::regclass as tbl, conname
    from pg_constraint
    where contype = 'f'
      and conrelid = 'practice_attempt'::regclass
      and (
        conkey[1] = (select attnum from pg_attribute
                      where attrelid = 'practice_attempt'::regclass and attname = 'question_id')
        or conkey[1] = (select attnum from pg_attribute
                         where attrelid = 'practice_attempt'::regclass and attname = 'session_id')
      )
  loop
    execute format('alter table %s drop constraint %I', c.tbl, c.conname);
  end loop;
end $$;

alter table practice_attempt
  add constraint practice_attempt_question_id_fkey
    foreign key (question_id) references question(question_id) on delete cascade;

alter table practice_attempt
  add constraint practice_attempt_session_id_fkey
    foreign key (session_id) references practice_session(session_id) on delete cascade;
