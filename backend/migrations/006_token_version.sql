-- 006: revocable sessions.
-- Every JWT carries "tv"; get_current_user rejects a token whose tv is older
-- than users.token_version. Existing tokens have no tv and are treated as 0,
-- so nobody is logged out by running this migration.
--
-- Safe to re-run.
alter table users
  add column if not exists token_version int not null default 0;
