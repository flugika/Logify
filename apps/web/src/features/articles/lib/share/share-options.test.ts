// วางที่ apps/web/src/features/articles/lib/share/share-options.test.ts  (ยังไม่ได้รันใน repo จริง)
import { describe, it, expect, vi } from 'vitest'
import {
    parseOptions, toQuery, normSegs, segCount, segsOf, gapsOf, toggleRow, toggleRowMulti, toggleSentence,
    partialStart, fitRange, defaultRange, pickUnits, plusUsed, anyPlus, stripPlus, styleQuery, styleFromQuery,
    customPalette, luminance, LIGHT_BG_LUMINANCE, DEFAULT_STYLE, MAX_ROWS, MAX_SEGS, ogOptions, ogQuery,
    SHARE_PALETTES, type Range, type Seg,
} from './share-options'

const P = (q = '') => parseOptions(new URLSearchParams(q))
const U = (i: number, kind: string, n: number) => ({ i, kind, n }) as never
const yes = () => true
const no = () => false

describe('parseOptions: defaults and enums (UT-OPT)', () => {
    it('UT-OPT-01 empty query -> all defaults', () => {
        expect(P()).toMatchObject({
            kind: 'square', layout: 'quote', theme: 'dark', bg: 'mood', font: 'serif', align: 'left',
            title: true, author: true, music: true, logo: true, s: 0, e: 0,
            more: undefined, ps: undefined, pe: undefined, h: undefined, bc: DEFAULT_STYLE.bc, bp: DEFAULT_STYLE.bp,
        })
    })
    it.each([
        ['kind', 'xx'], ['layout', '__proto__'], ['theme', 'blue'], ['bg', 'CUSTOM'], ['font', 'mono'], ['align', 'right'],
    ])('UT-OPT-02 %s=%s outside enum -> default', (k, v) => {
        expect(P(`${k}=${v}`)[k as 'kind']).toBe(DEFAULT_STYLE[k as 'kind'])
    })
    it('UT-OPT-03 flags accept only 0/1, other values use defaults', () => {
        expect(P('t=0&a=0&m=0&l=0')).toMatchObject({ title: false, author: false, music: false, logo: false })
        expect(P('t=true&a=yes&m=&l=2')).toMatchObject({ title: true, author: true, music: true, logo: true })
    })
    it.each([['2', 2], ['5', 2], ['-9', -2], ['1.6', 2], ['abc', 0], ['', 0], ['Infinity', 0], ['-0.4', 0]])(
        'UT-OPT-04 z=%s -> %s', (v, want) => { expect(P(`z=${v}`).z + 0).toBe(want) })
    it('UT-OPT-05 invalid colors are dropped, valid ones are uppercase', () => {
        for (const bad of ['zzzzzz', '12345', '%23FFFFFF', '1234567']) expect(P(`bc=${bad}`).bc).toBe(DEFAULT_STYLE.bc)
        expect(P('bc=abcdef&c1=ff00aa&c2=00ff00')).toMatchObject({ bc: 'ABCDEF', g1: 'FF00AA', g2: '00FF00' })
        expect(P('c1=red&c2=12').g1).toBe('')
    })
    it('UT-OPT-06 bp: non-a-z (2-12 chars) -> dropped; without bc -> default, with bc -> empty', () => {
        expect(P('bp=Sand').bp).toBe(DEFAULT_STYLE.bp)
        expect(P('bc=14182B&bp=Sand').bp).toBe('')
        expect(P('bc=14182B&bp=a').bp).toBe('')
        expect(P('bp=midnight').bp).toBe('midnight')
    })
    it('UT-OPT-07 h: a-z0-9 of length 1-10 only', () => {
        expect(P('h=abc123').h).toBe('abc123')
        for (const bad of ['', 'ABC', 'a'.repeat(11), 'a-b', '<x>']) expect(P(`h=${encodeURIComponent(bad)}`).h).toBeUndefined()
    })
})

