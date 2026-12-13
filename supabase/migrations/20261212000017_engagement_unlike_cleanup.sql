-- F-B4-10 / DB-ENG-06: unlike / unsave returned not_found (and left the row) once the article became private or was deleted,
-- so users could not remove their own like/save. Now only turning something ON requires a public, published, non-deleted article;
-- turning it OFF only requires that the article row exists.
--
-- Patches the LIVE function bodies instead of re-declaring them, so whatever later migrations added (feature gates, rate-limit
-- keys, ...) is kept. It fails loudly if the expected check is not found, instead of silently doing nothing.
do $mig$
declare
  v_fn  text;
  v_def text;
  v_new text;
  c_old constant text := $re$where id = p_article_id and deleted_at is null\s+and status = 'published' and visibility = 'public';$re$;
  c_new constant text := E'where id = p_article_id\n     and (not p_on or (deleted_at is null and status = ''published'' and visibility = ''public''));';
begin
  foreach v_fn in array array['public.set_article_like(uuid, boolean)', 'public.set_article_save(uuid, boolean)'] loop
    v_def := pg_get_functiondef(to_regprocedure(v_fn));
    if position('not p_on or (deleted_at is null' in v_def) > 0 then continue; end if;   -- already patched
    v_new := regexp_replace(v_def, c_old, c_new);
    if v_new = v_def then
      raise exception 'F-B4-10: expected visibility check not found in %; send pg_get_functiondef output', v_fn;
    end if;
    execute v_new;
  end loop;
end
$mig$;
