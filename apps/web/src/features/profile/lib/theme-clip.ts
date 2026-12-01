// ชนิดข้อมูล + select + mapper ของ "เพลงประจำตัว" (ไม่ใช่ 'use server' จึง export ค่าคงที่ได้)

export type ThemeClip = {
  id: string
  title: string
  artist: string | null
  thumb_url: string | null
  /** YouTube video id */
  video_id: string
  start_ms: number
  end_ms: number
  duration_sec: number
  label: string | null
  /** ฮุคหลักของเพลง (เรียงขึ้นก่อน) */
  is_default: boolean
  /** เล่นได้จริง: clip active + track embeddable + available */
  playable: boolean
}

const TRACK_COLS = 'title, artist, thumb_url, provider_track_id, duration_sec, embeddable, availability, status'

/** inner = true → ตัดแถวที่ track ไม่ผ่านเงื่อนไขทิ้งที่ DB (ใช้ตอนลิสต์ตัวเลือก) */
export const themeClipSelect = (inner = false) =>
  `id, status, is_default, start_ms, end_ms, label, track:music_tracks${inner ? '!inner' : ''}(${TRACK_COLS})`

/** embed ของ users → music_clips (ชื่อ FK มาจาก migration) ดึงมาใน request เดียวกับ user */
export const USER_THEME_CLIP_EMBED = `theme_clip:music_clips!users_theme_clip_id_fkey(${themeClipSelect()})`

type RawTrack = {
  title: string; artist: string | null; thumb_url: string | null; provider_track_id: string
  duration_sec: number; embeddable: boolean; availability: string; status: string
}
type RawClip = { id: string; status: string; is_default: boolean; start_ms: number; end_ms: number; label: string | null; track: RawTrack | RawTrack[] | null }

export function toThemeClip(raw: unknown): ThemeClip | null {
  const r = (Array.isArray(raw) ? raw[0] : raw) as RawClip | null | undefined
  if (!r) return null
  const t = Array.isArray(r.track) ? r.track[0] : r.track
  if (!t) return null
  return {
    id: r.id,
    title: t.title,
    artist: t.artist,
    thumb_url: t.thumb_url,
    video_id: t.provider_track_id,
    start_ms: r.start_ms,
    end_ms: r.end_ms,
    duration_sec: t.duration_sec,
    label: r.label,
    is_default: !!r.is_default,
    playable: r.status === 'active' && t.embeddable && t.availability === 'available',
  }
}