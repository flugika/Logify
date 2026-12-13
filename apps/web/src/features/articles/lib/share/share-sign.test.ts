// วางที่ apps/web/src/features/articles/lib/share/share-sign.test.ts  (ยังไม่ได้รันใน repo จริง) P0
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { signCard, verifyCard } from './share-sign'
import { parseOptions, stripPlus } from './share-options'

const O = (q: string) => parseOptions(new URLSearchParams(q))
const CUSTOM = 'bg=custom&bc=14182B&bp=midnight&layout=paper&r=1-2'
const SLUG = 'สวัสดี-hello'

beforeEach(() => vi.stubEnv('SHARE_SIGN_SECRET', 'test-secret-1'))
afterEach(() => vi.unstubAllEnvs())

describe('signCard', () => {
    it('UT-SIGN-01 returns 24-char hex (matches DB regex) and is deterministic', () => {
        const a = signCard(SLUG, O(CUSTOM))
        expect(a).toMatch(/^[0-9a-f]{24}$/)
        expect(signCard(SLUG, O(CUSTOM))).toBe(a)
    })
    it('UT-SIGN-02 missing/empty secret -> null (does not sign with empty secret)', () => {
        vi.stubEnv('SHARE_SIGN_SECRET', '')
        expect(signCard(SLUG, O(CUSTOM))).toBeNull()
        vi.stubEnv('SHARE_SIGN_SECRET', undefined as unknown as string)
        expect(signCard(SLUG, O(CUSTOM))).toBeNull()
    })
    it('UT-SIGN-03 different slug -> different sig', () => {
        expect(signCard('a', O(CUSTOM))).not.toBe(signCard('b', O(CUSTOM)))
    })
    it.each([
        ['background color', 'bg=custom&bc=14182B&layout=paper&r=1-2', 'bg=custom&bc=14182C&layout=paper&r=1-2'],
        ['layout', 'bg=custom&bc=14182B&layout=paper&r=1-2', 'bg=custom&bc=14182B&layout=chat&r=1-2'],
        ['selected range', 'bg=custom&bc=14182B&r=1-2', 'bg=custom&bc=14182B&r=1-3'],
        ['extra range', 'bg=custom&bc=14182B&r=1-2', 'bg=custom&bc=14182B&r=1-2,5-5'],
        ['theme', 'bg=custom&bc=14182B&theme=dark', 'bg=custom&bc=14182B&theme=light'],
        ['font size z', 'bg=custom&bc=14182B&z=1', 'bg=custom&bc=14182B&z=2'],
        ['content hash h', 'bg=custom&bc=14182B&h=aaa', 'bg=custom&bc=14182B&h=bbb'],
        ['accent c1', 'bg=custom&bc=14182B&c1=FF0000', 'bg=custom&bc=14182B&c1=00FF00'],
    ])('UT-SIGN-04 changing %s alone -> changes sig', (_n, a, b) => {
        expect(signCard(SLUG, O(a))).not.toBe(signCard(SLUG, O(b)))
    })
    it('UT-SIGN-05 canonicalize: reordered params -> same sig', () => {
        expect(signCard(SLUG, O('bg=custom&bc=14182B&layout=paper&r=1-2')))
            .toBe(signCard(SLUG, O('r=1-2&layout=paper&bc=14182B&bg=custom')))
    })
    it('UT-SIGN-06 kind/music have no effect (route enforces og + no music by design)', () => {
        expect(signCard(SLUG, O(`${CUSTOM}&kind=story&m=1`))).toBe(signCard(SLUG, O(`${CUSTOM}&kind=square&m=0`)))
    })
    it('UT-SIGN-07 non-custom bg: unused color does not change sig', () => {
        expect(signCard(SLUG, O('bg=mood&bc=14182B'))).toBe(signCard(SLUG, O('bg=mood&bc=AAAAAA')))
    })
})

describe('verifyCard', () => {
    const sig = () => signCard(SLUG, O(CUSTOM))!
    it('UT-SIGN-08 valid sig -> true', () => {
        expect(verifyCard(SLUG, O(CUSTOM), sig())).toBe(true)
        expect(verifyCard(SLUG, O('r=1-2&layout=paper&bp=midnight&bc=14182B&bg=custom'), sig())).toBe(true)
    })
    it('UT-SIGN-09 changed slug/option -> false', () => {
        expect(verifyCard('other', O(CUSTOM), sig())).toBe(false)
        expect(verifyCard(SLUG, O(CUSTOM.replace('1-2', '1-3')), sig())).toBe(false)
    })
    it('UT-SIGN-10 malformed sig -> false without throwing', () => {
        const good = sig()
        const flipped = (good[0] === 'a' ? 'b' : 'a') + good.slice(1)
        for (const bad of [null, '', flipped, good.toUpperCase(), good.slice(1), good + '0', 'z'.repeat(24), ' ' + good.slice(1)])
            expect(() => verifyCard(SLUG, O(CUSTOM), bad)).not.toThrow()
        for (const bad of [null, '', flipped, good.toUpperCase(), good.slice(1), good + '0', 'z'.repeat(24)])
            expect(verifyCard(SLUG, O(CUSTOM), bad)).toBe(false)
    })
    it('UT-SIGN-11 missing secret -> false even for valid-looking sig (fail closed)', () => {
        const s = sig()
        vi.stubEnv('SHARE_SIGN_SECRET', '')
        expect(verifyCard(SLUG, O(CUSTOM), s)).toBe(false)
    })
    it('UT-SIGN-12 rotated secret -> old sig rejected (no multi-key support)', () => {
        const s = sig()
        vi.stubEnv('SHARE_SIGN_SECRET', 'test-secret-2')
        expect(verifyCard(SLUG, O(CUSTOM), s)).toBe(false)
    })
    it('UT-SIGN-13 (P0) Plus link sig cannot be attached to stripPlus-sanitized options', () => {
        const o = O(CUSTOM)
        const s = signCard(SLUG, o)!
        expect(verifyCard(SLUG, stripPlus(o), s)).toBe(false)
    })
    it('UT-SIGN-14 Thai/emoji slugs verify cleanly', () => {
        for (const slug of ['น้ำ-ปี่-กิน', 'a-😀-b']) {
            expect(verifyCard(slug, O(CUSTOM), signCard(slug, O(CUSTOM)))).toBe(true)
        }
    })
    it('UT-SIGN-15 (policy) sig does not expire, so links already shared keep rendering', () => {
        const s = signCard(SLUG, O(CUSTOM))
        vi.useFakeTimers()
        vi.setSystemTime(new Date('2099-01-01'))
        expect(verifyCard(SLUG, O(CUSTOM), s)).toBe(true)
        vi.useRealTimers()
    })
})