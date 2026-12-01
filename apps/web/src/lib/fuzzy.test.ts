// apps/web/src/lib/fuzzy.test.ts   P1   UT-FUZ-01..
import { describe, expect, it } from 'vitest'
import { createFuzzy, normalize, scoreText, toGetter } from './fuzzy'

// Thai samples are written as escapes so the source and the test output stay English-only.
const TH_HELLO = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35'
const TH_HELLO_PART = '\u0e2a\u0e27\u0e31\u0e2a'
const TH_KRAP = '\u0e04\u0e23\u0e31\u0e1a'
const TH_TEE = '\u0e17\u0e35\u0e48'

describe('normalize', () => {
    it.each([
        ['Café', 'cafe'], ['  Hello,  World! ', 'helloworld'], ["it's-a_test.", 'itsatest'], ['A/B\\C|D', 'abcd'], ['(x)[y]{z}', 'xyz'], ['', ''],
    ])('UT-FUZ-01 normalize(%j) -> %j', (s, want) => { expect(normalize(s)).toBe(want) })
    it('UT-FUZ-01b normalize keeps Thai text and only drops the space', () => {
        expect(normalize(`${TH_HELLO} ${TH_KRAP}`)).toBe(`${TH_HELLO}${TH_KRAP}`)
    })
    it('UT-FUZ-02 strips Latin diacritics but keeps Thai tone marks / vowels (they are not in U+0300..U+036F)', () => {
        expect(normalize(TH_TEE)).toBe(TH_TEE); expect(normalize('Ångström')).toBe('angstrom')
    })
})

describe('scoreText', () => {
    it('UT-FUZ-03 empty query = 1, empty text = 0', () => { expect(scoreText('', 'abc')).toBe(1); expect(scoreText('a', '')).toBe(0) })
    it('UT-FUZ-04 substring: 100 at the start, minus 0.5 per position, capped at 75', () => {
        expect(scoreText('abc', 'abcdef')).toBe(100); expect(scoreText('cd', 'abcdef')).toBe(99)
        expect(scoreText('z', 'a'.repeat(60) + 'z')).toBe(75); expect(scoreText('z', 'a'.repeat(200) + 'z')).toBe(75)
    })
    it('UT-FUZ-05 subsequence: 70 minus the gaps; allowed up to 2 gaps per query character', () => {
        expect(scoreText('abc', 'axbxc')).toBe(68)
        expect(scoreText('ab', 'a' + 'x'.repeat(4) + 'b')).toBe(66)       // 4 gaps = 2 * length -> still allowed
        expect(scoreText('ab', 'a' + 'x'.repeat(5) + 'b')).toBe(0)        // 5 gaps -> rejected (and too far for a typo match)
    })
    it('UT-FUZ-06 one wrong character in a 4+ char query still matches (30); two wrong characters do not', () => {
        expect(scoreText('wxsh', 'wish')).toBe(30)
        expect(scoreText('wsih', 'wish')).toBe(0)           // a transposition costs 2 edits
    })
    it('UT-FUZ-07 typo tolerance needs 3+ characters', () => { expect(scoreText('xb', 'ab')).toBe(0) })
    it('UT-FUZ-08 order matters for the subsequence rule', () => { expect(scoreText('ba', 'xaxbx')).toBeLessThan(70) })
    it('UT-FUZ-09 unrelated text scores 0', () => { expect(scoreText('qqq', 'hello world')).toBe(0) })
})

describe('toGetter', () => {
    it('UT-FUZ-10 function key = weight 1; object key keeps its weight, default 1', () => {
        const f = (x: { a: string }) => x.a
        expect(toGetter(f)).toEqual({ get: f, weight: 1 })
        expect(toGetter({ get: f, weight: 0.5 }).weight).toBe(0.5)
        expect(toGetter({ get: f }).weight).toBe(1)
    })
})

describe('createFuzzy', () => {
    type It = { title: string; artist?: string | null }
    const items: It[] = [
        { title: 'Wish You Were Here', artist: 'Pink Floyd' }, { title: 'Hello', artist: 'Adele' },
        { title: 'Shine On', artist: 'Pink Floyd' }, { title: TH_HELLO, artist: null }, { title: 'World', artist: 'Hello Band' },
    ]
    const keys = [{ get: (x: It) => x.title }, { get: (x: It) => x.artist, weight: 0.9 }]
    const f = createFuzzy(items, keys)

    it('UT-FUZ-11 empty / whitespace-only query returns the items in the original order with score 1', () => {
        expect(f.search('')).toEqual(items); expect(f.search('   ')).toEqual(items)
        expect(f.searchScored('').every((r) => r.score === 1)).toBe(true)
    })
    it('UT-FUZ-12 empty query respects the limit', () => { expect(createFuzzy(items, keys, { limit: 2 }).search('')).toEqual(items.slice(0, 2)) })
    it('UT-FUZ-13 matches on any key, ranks better matches first, keeps the original order on equal scores', () => {
        const r = f.search('pink')
        expect(r).toEqual([items[0], items[2]])                    // both artist matches, equal score -> original order
        expect(f.search('hello').map((x) => x.title)).toEqual(['Hello', 'World'])   // title (100) beats artist (90)
    })
    it('UT-FUZ-14 matches Thai text', () => { expect(f.search(TH_HELLO_PART)).toEqual([items[3]]) })
    it('UT-FUZ-15 multiple words must ALL match, across different fields', () => {
        expect(f.search('wish pink')).toEqual([items[0]])
        expect(f.search('wish adele')).toEqual([])
    })
    it('UT-FUZ-16 a weight below 1 lowers the score of that field', () => {
        const s = (q: string) => f.searchScored(q)
        expect(s('adele')[0].score).toBeCloseTo(90); expect(s('hello')[0].score).toBe(100)
    })
    it('UT-FUZ-17 a missing / null field is treated as empty text', () => {
        expect(f.search('xyzzy')).toEqual([]); expect(() => f.search('adele')).not.toThrow()
    })
    it('UT-FUZ-18 limit caps the number of results (default 50); minScore drops weak matches', () => {
        const many = Array.from({ length: 80 }, (_, i) => ({ title: `track ${i}` }))
        expect(createFuzzy(many, [(x) => x.title]).search('track')).toHaveLength(50)
        expect(createFuzzy(many, [(x) => x.title], { limit: 5 }).search('track')).toHaveLength(5)
        const typo = createFuzzy([{ title: 'wish' }], [(x) => x.title])
        expect(typo.search('wxsh')).toHaveLength(1)
        expect(createFuzzy([{ title: 'wish' }], [(x) => x.title], { minScore: 50 }).search('wxsh')).toEqual([])
    })
    it('UT-FUZ-19 ignores case, punctuation and accents in the query and in the data', () => {
        expect(createFuzzy([{ title: 'Café del Mar' }], [(x) => x.title]).search('CAFE-DEL')).toHaveLength(1)
    })
    it('UT-FUZ-20 works with an empty item list', () => { expect(createFuzzy([], [() => '']).search('a')).toEqual([]) })
})
