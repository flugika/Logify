-- ลบบทความ (soft delete) โดยเจ้าของเท่านั้น
-- ใช้ RPC แทน UPDATE ตรงๆ จาก client เพราะ 20261025000001_revoke_table_wide_article_grants
-- ถอน grant ระดับตารางไปแล้ว จึงไม่มีใครรับประกันว่า role authenticated แก้คอลัมน์ deleted_at ได้
-- ทำงานได้ทั้งฉบับร่างและที่เผยแพร่แล้ว; p_only_draft = true จำกัดเฉพาะฉบับร่าง (ใช้กับปุ่มลบในหน้า drafts)

create or replace function public.delete_article(p_id uuid, p_only_draft boolean default false)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_n   integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  update public.articles
     set deleted_at = now()
   where id = p_id
     and author_id = v_uid
     and deleted_at is null
     and (not p_only_draft or status = 'draft');

  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.delete_article(uuid, boolean) from public, anon;
grant execute on function public.delete_article(uuid, boolean) to authenticated;
