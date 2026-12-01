// apps/web/src/features/profile/lib/theme-clip.test.ts  ·  UT-TCLIP-01..03 (P2)
import { describe, it, expect } from 'vitest'
import { toThemeClip, themeClipSelect, USER_THEME_CLIP_EMBED } from './theme-clip'

const track = (o: Record<string, unknown> = {}) => ({
  title: 'เพลง', artist: 'ศิลปิน', thumb_url: 'https://t/x.jpg', provider_track_id: 'vid123', duration_sec: 200,
  embeddable: true, availability: 'available', status: 'approved', ...o,
})
const clip = (o: Record<string, unknown> = {}) => ({
  id: 'c1', status: 'active', is_default: true, start_ms: 1000, end_ms: 9000, label: 'ฮุค 1', track: track(), ...o,
})

describe('toThemeClip · รูปร่างข้อมูล', () => {
  it('null/undefined/[] → null', () => {
    expect(toThemeClip(null)).toBeNull()
    expect(toThemeClip(undefined)).toBeNull()
    expect(toThemeClip([])).toBeNull()
  })
  it('PostgREST ส่งเป็น array → ใช้ตัวแรก', () => {
    expect(toThemeClip([clip()])?.id).toBe('c1')
  })
  it('track เป็น null/[]/array → null/null/ตัวแรก', () => {
    expect(toThemeClip(clip({ track: null }))).toBeNull()
    expect(toThemeClip(clip({ track: [] }))).toBeNull()
    expect(toThemeClip(clip({ track: [track({ title: 'A' })] }))?.title).toBe('A')
  })
  it('map ฟิลด์ครบ (video_id = provider_track_id)', () => {
    expect(toThemeClip(clip())).toEqual({
      id: 'c1', title: 'เพลง', artist: 'ศิลปิน', thumb_url: 'https://t/x.jpg', video_id: 'vid123',
      start_ms: 1000, end_ms: 9000, duration_sec: 200, label: 'ฮุค 1', is_default: true, playable: true,
    })
  })
  it('is_default ที่ไม่ใช่ boolean ถูกแปลงเป็น boolean', () => {
    expect(toThemeClip(clip({ is_default: undefined }))?.is_default).toBe(false)
    expect(toThemeClip(clip({ is_default: 1 }))?.is_default).toBe(true)
  })
})

describe('toThemeClip · playable (clip active ∧ embeddable ∧ available)', () => {
  for (const status of ['active', 'disabled']) {
    for (const embeddable of [true, false]) {
      for (const availability of ['available', 'unavailable']) {
        const want = status === 'active' && embeddable && availability === 'available'
        it(`status=${status} embeddable=${embeddable} availability=${availability} → ${want}`, () => {
          expect(toThemeClip(clip({ status, track: track({ embeddable, availability }) }))?.playable).toBe(want)
        })
      }
    }
  }
})

describe('select string', () => {
  it('!inner เฉพาะเมื่อ inner = true', () => {
    expect(themeClipSelect()).not.toContain('!inner')
    expect(themeClipSelect(false)).not.toContain('!inner')
    expect(themeClipSelect(true)).toContain('track:music_tracks!inner(')
  })
  it('ขอทุกคอลัมน์ที่ toThemeClip ใช้', () => {
    const s = themeClipSelect()
    for (const c of ['id', 'status', 'is_default', 'start_ms', 'end_ms', 'label', 'title', 'artist', 'thumb_url', 'provider_track_id', 'duration_sec', 'embeddable', 'availability']) {
      expect(s).toContain(c)
    }
  })
  it('USER_THEME_CLIP_EMBED อ้างชื่อ FK users_theme_clip_id_fkey (DB-MIG ต้องยืนยันว่ามีจริง)', () => {
    expect(USER_THEME_CLIP_EMBED).toMatch(/^theme_clip:music_clips!users_theme_clip_id_fkey\(/)
  })
})
