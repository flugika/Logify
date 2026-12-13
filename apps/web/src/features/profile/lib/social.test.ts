// apps/web/src/features/profile/lib/social.test.ts  ·  UT-SOC-01..10 (P2)
import { describe, it, expect } from 'vitest'
import { socialHandle } from './social'

describe('socialHandle · instagram / x', () => {
  const cases: [Parameters<typeof socialHandle>[0], string, string][] = [
    ['instagram', 'https://instagram.com/chukitana/', '@chukitana'],
    ['x', 'https://x.com/chukitana?s=20', '@chukitana'],
    ['x', 'https://twitter.com/chukitana', '@chukitana'],
    ['x', 'https://x.com/@chukitana', '@chukitana'], // no double @@
    ['x', 'https://x.com/chukitana/', '@chukitana'],
  ]
  for (const [kind, raw, want] of cases) {
    it(`${kind} ${raw} -> ${want}`, () => expect(socialHandle(kind, raw)).toBe(want))
  }

  const nonProfile: [Parameters<typeof socialHandle>[0], string, string][] = [
    ['instagram', 'https://instagram.com/p/ABC123', 'instagram.com'],
    ['instagram', 'https://www.instagram.com/reel/XYZ', 'instagram.com'],
    ['x', 'https://x.com/intent/follow?screen_name=a', 'x.com'],
    ['x', 'https://x.com/i/status/1', 'x.com'],
    ['x', 'https://twitter.com/home', 'twitter.com'],
  ]
  for (const [kind, raw, want] of nonProfile) {
    it(`non-profile link ${raw} shows the domain ${want}`, () => expect(socialHandle(kind, raw)).toBe(want))
  }
})

describe('socialHandle · facebook', () => {
  it('profile.php shows the domain, not a profile name', () => {
    expect(socialHandle('facebook', 'https://facebook.com/profile.php?id=1')).toBe('facebook.com')
  })
  it('a name containing a dot becomes @name', () => {
    expect(socialHandle('facebook', 'https://www.facebook.com/chuki.tana')).toBe('@chuki.tana')
  })
  it('the m. subdomain does not affect a profile path', () => {
    expect(socialHandle('facebook', 'https://m.facebook.com/foo')).toBe('@foo')
  })
})

describe('socialHandle · website', () => {
  it('strips www and the trailing slash', () => expect(socialHandle('website', 'https://www.mysite.com/')).toBe('mysite.com'))
  it('keeps the path (without trailing slash)', () => expect(socialHandle('website', 'https://mysite.com/path/')).toBe('mysite.com/path'))
  it('does not show the query string', () => expect(socialHandle('website', 'https://mysite.com/a?b=1')).toBe('mysite.com/a'))
  it('does not show the port', () => expect(socialHandle('website', 'http://localhost:3000/')).toBe('localhost'))
})

describe('socialHandle · Thai text and malformed input', () => {
  it('decodes Thai percent-encoding', () => {
    expect(socialHandle('instagram', 'https://instagram.com/%E0%B8%81%E0%B8%82')).toBe('@กข')
  })
  it('broken percent-encoding does not throw and returns the raw value', () => {
    expect(socialHandle('instagram', 'https://instagram.com/%E0%B8')).toBe('@%E0%B8')
  })
  it('a non-URL string has scheme/trailing slash stripped and does not throw', () => {
    expect(socialHandle('website', 'abc')).toBe('abc')
    expect(socialHandle('website', '')).toBe('')
    expect(socialHandle('website', 'facebook.com/x/')).toBe('facebook.com/x')
  })
})

describe('socialHandle · truncation', () => {
  it('over 40 chars is cut to 39 plus an ellipsis', () => {
    const host = `${'a'.repeat(30)}.${'b'.repeat(30)}.com`
    expect(socialHandle('website', `https://${host}/`)).toBe(`${'a'.repeat(30)}.${'b'.repeat(8)}…`)
  })
  it('exactly 40 chars is not truncated', () => {
    const name = 'a'.repeat(39) // '@' + 39 = 40
    expect(socialHandle('instagram', `https://instagram.com/${name}`)).toBe(`@${name}`)
  })
  // F-NEW-31: slice used to cut a surrogate pair in half (fixed with safeSlice)
  it('does not leave a lone surrogate when an emoji straddles the cut (F-NEW-31)', () => {
    const out = socialHandle('instagram', `https://instagram.com/${'a'.repeat(37)}😀b`)
    expect(out.isWellFormed()).toBe(true)
  })
})