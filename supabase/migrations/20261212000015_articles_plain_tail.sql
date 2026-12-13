-- F-NEW-30: getMyDrafts selected the whole plain_text of up to 60 drafts just to show a 160-char tail.
-- plain_tail = the last 800 characters, kept in sync by Postgres itself (generated column), so no trigger and
-- no change to create_article / update_article (they never list it). 800 is far more than the 4 lines / 160 chars
-- the UI needs; whitespace-heavy endings are still covered because tailOf trims and collapses them client-side.
alter table public.articles
  add column if not exists plain_tail text generated always as (right(plain_text, 800)) stored;

-- column-level SELECT model (sec_p3_hide_review_flags): every non-hidden column must be granted explicitly (DB-RLS-05). plain_tail is a slice of plain_text, which anon can already read.
grant select (plain_tail) on public.articles to anon, authenticated;
