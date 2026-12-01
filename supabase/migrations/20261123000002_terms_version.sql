-- =====================================================================
-- บันทึกเวอร์ชันข้อกำหนดที่ผู้ใช้ยอมรับตอนสมัคร
-- ต้องรันหลัง 20261121000001_sec_p1_integrity.sql (ฟังก์ชัน handle_new_user ด้านล่างต่อยอดจากฉบับนั้น)
-- เวลายอมรับ = เวลาของ server (client ส่งมาได้แค่ "เวอร์ชัน" ซึ่งต้องเป็นรูปแบบ YYYY-MM-DD)
-- =====================================================================
begin;

alter table public.user_settings
  add column if not exists terms_version text
  check (terms_version is null or terms_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$');

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  v_username text; v_base text; v_pen text; v_try int := 0; v_terms text;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username !~ '^[a-z0-9_]{3,20}$' then
    v_username := left(regexp_replace(lower(split_part(coalesce(new.email, ''), '@', 1)), '[^a-z0-9_]', '', 'g'), 14);
    if char_length(v_username) < 3 then v_username := 'user'; end if;
  end if;
  v_base := left(v_username, 14);

  while exists (select 1 from public.users where username = v_username)
     or exists (select 1 from public.reserved_names where lower(name::text) = v_username)
     or exists (select 1 from public.user_name_history where old_username = v_username) loop
    v_try := v_try + 1;
    v_username := v_base || '_' ||
      case when v_try < 20 then (floor(random() * 9000) + 1000)::int::text
           else substr(md5(random()::text || clock_timestamp()::text), 1, 5) end;
    exit when v_try > 40;
  end loop;

  v_pen := btrim(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'pen_name'), ''),
                          nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                          nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), v_username));
  v_pen := btrim(left(v_pen, 40));
  if char_length(v_pen) < 2 then v_pen := v_username; end if;

  v_try := 0;
  while exists (select 1 from public.users where pen_name = v_pen::extensions.citext)
     or exists (select 1 from public.reserved_names where lower(name::text) = lower(v_pen)) loop
    v_try := v_try + 1;
    v_pen := btrim(left(v_pen, 34)) || ' ' || substr(md5(random()::text || clock_timestamp()::text), 1, 4);
    exit when v_try > 20;
  end loop;

  insert into public.users(id, username, pen_name) values (new.id, v_username, v_pen);

  v_terms := new.raw_user_meta_data ->> 'terms_version';
  if v_terms is not null and v_terms !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then v_terms := null; end if;
  insert into public.user_settings(user_id, terms_accepted_at, terms_version)
  values (new.id, case when v_terms is not null then now() end, v_terms);
  return new;
end $$;

commit;
-- ROLLBACK: รัน handle_new_user ของ 20261121000001_sec_p1_integrity.sql ส่วนที่ 4 ซ้ำ
