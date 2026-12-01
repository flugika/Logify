create or replace function public.articles_flag_review() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_reasons text[] := '{}';
begin
  if new.plain_text ~* '(https?://|www\.|\.(com|net|org|co\.th|in\.th)\y)' then
    v_reasons := array_append(v_reasons, 'url');
  end if;
  if regexp_replace(new.plain_text, '[\s\-.]', '', 'g') ~ '[0-9]{9,}' then
    v_reasons := array_append(v_reasons, 'long_number');
  end if;
  -- รักษาเหตุผลที่มาจากการรายงาน (report_article) ไม่ให้ถูกเขียนทับ
  if tg_op = 'UPDATE' and 'reported' = any(old.review_reasons) then
    v_reasons := array_append(v_reasons, 'reported');
  end if;
  new.review_reasons := v_reasons;
  new.needs_review   := cardinality(v_reasons) > 0;
  return new;
end $$;