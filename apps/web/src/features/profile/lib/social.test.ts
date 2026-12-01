// apps/web/src/features/profile/lib/social.test.ts  ·  UT-SOC-01..10 (P2)
import { describe, it, expect } from 'vitest'
import { socialHandle } from './social'

describe('socialHandle · instagram / x', () => {
  const cases: [Parameters<typeof socialHandle>[0], string, string][] = [
    ['instagram', 'https://instagram.com/chukitana/', '@chukitana'],
    ['x', 'https://x.com/chukitana?s=20', '@chukitana'],
    ['x', 'https://twitter.com/chukitana', '@chukitana'],
    ['x', 'https://x.com/@chukitana', '@chukitana'], // ไม่เป็น @@
    ['x', 'https://x.com/chukitana/', '@chukitana'],
  ]
  for (const [kind, raw, want] of cases) {
    it(`${kind} ${raw} → ${want}`, () => expect(socialHandle(kind, raw)).toBe(want))
  }

  const nonProfile: [Parameters<typeof socialHandle>[0], string, string][] = [
    ['instagram', 'https://instagram.com/p/ABC123', 'instagram.com'],
    ['instagram', 'https://www.instagram.com/reel/XYZ', 'instagram.com'],
    ['x', 'https://x.com/intent/follow?screen_name=a', 'x.com'],
    ['x', 'https://x.com/i/status/1', 'x.com'],
    ['x', 'https://twitter.com/home', 'twitter.com'],
  ]
  for (const [kind, raw, want] of nonProfile) {
    it(`ลิงก์ที่ไม่ใช่โปรไฟล์ ${raw} → แสดงโดเมน ${want}`, () => expect(socialHandle(kind, raw)).toBe(want))
  }
})

describe('socialHandle · facebook', () => {
  it('profile.php → โดเมน (ไม่ใช่ชื่อโปรไฟล์)', () => {
    expect(socialHandle('facebook', 'https://facebook.com/profile.php?id=1')).toBe('facebook.com')
  })
  it('ชื่อที่มีจุด → @ชื่อ', () => {
    expect(socialHandle('facebook', 'https://www.facebook.com/chuki.tana')).toBe('@chuki.tana')
  })
  it('lock: ซับโดเมน m. ไม่กระทบเมื่อมี path โปรไฟล์', () => {
    expect(socialHandle('facebook', 'https://m.facebook.com/foo')).toBe('@foo')
  })
})

describe('socialHandle · website', () => {
  it('ตัด www และ slash ท้าย', () => expect(socialHandle('website', 'https://www.mysite.com/')).toBe('mysite.com'))
  it('คง path (ตัด slash ท้าย)', () => expect(socialHandle('website', 'https://mysite.com/path/')).toBe('mysite.com/path'))
  it('ไม่แสดง query', () => expect(socialHandle('website', 'https://mysite.com/a?b=1')).toBe('mysite.com/a'))
  it('lock: ไม่แสดง port', () => expect(socialHandle('website', 'http://localhost:3000/')).toBe('localhost'))
})

describe('socialHandle · ข้อความไทยและค่าผิดรูป', () => {
  it('ถอด percent-encoding ภาษาไทย', () => {
    expect(socialHandle('instagram', 'https://instagram.com/%E0%B8%81%E0%B8%82')).toBe('@กข')
  })
  it('percent-encoding เสีย ไม่ throw คืนค่าดิบ', () => {
    expect(socialHandle('instagram', 'https://instagram.com/%E0%B8')).toBe('@%E0%B8')
  })
  it('ไม่ใช่ URL → ตัด scheme/slash ท้าย ไม่ throw', () => {
    expect(socialHandle('website', 'abc')).toBe('abc')
    expect(socialHandle('website', '')).toBe('')
    expect(socialHandle('website', 'facebook.com/x/')).toBe('facebook.com/x')
  })
})

describe('socialHandle · ตัดความยาว', () => {
  it('ยาวเกิน 40 → 39 ตัว + …', () => {
    const host = `${'a'.repeat(30)}.${'b'.repeat(30)}.com`
    expect(socialHandle('website', `https://${host}/`)).toBe(`${'a'.repeat(30)}.${'b'.repeat(8)}…`)
  })
  it('พอดี 40 ไม่ตัด', () => {
    const name = 'a'.repeat(39) // '@' + 39 = 40
    expect(socialHandle('instagram', `https://instagram.com/${name}`)).toBe(`@${name}`)
  })
  // F-NEW-31: slice ตัดกลาง surrogate pair → ได้ lone surrogate
  it.fails('ไม่ทิ้ง lone surrogate เมื่อ emoji คร่อมจุดตัด (F-NEW-31)', () => {
    const out = socialHandle('instagram', `https://instagram.com/${'a'.repeat(37)}😀b`)
    expect(out.isWellFormed()).toBe(true)
  })
})
