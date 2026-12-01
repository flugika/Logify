-- ถอน table-wide grant ที่หลุดเข้ามา แล้วให้สิทธิ์ระดับ column ตามที่แอป/RPC ใช้จริง
-- การ revoke ระดับตารางจะล้าง column grant ของตารางนั้นด้วย จึงต้อง grant ใหม่ครบ

revoke insert, update on public.articles from authenticated;
revoke insert, update, delete on public.article_moods from authenticated;

-- articles: ห้ามแตะ id, like/save/share_count, needs_review, review_reasons, valence, arousal,
-- published_at, created_at, updated_at (trigger/ฟังก์ชัน security definer เป็นคนตั้ง)
grant insert (
  author_id, slug, title, cover_path, lang, lang_source, content, content_hash, plain_text, excerpt,
  word_count, reading_minutes, category_id, series_id, episode_no, music_clip_id,
  hook_start_ms, hook_end_ms, pending_suggestion_id, visibility, status, ownership_confirmed_at
) on public.articles to authenticated;

grant update (
  slug, title, cover_path, lang, lang_source, content, content_hash, plain_text, excerpt,
  word_count, reading_minutes, category_id, series_id, episode_no, music_clip_id,
  hook_start_ms, hook_end_ms, pending_suggestion_id, visibility, status, ownership_confirmed_at, deleted_at
) on public.articles to authenticated;

-- article_moods: insert ได้เฉพาะ column เหล่านี้ (source ใช้ default 'owner'), ไม่มี update
grant insert (article_id, mood_id, source, role, weight) on public.article_moods to authenticated;
grant delete on public.article_moods to authenticated;

notify pgrst, 'reload schema';