describe('parseOptions: selected ranges (r, p)', () => {
    it.each([
        ['3-5', 3, 5, undefined], ['5-3', 3, 5, undefined], ['1-2,3-4', 1, 4, undefined],
        ['1-1,5-6,9-9', 1, 1, [[5, 6], [9, 9]]],
        ['1-1,3-3,5-5,7-7,9-9', 1, 1, [[3, 3], [5, 5], [7, 7]]],
        ['0-20', 0, 11, undefined],
        ['0-5,10-20', 0, 5, [[10, 15]]],
        ['2-3,abc', 2, 3, undefined],
    ])('UT-OPT-08 r=%s', (r, s, e, more) => {
        const o = P(`r=${r}`)
        expect([o.s, o.e]).toEqual([s, e])
        expect(o.more).toEqual(more)
    })
    it.each(['', 'abc', '1-', '12345-1', '-1-2', '1_2', '１-２'])('UT-OPT-09 invalid r=%j -> 0-0', (r) => {
        const o = P(`r=${encodeURIComponent(r)}`)
        expect([o.s, o.e, o.more]).toEqual([0, 0, undefined])
    })
    it('UT-OPT-10 invariants: <=MAX_SEGS segments, <=MAX_ROWS rows, sorted, non-adjacent (deterministic PRNG)', () => {
        let s = 42
        const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296
        for (let n = 0; n < 300; n++) {
            const parts = Array.from({ length: 1 + Math.floor(rnd() * 9) }, () => `${Math.floor(rnd() * 30)}-${Math.floor(rnd() * 30)}`)
            const segs = segsOf(P('r=' + parts.join(',')))
            expect(segs.length).toBeGreaterThanOrEqual(1)
            expect(segs.length).toBeLessThanOrEqual(MAX_SEGS)
            expect(segCount(segs)).toBeLessThanOrEqual(MAX_ROWS)
            segs.forEach(([a, b], i) => { expect(a).toBeLessThanOrEqual(b); if (i) expect(a).toBeGreaterThan(segs[i - 1][1] + 1) })
        }
    })
    it('UT-OPT-11 p (partial sentences) applies only to single block with no more', () => {
        expect(P('r=2-2&p=3-1')).toMatchObject({ ps: 1, pe: 3 })
        expect(P('r=2-3&p=1-2').ps).toBeUndefined()
        expect(P('r=2-2,5-5&p=1-2').ps).toBeUndefined()
        expect(P('r=2-2&p=1000-1').ps).toBeUndefined()
    })
})

describe('toQuery / round-trip', () => {
    it('UT-OPT-12 defaults -> deterministic query (fixed key order)', () => {
        expect(toQuery(P())).toBe('kind=square&layout=quote&theme=dark&bg=mood&font=serif&align=left&t=1&a=1&m=1&l=1&r=0-0')
    })
    it.each([
        '', 'r=1-2,5-6&layout=paper&kind=story&z=-1&t=0',
        'bg=custom&bc=14182B&bp=midnight&c1=ff0000&c2=00ff00', 'r=4-4&p=2-5&h=abc123', 'bg=custom&bc=ABCDEF',
    ])('UT-OPT-13 parse(toQuery(parse(%j))) round-trips identically', (q) => {
        const a = P(q)
        expect(P(toQuery(a))).toEqual(a)
    })
    it('UT-OPT-14 custom colors (bc/bp/c1/c2) included only when bg=custom', () => {
        expect(toQuery(P('bg=mood&bc=14182B&bp=midnight&c1=FF0000'))).not.toMatch(/(^|&)(bc|bp|c1|c2)=/)
        expect(toQuery(P('bg=custom&bc=14182B&bp=midnight'))).toMatch(/bc=14182B.*bp=midnight/)
    })
    it('UT-OPT-15 z=0 omitted, z!=0 included', () => {
        expect(toQuery(P('z=0'))).not.toContain('z=')
        expect(toQuery(P('z=-1'))).toContain('z=-1')
    })
})

describe('normSegs / segCount', () => {
    it.each([
        [[], []], [[[1, 5], [3, 8]], [[1, 8]]], [[[1, 2], [3, 4]], [[1, 4]]], [[[1, 2], [4, 5]], [[1, 2], [4, 5]]],
        [[[7, 9], [1, 2]], [[1, 2], [7, 9]]], [[[5, 3]], [[3, 5]]],
        [[[0, 0], [2, 2], [4, 4], [6, 6], [8, 8]], [[0, 0], [2, 2], [4, 4], [6, 6]]],
    ] as [Seg[], Seg[]][])('UT-OPT-16 normSegs(%j)', (inp, want) => { expect(normSegs(inp)).toEqual(want) })
    it('UT-OPT-17 does not mutate input (frozen)', () => {
        const inp = Object.freeze([Object.freeze([5, 6]), Object.freeze([1, 2])]) as unknown as Seg[]
        expect(() => normSegs(inp)).not.toThrow()
    })
    it('UT-OPT-18 segCount / gapsOf', () => {
        expect(segCount([[1, 3], [5, 5]])).toBe(4)
        expect(gapsOf(null)).toBe(0)
        expect(gapsOf({ s: 1, e: 1, more: [[3, 3], [5, 5]] })).toBe(2)
    })
})

