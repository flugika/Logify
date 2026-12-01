-- F-B7-01 (SSRF): cron/dispatch-push POSTs from our server to push_subscriptions.endpoint, which the user chooses.
-- Only real browser push services are accepted now. Keep this list in sync with
-- apps/web/src/features/notifications/lib/push-endpoint.ts.
-- Also closes DB-NOTIF-46 (oversized p256dh / auth).
begin;

-- Stored endpoints that are not a push service would still be POSTed to by the cron: drop them.
-- (Affected users simply re-subscribe the next time they enable push.)
delete from public.push_subscriptions
 where endpoint !~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com)(:443)?/[^[:space:]]*$';

create or replace function public.push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_endpoint is null
     or char_length(p_endpoint) > 1000
     or p_endpoint !~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+(\.[a-z0-9-]+)*\.notify\.windows\.com)(:443)?/[^[:space:]]*$'
  then raise exception 'bad_endpoint'; end if;
  if p_p256dh is null or p_auth is null
     or char_length(p_p256dh) not between 1 and 128
     or char_length(p_auth) not between 1 and 64
  then raise exception 'bad_keys'; end if;
  if _rl_over('pushsub:' || v_uid, 5, 20) then raise exception 'rate_limited'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, ua)
  values (v_uid, p_endpoint, p_p256dh, p_auth, left(p_ua, 200))
  on conflict (endpoint) do update set user_id = v_uid, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua;
  -- เก็บไม่เกิน 10 อุปกรณ์ต่อคน (ตัดอันเก่าสุด)
  delete from push_subscriptions where id in (
    select id from push_subscriptions where user_id = v_uid order by created_at desc offset 10);
end $$;

commit;
