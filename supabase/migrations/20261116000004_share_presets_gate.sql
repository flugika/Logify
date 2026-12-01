-- save_share_preset ต้องเป็นผู้ที่มีฟีเจอร์ share.presets (ตรวจซ้ำที่ DB กันเรียก RPC ตรง ๆ)
-- ใช้ my_entitlements() เดียวกับฝั่งแอป จึงรวม override รายคนและวันหมดอายุไว้แล้ว
-- error 'feature_required:share.presets' ถูกแปลงกลับเป็น key ด้วย featureFromDbError()
create or replace function public.save_share_preset(p_name text, p_q text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 24);
  v_id uuid;
begin
  if v_uid is null or v_name = '' or p_q is null or char_length(p_q) > 700 or p_q !~ '^[A-Za-z0-9=&._%-]+$' then return null; end if;
  if coalesce((public.my_entitlements() -> 'features' -> 'share.presets' ->> 'enabled')::boolean, false) is not true then
    raise exception 'feature_required:share.presets';
  end if;
  update share_presets set q = p_q where user_id = v_uid and lower(name) = lower(v_name) returning id into v_id;
  if v_id is not null then return v_id; end if;
  if (select count(*) from share_presets where user_id = v_uid) >= 12 then raise exception 'preset_limit'; end if;
  insert into share_presets (user_id, name, q) values (v_uid, v_name, p_q) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.save_share_preset(text, text) from public;
grant execute on function public.save_share_preset(text, text) to authenticated;