describe('customPalette / luminance (UT-PAL)', () => {
    it('UT-OPT-19 luminance boundary values', () => {
        expect(luminance('000000')).toBe(0)
        expect(luminance('FFFFFF')).toBeCloseTo(1, 3)
        expect(LIGHT_BG_LUMINANCE).toBe(0.18)
    })
    it.each([['777777', true], ['737373', false], [DEFAULT_STYLE.bc, true], ['14182B', false]])(
        'UT-OPT-20 background %s light=%s', (bc, light) => { expect(customPalette(bc, '').light).toBe(light) })
    it('UT-OPT-21 invalid background color -> default, no NaN', () => {
        const c = customPalette('nope', '')
        expect(c.bg).toBe('243,230,211')
        expect(JSON.stringify(c)).not.toContain('NaN')
    })
    it('UT-OPT-22 preset palette uses its g1/g2 when bp matches and background polarity matches', () => {
        expect(customPalette('14182B', 'midnight')).toMatchObject({ g1: '91,108,255', g2: '199,125,255' })
        expect(customPalette('14182B', 'sand').g1).not.toBe('91,108,255') // mismatched polarity -> generated
        expect(customPalette('14182B', 'midnight', 'ff0000').g1).toBe('255,0,0')
    })
    it.each(['000000', 'FFFFFF', '808080', 'FF0000', '00FF00', '0000FF', '010203'])('UT-OPT-23 background %s -> rgb channels are integers 0..255', (bc) => {
        const c = customPalette(bc, '')
        for (const k of ['bg', 'g1', 'g2'] as const) {
            expect(c[k]).toMatch(/^\d{1,3},\d{1,3},\d{1,3}$/)
            c[k].split(',').forEach((v) => expect(Number(v)).toBeLessThanOrEqual(255))
        }
    })
    it('UT-OPT-24 all palettes: dark/light name matches luminance, valid hex', () => {
        const light = new Set(['sand', 'rose', 'mist'])
        for (const p of SHARE_PALETTES) {
            for (const h of [p.bg, p.g1, p.g2]) expect(h).toMatch(/^[0-9A-F]{6}$/)
            expect(customPalette(p.bg, p.id).light).toBe(light.has(p.id))
        }
    })
})

describe('toggleRow', () => {
    it('UT-OPT-25 empty -> selects row / does not fit -> blocked', () => {
        expect(toggleRow(null, 3, yes)).toEqual({ range: { s: 3, e: 3 } })
        expect(toggleRow(null, 3, no)).toEqual({ range: null, blocked: true })
    })
    it.each([
        [{ s: 3, e: 3 }, 3, null],
        [{ s: 2, e: 4 }, 2, { s: 3, e: 4 }],
        [{ s: 2, e: 4 }, 4, { s: 2, e: 3 }],
        [{ s: 2, e: 4 }, 3, { s: 3, e: 3 }],
        [{ s: 2, e: 4 }, 6, { s: 2, e: 6 }],
        [{ s: 2, e: 4 }, 0, { s: 0, e: 4 }],
    ])('UT-OPT-26 %j toggle row %s', (r, i, want) => { expect(toggleRow(r, i, yes).range).toEqual(want) })
    it('UT-OPT-27 does not fit -> returns original range (same reference) + blocked', () => {
        const r = { s: 2, e: 4 }
        const out = toggleRow(r, 6, no)
        expect(out.blocked).toBe(true)
        expect(out.range).toBe(r)
    })
    it('UT-OPT-28 fits is called with the candidate range', () => {
        const f = vi.fn(() => true)
        toggleRow({ s: 2, e: 4 }, 6, f)
        expect(f).toHaveBeenCalledWith(2, 6)
    })
})

