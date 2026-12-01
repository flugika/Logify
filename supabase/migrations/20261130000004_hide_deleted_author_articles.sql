-- DB-PROF-05 / F-NEW-18: articles of a soft-deleted user (users.deleted_at is not null) must not stay readable
-- by anon or by other users. The author themself and moderators keep access (unchanged).
--
-- The check lives in a SECURITY DEFINER helper so it does not depend on the caller's RLS / column grants on public.users.
-- (If you add this function to the executable snapshots in tests/db/__snapshots__, update them with `vitest -u`.)
begin;

create or replace function public._author_active(p_author uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where id = p_author and deleted_at is null);
$$;

revoke all on function public._author_active(uuid) from public;
grant execute on function public._author_active(uuid) to anon, authenticated, service_role;

-- ALTER POLICY keeps the roles the policy was created for; only the USING expression changes.
alter policy articles_read on public.articles using (
  (author_id = (select auth.uid()))
  or (select is_moderator())
  or (
    status = 'published'::content_status
    and deleted_at is null
    and public._author_active(author_id)
    and (
      visibility = 'public'::article_visibility
      or (visibility = 'followers'::article_visibility
          and exists (select 1 from follows f
                       where f.follower_id = (select auth.uid()) and f.following_id = articles.author_id))
    )
  )
);

commit;
