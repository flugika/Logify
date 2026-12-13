-- DB-SEC-03: wrapper *_svc ต้องคืน identity เดิมก่อน return
-- (ถ้าฟังก์ชันข้างใน raise ค่า set_config แบบ local จะถูก rollback ไปพร้อม (sub)transaction อยู่แล้ว)
-- create or replace คงสิทธิ์ grant/revoke เดิมไว้
begin;

create or replace function public.record_view_svc(
  p_user uuid, p_article_id uuid, p_actor text, p_dwell_ms integer, p_scroll_pct integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_sub    text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_claims text := coalesce(current_setting('request.jwt.claims', true), '');
  v_result boolean;
begin
  perform public._as_user(p_user);
  v_result := public.record_view(p_article_id, p_actor, p_dwell_ms, p_scroll_pct);
  perform set_config('request.jwt.claim.sub', v_sub, true);
  perform set_config('request.jwt.claims', v_claims, true);
  return v_result;
end $$;

create or replace function public.record_share_svc(
  p_user uuid, p_article_id uuid, p_action text, p_actor text, p_meta jsonb default '{}'::jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_sub    text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_claims text := coalesce(current_setting('request.jwt.claims', true), '');
  v_result boolean;
begin
  perform public._as_user(p_user);
  v_result := public.record_share(p_article_id, p_action, p_actor, p_meta);
  perform set_config('request.jwt.claim.sub', v_sub, true);
  perform set_config('request.jwt.claims', v_claims, true);
  return v_result;
end $$;

create or replace function public.create_share_link_svc(
  p_user uuid, p_article_id uuid, p_query text, p_actor text, p_sig text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_sub    text := coalesce(current_setting('request.jwt.claim.sub', true), '');
  v_claims text := coalesce(current_setting('request.jwt.claims', true), '');
  v_result text;
begin
  perform public._as_user(p_user);
  v_result := public.create_share_link(p_article_id, p_query, p_actor, p_sig);
  perform set_config('request.jwt.claim.sub', v_sub, true);
  perform set_config('request.jwt.claims', v_claims, true);
  return v_result;
end $$;

commit;