describe('toggleRowMulti (Plus)', () => {
    it('UT-OPT-29 add/merge/remove', () => {
        expect(toggleRowMulti(null, 3, yes).range).toEqual({ s: 3, e: 3 })
        expect(toggleRowMulti({ s: 3, e: 3 }, 5, yes).range).toEqual({ s: 3, e: 3, more: [[5, 5]] })
        expect(toggleRowMulti({ s: 3, e: 3, more: [[5, 5]] }, 4, yes).range).toEqual({ s: 3, e: 5 })
        expect(toggleRowMulti({ s: 3, e: 5 }, 4, yes).range).toEqual({ s: 3, e: 3, more: [[5, 5]] })
        expect(toggleRowMulti({ s: 3, e: 3 }, 3, yes).range).toBeNull()
    })
    it('UT-OPT-30 exceeds MAX_SEGS -> blocked limit (does not call fitsSegs)', () => {
        const r: Range = { s: 0, e: 0, more: [[2, 2], [4, 4], [6, 6]] }
        const f = vi.fn(() => true)
        const out = toggleRowMulti(r, 8, f)
        expect(out).toMatchObject({ blocked: 'limit' })
        expect(out.range).toBe(r)
        expect(f).not.toHaveBeenCalled()
    })
    it('UT-OPT-31 does not fit -> blocked fit and fitsSegs receives sorted segments', () => {
        const f = vi.fn(() => false)
        const r: Range = { s: 3, e: 3 }
        const out = toggleRowMulti(r, 5, f)
        expect(out).toMatchObject({ blocked: 'fit' })
        expect(out.range).toBe(r)
        expect(f).toHaveBeenCalledWith([[3, 3], [5, 5]])
    })
})

describe('toggleSentence / partialStart', () => {
    const base = { s: 2, e: 2 }
    it.each([
        [base, 0, { s: 2, e: 2, ps: 1, pe: 3 }],
        [base, 3, { s: 2, e: 2, ps: 0, pe: 2 }],
        [base, 1, { s: 2, e: 2, ps: 1, pe: 1 }],
        [{ ...base, ps: 1, pe: 1 }, 1, { s: 2, e: 2 }],
        [{ ...base, ps: 1, pe: 1 }, 3, { s: 2, e: 2, ps: 1, pe: 3 }],
        [{ ...base, ps: 1, pe: 1 }, 0, { s: 2, e: 2, ps: 0, pe: 1 }],
        [{ ...base, ps: 0, pe: 2 }, 3, { s: 2, e: 2 }],
    ])('UT-OPT-32 %j toggle sentence %s (4 sentences total)', (r, k, want) => {
        const out = toggleSentence(r, k, 4, yes)
        expect(out.range).toEqual(want)
        if (!('ps' in want)) expect('ps' in out.range).toBe(false)
    })
    it('UT-OPT-33 does not fit -> blocked and returns original range', () => {
        const out = toggleSentence(base, 0, 4, no)
        expect(out).toEqual({ range: base, blocked: true })
        expect(out.range).toBe(base)
    })
    it('UT-OPT-34 partialStart', () => {
        expect(partialStart(5, 4, (_a, b) => b <= 1)).toEqual({ s: 5, e: 5, ps: 0, pe: 1 })
        expect(partialStart(5, 4, yes)).toEqual({ s: 5, e: 5, ps: 0, pe: 3 })
        expect(partialStart(5, 4, no)).toBeNull()
    })
})

describe('fitRange', () => {
    const fits3 = (s: number, e: number) => e - s + 1 <= 3
    it('UT-OPT-35 null / already fits -> same reference', () => {
        expect(fitRange(null, fits3)).toBeNull()
        const r = { s: 2, e: 3 }
        expect(fitRange(r, fits3)).toBe(r)
    })
    it('UT-OPT-36 trims end until it fits / nothing fits -> null', () => {
        expect(fitRange({ s: 2, e: 6 }, fits3)).toEqual({ s: 2, e: 4 })
        expect(fitRange({ s: 2, e: 6 }, no)).toBeNull()
    })
    it('UT-OPT-37 partial sentences: trims pe down, no partFits -> unchanged, none fit -> null', () => {
        const r = { s: 1, e: 1, ps: 0, pe: 3 }
        const pf = vi.fn(() => (_a: number, b: number) => b <= 1)
        expect(fitRange(r, fits3, pf)).toEqual({ s: 1, e: 1, ps: 0, pe: 1 })
        expect(pf).toHaveBeenCalledWith(1)
        expect(fitRange(r, fits3)).toBe(r)
        expect(fitRange(r, fits3, () => no)).toBeNull()
    })
    it('UT-OPT-38 multiple segments: drops trailing segments until it fits', () => {
        const r: Range = { s: 0, e: 0, more: [[2, 2], [4, 4]] }
        expect(fitRange(r, yes, undefined, () => true)).toBe(r)
        expect(fitRange(r, yes, undefined, (segs) => segs.length <= 2)).toEqual({ s: 0, e: 0, more: [[2, 2]] })
        expect(fitRange(r, yes)).toEqual({ s: 0, e: 0 }) // no fitsSegs = treated as not fitting, keeps first segment
    })
})

