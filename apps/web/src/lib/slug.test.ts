import { describe, it, expect, vi, beforeEach } from 'vitest'
import { makeSlug } from './slug'

// Thai, emoji and other non-ASCII samples are written as escapes so the source and the test output stay English-only.
const TH = {
    helloWorld: '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35\u0e0a\u0e32\u0e27\u0e42\u0e25\u0e01',
    cream: '\u0e04\u0e23\u0e35\u0e21',
    review: '\u0e23\u0e35\u0e27\u0e34\u0e27',
    love: '\u0e23\u0e31\u0e01',
    hello: '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35',
    helloPart: '\u0e2a\u0e27\u0e31\u0e2a',
    dee: '\u0e14\u0e35',
    again: '\u0e0b\u0e49\u0e33',
    year: '\u0e1b\u0e35',
    yearNum: '\u0e52\u0e55\u0e56\u0e59',
    ka: '\u0e01',
    namWord: '\u0e19\u0e49\u0e33',
}
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
const SPARKLES = '\u2728'
const PARTY = '\u{1F389}'
const ZWSP = '\u200b'

/** CHECK constraint on articles.slug (source of truth): a-z, 0-9 and the Thai block U+0E00..U+0E7F. */
const DB_SLUG = /^[a-z0-9\u0e00-\u0e7f]+(-[a-z0-9\u0e00-\u0e7f]+)*$/
const SUFFIX = 'abcdef12'
const body = (title: string) => makeSlug(title).slice(0, -(SUFFIX.length + 1))

describe('makeSlug', () => {
    beforeEach(() => {
        vi.spyOn(crypto, 'randomUUID').mockReturnValue('abcdef12-3456-4789-8abc-def012345678')
    })

    it('UT-SLUG-01 lowercases and hyphenates English, then appends 8 hex characters', () => {
        expect(makeSlug('Hello World')).toBe(`hello-world-${SUFFIX}`)
    })

    it('UT-SLUG-02 keeps Thai letters', () => {
        expect(body(TH.helloWorld)).toBe(TH.helloWorld)
    })

    it.each([
        ['nam (tone mark + sara am)', TH.namWord],
        ['pee (vowel + tone mark)', '\u0e1b\u0e35\u0e48'],
        ['kin (above vowel)', '\u0e01\u0e34\u0e19'],
        ['phuyai (below vowel, tone mark, leading vowel)', '\u0e1c\u0e39\u0e49\u0e43\u0e2b\u0e0d\u0e48'],
        ['saksit (thanthakhat)', '\u0e28\u0e31\u0e01\u0e14\u0e34\u0e4c\u0e2a\u0e34\u0e17\u0e18\u0e34\u0e4c'],
        ['tam (sara am)', '\u0e17\u0e33'],
    ])('UT-SLUG-03 keeps every vowel and tone mark of %s', (_label, word) => {
        expect(body(word)).toBe(word)
    })

    it('UT-SLUG-04 returns NFC output for NFD input', () => {
        const slug = makeSlug(`Caf\u00e9 ${TH.cream}`.normalize('NFD'))
        expect(slug).toBe(slug.normalize('NFC'))
        expect(slug).toBe(`cafe-${TH.cream}-${SUFFIX}`)
    })

    it('UT-SLUG-05 handles mixed Thai, English and digits', () => {
        expect(body(`${TH.review} iPhone 16 Pro!!`)).toBe(`${TH.review}-iphone-16-pro`)
    })

    it('UT-SLUG-06 removes emoji and ZWJ sequences', () => {
        expect(body(`${TH.love} ${FAMILY} love ${SPARKLES}`)).toBe(`${TH.love}-love`)
    })

    it('UT-SLUG-06b turns a zero-width space into a separator', () => {
        expect(body(`${TH.helloPart}${ZWSP}${TH.dee}`)).toBe(`${TH.helloPart}-${TH.dee}`)
    })

    it('UT-SLUG-07 collapses repeated separators and trims both ends', () => {
        expect(body('  --Hello __ / World--  ')).toBe('hello-world')
    })

    it.each([['latin', 'a'.repeat(200)], ['thai', TH.ka.repeat(200)]])(
        'UT-SLUG-08 cuts the body to 60 code points and stays within 80 (%s)', (_label, title) => {
            expect(Array.from(body(title))).toHaveLength(60)
            expect(Array.from(makeSlug(title)).length).toBeLessThanOrEqual(80)
        })

    it('UT-SLUG-08b does not leave a double hyphen when the cut lands on a separator', () => {
        expect(makeSlug(`${'a'.repeat(59)} tail`)).toBe(`${'a'.repeat(59)}-${SUFFIX}`)
    })

    // Regression F-04: the 60 code point cut must not separate a mark from its consonant.
    it('UT-SLUG-08c does not cut inside a Thai grapheme', () => {
        const title = `${TH.ka.repeat(59)}${TH.namWord}`
        const boundaries = [...new Intl.Segmenter('th').segment(title)].map((s) => s.index)
        expect(boundaries).toContain(body(title).length)
    })

    it.each([
        ['empty', ''], ['spaces only', '   '], ['punctuation only', '!!!'], ['emoji only', `${PARTY}${PARTY}`], ['dashes only', '---'],
    ])('UT-SLUG-09 falls back to "story" for %s', (_label, title) => {
        expect(makeSlug(title)).toBe(`story-${SUFFIX}`)
    })

    it('UT-SLUG-10 gives the same title different slugs when the random part differs', () => {
        vi.mocked(crypto.randomUUID)
            .mockReturnValueOnce('11111111-0000-4000-8000-000000000000')
            .mockReturnValueOnce('22222222-0000-4000-8000-000000000000')
        expect(makeSlug(TH.again)).not.toBe(makeSlug(TH.again))
    })

    it('UT-SLUG-11 keeps Thai digits', () => {
        expect(body(`${TH.year} ${TH.yearNum}`)).toBe(`${TH.year}-${TH.yearNum}`)
    })

    it('UT-SLUG-12 always satisfies the DB constraint for 2000 seeded random titles', () => {
        // Latin accents, Thai marks/digits/symbols, CJK, Hangul, emoji, zero-width characters, a combining accent and whitespace
        const pool = Array.from(
            'abcXYZ019 -_.,!?%/\\\'"<>\u00e9\u00c5\u0130\u00df'
            + '\u0e01\u0e02\u0e04\u0e40\u0e41\u0e42\u0e43\u0e44\u0e31\u0e49\u0e4a\u0e4b\u0e4c\u0e33\u0e50\u0e59\u0e3f\u0e46'
            + '\u4e2d\ud55c\u{1F389}\u200b\u200d\u0301\t\n')
        let seed = 20261125
        const rand = (n: number) => {
            seed = (seed * 48271) % 2147483647
            return seed % n
        }
        for (let i = 0; i < 2000; i++) {
            const title = Array.from({ length: rand(120) }, () => pool[rand(pool.length)]).join('')
            const slug = makeSlug(title)
            const shown = JSON.stringify(title).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
            expect(slug, shown).toMatch(DB_SLUG)
            expect(slug).toBe(slug.normalize('NFC'))
            expect(Array.from(slug).length).toBeLessThanOrEqual(80)
        }
    })
})
