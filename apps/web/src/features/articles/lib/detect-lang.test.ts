// Place at apps/web/src/features/articles/lib/detect-lang.test.ts
import { describe, it, expect } from 'vitest'
import { detectLang, isMixed, MIXED_BELOW } from './detect-lang'

const TH = 'สวัสดี'.repeat(5) // 30 Thai letters
const EN = 'a'.repeat(30)

describe('detectLang', () => {
    it('UT-LANG-01 Thai only', () => {
        expect(detectLang(TH)).toMatchObject({ lang: 'th', mixed: false, confidence: 1, mix: { th: 1 } })
    })
    it('UT-LANG-02 English only', () => {
        expect(detectLang('The quick brown fox jumps over the lazy dog')).toMatchObject({ lang: 'en', mixed: false })
    })
    it('UT-LANG-03 Japanese (kana present, kanji counted as Japanese)', () => {
        expect(detectLang('これは日本語の文章です。'.repeat(3)).lang).toBe('ja')
    })
    it('UT-LANG-04 Chinese (no kana)', () => {
        expect(detectLang('这是一个中文句子。'.repeat(4)).lang).toBe('zh')
    })
    it('UT-LANG-05 Korean', () => {
        expect(detectLang('안녕하세요 반갑습니다 오늘 날씨가 좋네요'.repeat(2)).lang).toBe('ko')
    })
    it('UT-LANG-06 50/50 Thai-English is mixed with shares summing to ~1', () => {
        const r = detectLang(TH + EN)
        expect(r.mixed).toBe(true)
        expect(r.confidence).toBeLessThan(MIXED_BELOW)
        expect(Object.values(r.mix).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 1)
    })
    it('UT-LANG-07 80/20 is not mixed and the main language is correct', () => {
        const r = detectLang('ก'.repeat(80) + 'a'.repeat(20))
        expect(r).toMatchObject({ lang: 'th', mixed: false })
        expect(r.mix.en).toBeCloseTo(0.2, 2)
    })
    it('UT-LANG-08 shares under 5% are dropped from the mix', () => {
        expect(detectLang('ก'.repeat(97) + 'a'.repeat(3)).mix).toEqual({ th: 0.97 })
    })
    it.each([['empty', ''], ['digits and emoji only', '1234567890😀😀😀😀😀😀😀😀😀😀'], ['too short', 'สวัสดี']])(
        'UT-LANG-09 %s falls back with confidence 0', (_n, text) => {
            expect(detectLang(text)).toEqual({ lang: 'th', mix: {}, mixed: false, confidence: 0 })
            expect(detectLang(text, 'en').lang).toBe('en')
        })
    it('UT-LANG-10 confidence is always within [0,1]', () => {
        for (const t of [TH, EN, TH + EN, 'これは日本語です。'.repeat(5)]) {
            const c = detectLang(t).confidence
            expect(c).toBeGreaterThanOrEqual(0)
            expect(c).toBeLessThanOrEqual(1)
        }
    })
    it('UT-LANG-11 only the first 20,000 characters are inspected (long input stays fast)', () => {
        const t0 = performance.now()
        const r = detectLang('ก'.repeat(20000) + 'a'.repeat(200000))
        expect(r.lang).toBe('th')
        expect(performance.now() - t0).toBeLessThan(200)
    })
    it('UT-LANG-12 detected lang always passes the DB regex ^[a-z]{2}(-[A-Z]{2})?$', () => {
        for (const t of [TH, EN, 'これは日本語の文章です。'.repeat(3), '这是一个中文句子。'.repeat(4)])
            expect(detectLang(t).lang).toMatch(/^[a-z]{2}(-[A-Z]{2})?$/)
    })
})

describe('isMixed', () => {
    it.each([
        [undefined, false], [null, false], [{}, false], [{ th: 1 }, false],
        [{ th: 0.6, en: 0.4 }, true], [{ th: 0.7, en: 0.3 }, false], [{ th: 0.69, en: 0.31 }, true],
    ])('UT-LANG-13 isMixed(%j) -> %s', (mix, want) => { expect(isMixed(mix as never)).toBe(want) })
})