-- DB-ART-01b: ข้อความที่มีแต่ช่องว่าง/ขึ้นบรรทัดใหม่ = ว่าง
begin;

create or replace function public.articles_guard()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare v_becoming_published boolean;
begin
  if tg_op = 'INSERT' then
    if new.status in ('hidden','removed') then new.status := 'draft'; end if;
    v_becoming_published := new.status = 'published';
  else
    if new.status is distinct from old.status and auth.uid() is not null and not public.is_moderator()
       and (new.status in ('hidden','removed') or old.status in ('hidden','removed')) then
      raise exception 'status change not allowed' using errcode = '42501';
    end if;
    -- NEW: ลบแล้วกู้เองไม่ได้ (กัน PATCH deleted_at = null ข้ามการลบของแอดมิน)
    if old.deleted_at is not null and new.deleted_at is null
       and auth.uid() is not null and not public.is_moderator() then
      raise exception 'restore not allowed' using errcode = '42501';
    end if;
    new.updated_at := now();
    v_becoming_published := new.status = 'published' and old.status is distinct from 'published';
  end if;

  if v_becoming_published and auth.uid() is not null then
    if new.ownership_confirmed_at is null then raise exception 'ownership_required'; end if;
    if coalesce(new.plain_text, '') !~ '[^[:space:]]' then raise exception 'empty_content'; end if;
  end if;

  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end $$;

commit;
