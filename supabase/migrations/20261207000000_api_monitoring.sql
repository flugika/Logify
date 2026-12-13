-- =====================================================================
-- API MONITORING (self-hosted ใน Postgres, ไม่ต้องมีบริการเพิ่ม) + log tail ของ error
-- ต้องรันหลัง 20261206000000_error_monitoring.sql (ใช้ _error_guard, error_groups, error_occurrences)
-- แนวคิด: ไม่เก็บ "ทุก request" แต่เก็บ "ตัวนับต่อนาที ต่อ route/method/status" + histogram ของเวลาตอบสนอง 7 ช่อง
--   -> ขนาดตารางคงที่ ไม่โตตามทราฟฟิก, ไม่มีข้อมูลผู้ใช้ปนเลย, คิด p50/p95/p99 ได้ (ประมาณจาก histogram)
--   ช่อง (ms): <=50 | <=100 | <=250 | <=500 | <=1000 | <=2500 | >2500 (ต้องตรงกับ lib/monitor/api-metrics.ts)
-- เขียน: api_stats_ingest_svc (service_role) · อ่าน: admin_api_summary (admin) · บอท Discord ในอนาคต: api_summary_svc (service_role)
-- =====================================================================
begin;

create table if not exists public.api_stats_minute (
  minute  timestamptz not null,
  route   text not null check (route ~ '^/[A-Za-z0-9/_.:@\[\]-]{0,119}$'),
  method  text not null check (method in ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS')),
  status  smallint not null check (status between 100 and 599),
  n       integer not null check (n >= 1),
  sum_ms  bigint not null default 0 check (sum_ms >= 0),
  max_ms  integer not null default 0 check (max_ms >= 0),
  buckets integer[] not null check (cardinality(buckets) = 7),
  primary key (minute, route, method, status)
);
create index if not exists api_stats_minute_idx on public.api_stats_minute (minute desc);

-- ตัวอย่าง request ที่ช้า (เก็บล่าสุด 300 รายการ)
create table if not exists public.api_slow (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  route  text not null check (route ~ '^/[A-Za-z0-9/_.:@\[\]-]{0,119}$'),
  method text not null check (method in ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS')),
  status smallint not null check (status between 100 and 599),
  ms     integer not null check (ms >= 0)
);
create index if not exists api_slow_at_idx on public.api_slow (at desc);

alter table public.api_stats_minute enable row level security;
alter table public.api_slow         enable row level security;
revoke all on public.api_stats_minute, public.api_slow from public, anon, authenticated;
grant all on public.api_stats_minute, public.api_slow to service_role;

-- ───────────── ตัวช่วย: percentile จาก histogram (ประมาณค่าเชิงเส้นในช่อง, ไม่เกินค่า max ที่เคยเห็น) ─────────────
create or replace function public._hist_pct(p_b bigint[], p_max integer, p_pct numeric) returns integer
language plpgsql immutable set search_path = public as $$
declare
  bounds constant int[] := array[50, 100, 250, 500, 1000, 2500];
  total bigint; target numeric; acc bigint := 0; lo int := 0; hi int; i int; est int;
begin
  if p_b is null or cardinality(p_b) <> 7 then return null; end if;
  select coalesce(sum(x), 0) into total from unnest(p_b) x;
  if total = 0 then return null; end if;
  target := total * p_pct;
  for i in 1..7 loop
    hi := case when i <= 6 then bounds[i] else greatest(coalesce(p_max, 2500), 2500) end;
    if p_b[i] > 0 and acc + p_b[i] >= target then
      est := round(lo + (hi - lo) * ((target - acc) / p_b[i]))::int;
      return case when p_max is null then est else least(est, p_max) end;
    end if;
    acc := acc + p_b[i];
    lo := hi;
  end loop;
  return p_max;
end $$;

-- ───────────── รับตัวนับจากเซิร์ฟเวอร์ (service_role เท่านั้น) ─────────────
create or replace function public.api_stats_ingest_svc(p_rows jsonb, p_slow jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r record; v_min timestamptz := date_trunc('minute', now()); v_ok int := 0; v_skip int := 0;
  c_methods constant text[] := array['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'];
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if _rl_over('apistat:all', 600, 6000) then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;

  for r in select * from jsonb_to_recordset(p_rows)
           as x(route text, method text, status int, n int, sum_ms bigint, max_ms int, buckets int[]) limit 200 loop
    if r.route is null or r.route !~ '^/[A-Za-z0-9/_.:@\[\]-]{0,119}$'
       or r.method is null or not (r.method = any(c_methods))
       or r.status is null or r.status not between 100 and 599
       or r.n is null or r.n not between 1 and 100000
       or r.sum_ms is null or r.sum_ms < 0 or r.max_ms is null or r.max_ms < 0
       or r.buckets is null or cardinality(r.buckets) <> 7
       or exists (select 1 from unnest(r.buckets) b where b is null or b < 0) then
      v_skip := v_skip + 1; continue;
    end if;
    insert into api_stats_minute as s (minute, route, method, status, n, sum_ms, max_ms, buckets)
    values (v_min, r.route, r.method, r.status, r.n, r.sum_ms, r.max_ms, r.buckets)
    on conflict (minute, route, method, status) do update set
      n = s.n + excluded.n, sum_ms = s.sum_ms + excluded.sum_ms, max_ms = greatest(s.max_ms, excluded.max_ms),
      buckets = (select array_agg(a + b order by i) from unnest(s.buckets, excluded.buckets) with ordinality as t(a, b, i));
    v_ok := v_ok + 1;
  end loop;

  if jsonb_typeof(p_slow) = 'array' then
    insert into api_slow (route, method, status, ms)
    select x.route, x.method, x.status, x.ms
      from jsonb_to_recordset(p_slow) as x(route text, method text, status int, ms int)
     where x.route ~ '^/[A-Za-z0-9/_.:@\[\]-]{0,119}$' and x.method = any(c_methods)
       and x.status between 100 and 599 and x.ms between 0 and 600000
     limit 50;
    delete from api_slow where id in (select id from api_slow order by id desc offset 300);
  end if;

  return jsonb_build_object('ok', true, 'rows', v_ok, 'skipped', v_skip);
exception when others then
  return jsonb_build_object('ok', false, 'code', 'invalid');
end $$;

-- ───────────── สรุป (แกนกลาง: ใช้ทั้งหน้า admin และบอท Discord ในอนาคต) ─────────────
create or replace function public._api_summary(p_minutes integer) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_min  int := least(greatest(coalesce(p_minutes, 60), 5), 10080);
  v_from timestamptz := date_trunc('minute', now() - make_interval(mins => least(greatest(coalesce(p_minutes, 60), 5), 10080)));
  v_bin  int := greatest(1, ceil(least(greatest(coalesce(p_minutes, 60), 5), 10080) / 60.0)::int);
  t record; v_hist bigint[]; v_routes jsonb; v_status jsonb; v_line jsonb; v_slow jsonb; v_alerts jsonb;
begin
  select coalesce(sum(n), 0)::bigint as n,
         coalesce(sum(n) filter (where status between 200 and 299), 0)::bigint as s2,
         coalesce(sum(n) filter (where status between 300 and 399), 0)::bigint as s3,
         coalesce(sum(n) filter (where status between 400 and 499), 0)::bigint as s4,
         coalesce(sum(n) filter (where status >= 500), 0)::bigint as s5,
         coalesce(sum(sum_ms), 0)::bigint as sm, coalesce(max(max_ms), 0) as mx
    into t from api_stats_minute where minute >= v_from;

  select array_agg(s order by i) into v_hist
    from (select u.i, sum(u.b)::bigint as s from api_stats_minute m, unnest(m.buckets) with ordinality as u(b, i)
           where m.minute >= v_from group by u.i) x;

  select coalesce(jsonb_agg(jsonb_build_object('status', status, 'n', n) order by n desc), '[]'::jsonb) into v_status
    from (select status, sum(n)::bigint as n from api_stats_minute where minute >= v_from group by status order by 2 desc limit 20) x;

  with base as (select route, method, status, n, sum_ms, max_ms, buckets from api_stats_minute where minute >= v_from),
  agg as (select route, method, sum(n)::bigint as n,
                 coalesce(sum(n) filter (where status between 400 and 499), 0)::bigint as e4,
                 coalesce(sum(n) filter (where status >= 500), 0)::bigint as e5,
                 sum(sum_ms)::bigint as sm, max(max_ms) as mx
            from base group by route, method),
  hist as (select b.route, b.method, u.i, sum(u.b)::bigint as s from base b, unnest(b.buckets) with ordinality as u(b, i) group by 1, 2, 3),
  hh as (select route, method, array_agg(s order by i) as h from hist group by 1, 2)
  select coalesce(jsonb_agg(jsonb_build_object(
           'route', a.route, 'method', a.method, 'n', a.n, 'e4xx', a.e4, 'e5xx', a.e5,
           'avg_ms', round(a.sm::numeric / nullif(a.n, 0)),
           'p50_ms', _hist_pct(hh.h, a.mx, 0.5), 'p95_ms', _hist_pct(hh.h, a.mx, 0.95), 'max_ms', a.mx)
         order by a.n desc), '[]'::jsonb)
    into v_routes
    from (select * from agg order by n desc limit 100) a join hh on hh.route = a.route and hh.method = a.method;

  select coalesce(jsonb_agg(jsonb_build_object(
           't', x.t, 'n', x.n, 's2', x.s2, 's3', x.s3, 's4', x.s4, 's5', x.s5) order by x.t), '[]'::jsonb)
    into v_line
    from (select date_bin(make_interval(mins => v_bin), minute, timestamptz '2000-01-01 00:00+00') as t,
                 sum(n)::bigint as n,
                 coalesce(sum(n) filter (where status between 200 and 299), 0)::bigint as s2,
                 coalesce(sum(n) filter (where status between 300 and 399), 0)::bigint as s3,
                 coalesce(sum(n) filter (where status between 400 and 499), 0)::bigint as s4,
                 coalesce(sum(n) filter (where status >= 500), 0)::bigint as s5
            from api_stats_minute where minute >= v_from group by 1) x;

  select coalesce(jsonb_agg(jsonb_build_object('at', x.at, 'route', x.route, 'method', x.method, 'status', x.status, 'ms', x.ms)
                            order by x.at desc), '[]'::jsonb)
    into v_slow from (select * from api_slow where at >= v_from order by at desc limit 30) x;

  -- เงื่อนไขแจ้งเตือน (ให้บอทใช้ตรงๆ): route ที่มี >= 20 request และ 5xx >= 5% หรือ p95 > 2 วินาที
  select coalesce(jsonb_agg(a), '[]'::jsonb) into v_alerts from (
    select jsonb_build_object('type', '5xx_rate', 'route', e ->> 'route', 'method', e ->> 'method',
                              'n', (e ->> 'n')::int, 'rate', round((e ->> 'e5xx')::numeric / (e ->> 'n')::numeric, 4)) as a
      from jsonb_array_elements(v_routes) e
     where (e ->> 'n')::int >= 20 and (e ->> 'e5xx')::numeric / (e ->> 'n')::numeric >= 0.05
    union all
    select jsonb_build_object('type', 'slow', 'route', e ->> 'route', 'method', e ->> 'method',
                              'n', (e ->> 'n')::int, 'p95_ms', (e ->> 'p95_ms')::int)
      from jsonb_array_elements(v_routes) e
     where (e ->> 'n')::int >= 20 and (e ->> 'p95_ms')::int > 2000) z;

  return jsonb_build_object(
    'window_minutes', v_min, 'bin_minutes', v_bin, 'generated_at', now(),
    'totals', jsonb_build_object('n', t.n, 's2xx', t.s2, 's3xx', t.s3, 's4xx', t.s4, 's5xx', t.s5,
        'avg_ms', case when t.n > 0 then round(t.sm::numeric / t.n) end,
        'p50_ms', _hist_pct(v_hist, t.mx, 0.5), 'p95_ms', _hist_pct(v_hist, t.mx, 0.95),
        'p99_ms', _hist_pct(v_hist, t.mx, 0.99), 'max_ms', t.mx),
    'by_status', v_status, 'routes', v_routes, 'timeline', v_line, 'slow', v_slow, 'alerts', v_alerts);
end $$;

create or replace function public.admin_api_summary(p_minutes integer default 60) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _error_guard();
  return _api_summary(p_minutes);
end $$;

-- สำหรับบอท Discord / cron ในอนาคต: select api_summary_svc(5) แล้วดู 'alerts'
create or replace function public.api_summary_svc(p_minutes integer default 5) returns jsonb
language sql stable security definer set search_path = public as $$
  select public._api_summary(p_minutes);
$$;

-- ───────────── log tail ของ error (ต่อ occurrence, เรียงเก่า -> ใหม่) ─────────────
-- p_after = 0: ล่าสุด p_limit รายการ · p_after > 0: เฉพาะที่ id มากกว่า (ใช้ poll ต่อเนื่อง)
create or replace function public.admin_errors_tail(p_after bigint default 0, p_limit integer default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_lim int := least(greatest(coalesce(p_limit, 100), 1), 200); v_after bigint := greatest(coalesce(p_after, 0), 0); v jsonb;
begin
  perform _error_guard();
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'at', x.at, 'group_id', x.group_id, 'kind', x.kind, 'name', x.name, 'message', x.message,
           'url', x.url, 'locale', x.locale, 'release', x.release, 'status', x.status, 'count', x.count,
           'fp', left(x.fingerprint, 8)) order by x.id), '[]'::jsonb)
    into v
    from (select o.id, o.at, o.group_id, g.kind, g.name, g.message, o.url, o.locale, o.release, g.status, g.count, g.fingerprint
            from error_occurrences o join error_groups g on g.id = o.group_id
           where v_after = 0 or o.id > v_after
           order by case when v_after = 0 then -o.id else o.id end
           limit v_lim) x;
  return v;
end $$;

create or replace function public.api_stats_purge() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from api_stats_minute where minute < now() - interval '14 days';
  delete from api_slow where at < now() - interval '14 days';
end $$;

-- ───────────── สิทธิ์ ─────────────
revoke all on function public._hist_pct(bigint[], integer, numeric) from public, anon, authenticated;
revoke all on function public._api_summary(integer) from public, anon, authenticated;
revoke all on function public.api_stats_ingest_svc(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.api_stats_ingest_svc(jsonb, jsonb) to service_role;
revoke all on function public.api_summary_svc(integer) from public, anon, authenticated;
grant execute on function public.api_summary_svc(integer) to service_role;
revoke all on function public.api_stats_purge() from public, anon, authenticated;
grant execute on function public.api_stats_purge() to service_role;
revoke all on function public.admin_api_summary(integer) from public, anon;
grant execute on function public.admin_api_summary(integer) to authenticated;
revoke all on function public.admin_errors_tail(bigint, integer) from public, anon;
grant execute on function public.admin_errors_tail(bigint, integer) to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('api-stats-purge', '50 20 * * *', 'select public.api_stats_purge()');
  end if;
exception when others then null; end $$;

commit;

-- ---------------- ROLLBACK ----------------
-- select cron.unschedule('api-stats-purge');
-- drop function if exists public.api_stats_ingest_svc(jsonb,jsonb), public.api_summary_svc(integer), public.admin_api_summary(integer),
--   public.admin_errors_tail(bigint,integer), public.api_stats_purge(), public._api_summary(integer), public._hist_pct(bigint[],integer,numeric);
-- drop table public.api_slow, public.api_stats_minute;
