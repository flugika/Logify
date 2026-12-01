-- Clients never need TRUNCATE / TRIGGER / REFERENCES. RLS does not apply to TRUNCATE.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;
