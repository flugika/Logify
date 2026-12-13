create or replace function public.articles_flag_review() returns trigger
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  v_reasons text[] := '{}';
  v_text text;
begin
  select concat_ws(' | ',
           new.plain_text,
           string_agg(t #>> '{}', ' '),
           string_agg(t #>> '{}', ''))   -- กันการตัด URL เป็นหลาย node ด้วยตัวหนา/สี
    into v_text
    from jsonb_path_query(new.content, 'strict $.**.text') as t;

  v_text := concat_ws(' | ', v_text,
    (select string_agg(h #>> '{}', ' ') from jsonb_path_query(new.content, 'strict $.**.href') as h));

  if v_text ~* '(https?://|www\.|\.(com|net|org|co\.th|in\.th)\y)' then
    v_reasons := array_append(v_reasons, 'url');
  end if;
  if regexp_replace(v_text, '[\s\-.]', '', 'g') ~ '[0-9]{9,}' then
    v_reasons := array_append(v_reasons, 'long_number');
  end if;
  -- รักษาเหตุผลที่มาจากการรายงาน
  if tg_op = 'UPDATE' and 'reported' = any(old.review_reasons) then
    v_reasons := array_append(v_reasons, 'reported');
  end if;
  new.review_reasons := v_reasons;
  new.needs_review   := cardinality(v_reasons) > 0;
  return new;
end $$;

drop trigger articles_flag_t on public.articles;
create trigger articles_flag_t before insert or update of plain_text, content on public.articles
  for each row execute function public.articles_flag_review();