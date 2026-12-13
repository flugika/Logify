with target as (
  select p.proname, p.prosrc
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and p.proname like 'admin\_%'
    and p.prosrc !~* '(is_admin|is_moderator)'
)
select h.proname as helper,
       string_agg(distinct t.proname, ', ') as used_by,
       pg_get_functiondef(h.oid) as definition
from target t
join pg_proc h on t.prosrc ~* ('\m' || h.proname || '\s*\(')
join pg_namespace hn on hn.oid = h.pronamespace and hn.nspname = 'public'
where h.proname <> t.proname
group by h.oid, h.proname;