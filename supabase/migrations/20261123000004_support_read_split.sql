-- =====================================================================
-- แยก "เปิดดู" ออกจาก "เขียน": เดิม admin_support_get เปลี่ยนสถานะ new -> read และ log ทุกครั้งที่เปิดดู
-- ผลคือแค่เปิดหน้า/รีเฟรช/React Strict Mode ก็ทำให้ตั๋วกลายเป็น "อ่านแล้ว"
-- ใหม่:
--   admin_support_get          อ่านอย่างเดียว ไม่คืนอีเมล
--   admin_support_mark_read    ติ๊กอ่านแล้ว (UI เรียกเมื่อเปิดค้างจริง ~2 วินาที)
--   admin_support_reveal_email คืนอีเมลเมื่อกดแสดง + บันทึกประวัติ (ซ้ำภายใน 1 ชม. ไม่บันทึกซ้ำ)
-- รันหลัง 20261123000001_support.sql
-- =====================================================================
begin;

create or replace function public.admin_support_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t support_tickets;
begin
  perform _support_guard();
  select * into t from support_tickets where id = p_id;
  if not found then raise exception 'ticket_not_found'; end if;
  if t.deleted_at is not null and not public.is_admin() then raise exception 'ticket_not_found'; end if;

  return jsonb_build_object(
    'item', _support_item(p_id),
    'body', t.body, 'has_email', t.email is not null, 'locale', t.locale, 'context', t.context,
    'author', (select jsonb_build_object('username', u.username::text, 'pen_name', u.pen_name::text)
                 from users u where u.id = t.user_id),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'actor_name', ua.pen_name::text, 'action', e.action,
               'from_status', e.from_status, 'to_status', e.to_status, 'note', e.note, 'at', e.at)
             order by e.at, e.id)
        from support_events e left join users ua on ua.id = e.actor_id
       where e.ticket_id = p_id), '[]'::jsonb));
end $$;

create or replace function public.admin_support_mark_read(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard();
begin
  update support_tickets set status = 'read', read_at = now(), read_by = v_uid
   where id = p_id and deleted_at is null and status = 'new';
  if found then
    perform _support_event(p_id, v_uid, 'read', 'new', 'read');
  elsif not exists (select 1 from support_tickets where id = p_id and deleted_at is null) then
    raise exception 'ticket_not_found';
  end if;
  return _support_item(p_id);
end $$;

create or replace function public.admin_support_reveal_email(p_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := _support_guard(); v_email text;
begin
  select email into v_email from support_tickets
   where id = p_id and (deleted_at is null or public.is_admin());
  if not found then raise exception 'ticket_not_found'; end if;

  if v_email is not null and not exists (
       select 1 from support_events
        where ticket_id = p_id and actor_id = v_uid and action = 'view' and at > now() - interval '1 hour') then
    perform _support_event(p_id, v_uid, 'view');
  end if;
  return v_email;
end $$;

revoke all on function public.admin_support_get(uuid)           from public, anon;
revoke all on function public.admin_support_mark_read(uuid)     from public, anon;
revoke all on function public.admin_support_reveal_email(uuid)  from public, anon;
grant execute on function public.admin_support_get(uuid)          to authenticated;
grant execute on function public.admin_support_mark_read(uuid)    to authenticated;
grant execute on function public.admin_support_reveal_email(uuid) to authenticated;

commit;
-- ROLLBACK: รัน admin_support_get จาก 20261123000001_support.sql ซ้ำ (แล้ว drop สองฟังก์ชันใหม่)
