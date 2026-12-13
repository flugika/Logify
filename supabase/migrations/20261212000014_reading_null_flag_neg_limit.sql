-- F-B7-02 (DB-READ-23): set_reading_personalization(null) hit user_settings.personalize NOT NULL -> raw 23502.
--   Now returns {ok:false, code:'invalid'} like the other failures.
-- F-B7-03 (DB-READ-43): feed_for_you(p_limit < 0) raised "LIMIT must not be negative".
--   Now clamps to 0 (returns nothing), same as p_offset.
-- Only these two lines differ from 20261119000000_reading_profile.sql; signatures, grants and security flags are unchanged.

create or replace function public.set_reading_personalization(p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'code', 'login'); end if;
  if p_on is null then return jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if _rl_over('rprof:' || v_uid, 6, 30) then return jsonb_build_object('ok', false, 'code', 'rate_limited'); end if;

  insert into user_settings (user_id, personalize) values (v_uid, p_on)
  on conflict (user_id) do update set personalize = excluded.personalize, updated_at = now();

  if p_on then
    perform public._rebuild_reading_profile(array[v_uid]);
  else
    delete from user_mood_affinity     where user_id = v_uid;
    delete from user_category_affinity where user_id = v_uid;
    delete from user_reading_profile   where user_id = v_uid;
  end if;
  return jsonb_build_object('ok', true, 'on', p_on);
end $$;

create or replace function public.feed_for_you(p_limit int default 24, p_offset int default 0, p_lang text default null)
returns table (article_id uuid, feed_score double precision, reason text, mood_id smallint)
language plpgsql stable security definer set search_path = public, extensions as $$
#variable_conflict use_column
declare
  v_uid   uuid := auth.uid();
  v_mass  double precision;
  v_conf  double precision;
  v_max_m double precision;
  v_max_c double precision;
  v_day   text := to_char((now() at time zone 'utc')::date, 'YYYY-MM-DD');
begin
  if v_uid is null then return; end if;

  select p.mass_long into v_mass
    from user_reading_profile p join user_settings s using (user_id)
   where p.user_id = v_uid and s.personalize;
  if v_mass is null or v_mass <= 0 then return; end if;   -- ไม่มีข้อมูล = ให้แอปถอยไปใช้ trending

  v_conf := least(1.0, v_mass / 16.0);
  select max(score) into v_max_m from user_mood_affinity     where user_id = v_uid;
  select max(score) into v_max_c from user_category_affinity where user_id = v_uid;

  return query
  with cand as (
    select a.id, a.category_id, a.published_at, coalesce(t.score, 0)::float8 as trend
      from articles a
      left join article_trend t on t.article_id = a.id
     where a.status = 'published' and a.visibility = 'public' and a.deleted_at is null
       and a.author_id <> v_uid
       and a.published_at > now() - interval '120 days'
       and (p_lang is null or a.lang = p_lang)
       and not exists (select 1 from article_views v
                        where v.article_id = a.id and v.actor_key = 'u:' || v_uid::text and v.completed)
     order by a.published_at desc
     limit 800
  ),
  scored as (
    select c.id, c.published_at, c.trend, m.m_sum, m.best_mood, coalesce(uc.score, 0)::float8 as c_score
      from cand c
      left join lateral (
        select sum(x.share * coalesce(u.score, 0))::float8 as m_sum,
               (array_agg(x.mood_id order by x.share * coalesce(u.score, 0) desc))[1] as best_mood
          from (
            select d.mood_id, d.w / sum(d.w) over () as share
              from (select am.mood_id, max(am.weight) as w
                      from article_moods am
                     where am.article_id = c.id and am.source in ('owner', 'ai', 'admin')
                     group by am.mood_id) d
          ) x
          left join user_mood_affinity u on u.user_id = v_uid and u.mood_id = x.mood_id
      ) m on true
      left join user_category_affinity uc on uc.user_id = v_uid and uc.category_id = c.category_id
  ),
  maxt as (select greatest(max(trend), 0.0001) as mt from scored),
  fin as (
    select s.id, s.best_mood, coalesce(s.m_sum, 0) as m_sum, s.c_score,
           (v_conf * 0.55 * case when v_max_m > 0 then coalesce(s.m_sum, 0) / v_max_m else 0 end)::float8 as mp,
           (v_conf * 0.20 * case when v_max_c > 0 then s.c_score / v_max_c else 0 end)::float8           as cp,
           ((0.15 + 0.20 * (1 - v_conf)) * (s.trend / mt.mt))::float8                                    as tp,
           (0.10 * exp(-extract(epoch from now() - s.published_at) / 86400.0 / 14.0))::float8            as fr,
           (0.10 * ((hashtext(v_uid::text || s.id::text || v_day)::bigint & 1023) / 1024.0))::float8     as nz
      from scored s cross join maxt mt
  ),
  ranked as (
    select f.*, (f.mp + f.cp + f.tp + f.fr + f.nz) as fs,
           row_number() over (partition by f.best_mood order by (f.mp + f.cp + f.tp + f.fr + f.nz) desc) as rn
      from fin f
  )
  select r.id,
         (r.fs - 0.03 * (r.rn - 1))::float8,
         case when r.m_sum > 0 and r.mp >= r.cp and r.mp >= r.tp then 'mood'
              when r.c_score > 0 and r.cp >= r.tp then 'category'
              else 'trending' end,
         r.best_mood
    from ranked r
   order by 2 desc, r.id
   limit greatest(least(p_limit, 200), 0) offset greatest(p_offset, 0);
end $$;