describe('defaultRange / pickUnits', () => {
    it('UT-OPT-39 priority order: pullQuote > paragraph/verse(>=20) > anything with length >=12', () => {
        expect(defaultRange([U(0, 'paragraph', 50), U(1, 'pullQuote', 20), U(2, 'verse', 30)], yes)).toEqual({ s: 1, e: 1 })
        expect(defaultRange([U(0, 'paragraph', 50), U(1, 'pullQuote', 11)], yes)).toEqual({ s: 0, e: 0 })
        expect(defaultRange([U(0, 'paragraph', 15)], yes)).toEqual({ s: 0, e: 0 })
    })
    it('UT-OPT-40 skips non-fitting / too short / empty -> null', () => {
        expect(defaultRange([U(0, 'pullQuote', 20), U(1, 'paragraph', 50)], (s) => s !== 0)).toEqual({ s: 1, e: 1 })
        expect(defaultRange([U(0, 'paragraph', 11)], yes)).toBeNull()
        expect(defaultRange([], yes)).toBeNull()
    })
    it('UT-OPT-41 pickUnits', () => {
        const units = ['a', 'b', 'c', 'd'] as never[]
        expect(pickUnits(units, null)).toEqual([])
        expect(pickUnits(units, { s: 1, e: 2 })).toEqual(['b', 'c'])
        expect(pickUnits(units, { s: 0, e: 0, more: [[2, 3]] })).toEqual(['a', 'c', 'd'])
    })
    it('UT-OPT-42 legacy link: partial sentence index out of bounds -> [] without throwing', () => {
        expect(pickUnits([], { s: 5, e: 5, ps: 0, pe: 1 })).toEqual([])
    })
})

describe('Plus gating (P0)', () => {
    const plusQ = 'bg=custom&layout=paper&r=1-1,3-3&h=abc'
    it('UT-OPT-43 plusUsed / anyPlus', () => {
        expect(plusUsed(P(plusQ))).toEqual({ customBg: true, layouts: true, multi: true })
        expect(anyPlus(plusUsed(P('bg=cover&layout=record')))).toBe(false)
        for (const l of ['paper', 'chat', 'polaroid']) expect(plusUsed(P(`layout=${l}`)).layouts).toBe(true)
        for (const l of ['quote', 'record']) expect(plusUsed(P(`layout=${l}`)).layouts).toBe(false)
    })
    it('UT-OPT-44 stripPlus: keeps only free-tier options, does not mutate input', () => {
        const o = P(plusQ)
        const snapshot = JSON.stringify(o)
        const s = stripPlus(o)
        expect(s).toMatchObject({ bg: 'mood', layout: 'quote', more: undefined, h: undefined })
        expect(JSON.stringify(o)).toBe(snapshot)
    })
    it('UT-OPT-45 stripPlus output leaves no Plus features (all combinations)', () => {
        for (const bg of ['mood', 'cover', 'plain', 'custom'])
            for (const layout of ['quote', 'record', 'paper', 'chat', 'polaroid'])
                for (const r of ['1-1', '1-1,4-4'])
                    expect(anyPlus(plusUsed(stripPlus(P(`bg=${bg}&layout=${layout}&r=${r}`))))).toBe(false)
    })
    it('UT-OPT-46 keeps h when there are no extra segments (single segment unchanged)', () => {
        expect(stripPlus(P('bg=custom&layout=chat&r=1-1&h=abc')).h).toBe('abc')
    })
})

describe('styleQuery / ogOptions', () => {
    it('UT-OPT-47 styleQuery omits r/h/p and round-trips', () => {
        const q = new URLSearchParams(styleQuery(DEFAULT_STYLE))
        for (const k of ['r', 'h', 'p']) expect(q.has(k)).toBe(false)
        expect(styleFromQuery(styleQuery(DEFAULT_STYLE))).toEqual(DEFAULT_STYLE)
        const custom = { ...DEFAULT_STYLE, bg: 'custom' as const, bc: '14182B', bp: 'midnight', layout: 'paper' as const, z: 1 }
        expect(styleFromQuery(styleQuery(custom))).toEqual(custom)
    })
    it('UT-OPT-48 ogOptions: kind=og, music=false, does not mutate input', () => {
        const o = P('kind=story&m=1')
        const og = ogOptions(o)
        expect(og).toMatchObject({ kind: 'og', music: false })
        expect(o).toMatchObject({ kind: 'story', music: true })
        expect(ogQuery(o)).toMatch(/kind=og/)
        expect(ogQuery(o)).toMatch(/m=0/)
    })
})