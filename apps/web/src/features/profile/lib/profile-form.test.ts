// apps/web/src/features/profile/lib/profile-form.test.ts  ·  UT-PFORM-01..03 (P2)
import { describe, it, expect } from 'vitest'
import { normalize, isDirty, EMPTY_PROFILE_FORM, SOCIALS, TAGLINE_MAX, PROFILE_FORM_ID, type ProfileForm } from './profile-form'

const form = (o: Partial<ProfileForm> = {}): ProfileForm => ({ ...EMPTY_PROFILE_FORM, penName: 'ชูเกียรติ', ...o })

describe('normalize', () => {
  it('trim ทุกช่อง', () => {
    const f = Object.fromEntries(Object.keys(EMPTY_PROFILE_FORM).map((k) => [k, `  ${k} \t`])) as ProfileForm
    const n = normalize(f)
    for (const k of Object.keys(EMPTY_PROFILE_FORM) as (keyof ProfileForm)[]) expect(n[k]).toBe(k)
  })
  it('คีย์ครบเท่า EMPTY_PROFILE_FORM (ไม่ตกหล่นเมื่อเพิ่มฟิลด์)', () => {
    expect(Object.keys(normalize(form())).sort()).toEqual(Object.keys(EMPTY_PROFILE_FORM).sort())
  })
  it('ไม่ mutate อินพุต', () => {
    const f = form({ bio: ' x ' })
    normalize(f)
    expect(f.bio).toBe(' x ')
  })
})

describe('isDirty', () => {
  it('ต่างแค่ช่องว่างท้าย → ไม่ dirty', () => {
    expect(isDirty(form({ bio: 'hi' }), form({ bio: 'hi  ' }))).toBe(false)
  })
  it('เปลี่ยนจริง → dirty (ทุกฟิลด์)', () => {
    for (const k of Object.keys(EMPTY_PROFILE_FORM) as (keyof ProfileForm)[]) {
      expect(isDirty(form({ [k]: 'a' }), form({ [k]: 'b' }))).toBe(true)
    }
  })
  it('ข้อความไทยเทียบตรงตัว', () => {
    expect(isDirty(form({ bio: 'สวัสดี' }), form({ bio: 'สวัสดี' }))).toBe(false)
  })
})

describe('ค่าคงที่', () => {
  it('TAGLINE_MAX = 50 (ต้องตรง CHECK ใน DB — DB-PROF-03)', () => expect(TAGLINE_MAX).toBe(50))
  it('lock (obs): emoji 26 ตัว = 52 หน่วย UTF-16 > 50 แต่เป็น 26 อักขระ — ตรวจฝั่งแอปเข้มกว่า DB', () => {
    const t = '😀'.repeat(26)
    expect(t.length).toBeGreaterThan(TAGLINE_MAX)
    expect([...t].length).toBeLessThanOrEqual(TAGLINE_MAX)
  })
  it('SOCIALS ครบ 4 และ key ตรงกับ ProfileForm', () => {
    expect(SOCIALS.map((s) => s.key).sort()).toEqual(['facebook', 'instagram', 'website', 'x'])
    for (const s of SOCIALS) expect(Object.keys(EMPTY_PROFILE_FORM)).toContain(s.key)
  })
  it('SOCIALS id ไม่ซ้ำและขึ้นต้น social-', () => {
    const ids = SOCIALS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^social-/)
  })
  it('PROFILE_FORM_ID คงที่', () => expect(PROFILE_FORM_ID).toBe('profile-form'))
})
