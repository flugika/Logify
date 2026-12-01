create or replace function public.admin_delete_tracks(p_ids uuid[])
returns int language plpgsql security definer set search_path = public, extensions as $$
declare v_n int;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  delete from public.music_tracks where id = any(p_ids);
  get diagnostics v_n = row_count;
  perform public.log_moderation('music_track.delete', 'music_track', null,
                                'deleted ' || v_n || ' tracks');
  return v_n;
end $$;

revoke execute on function public.admin_delete_tracks(uuid[]) from public, anon;
grant  execute on function public.admin_delete_tracks(uuid[]) to authenticated;