// apps/web/src/lib/i18n/parity.test.ts   UT-I18N (P1)
// Walks getT('th') vs getT('en'), so every dictionary wired into t.ts is covered automatically.
import { describe, it, expect } from 'vitest'
import { getDict, getT } from '@/lib/i18n'

type Leaf = { type: string; value: unknown }
function flatten(v: unknown, path = '', out = new Map<string, Leaf>()): Map<string, Leaf> {
    if (v !== null && typeof v === 'object') {
        for (const [k, child] of Object.entries(v)) flatten(child, path ? `${path}.${k}` : k, out)
    } else out.set(path, { type: typeof v, value: v })
    return out
}

const th = flatten(getT('th'))
const en = flatten(getT('en'))
const strings = (m: Map<string, Leaf>) => [...m].filter((e): e is [string, { type: 'string'; value: string }] => e[1].type === 'string')
const holders = (s: string) => (s.match(/\{\{?\s*[\w.]+\s*\}?\}|%[sd]/g) ?? []).sort()
const THAI = /[ก-ฺเ-๛]/ // U+0E3F (฿) is allowed in English
// intentional exceptions: add here, with a reason
const ALLOW_THAI_IN_EN = new Set(['ไทย'])
const ALLOW_EMPTY = new Set(['supportLegal.post'])   // trailing sentence fragment, empty in this wording

describe('i18n parity', () => {
    it('UT-I18N-01 th and en expose exactly the same keys', () => {
        expect({
            missingInEn: [...th.keys()].filter((k) => !en.has(k)),
            missingInTh: [...en.keys()].filter((k) => !th.has(k)),
        }).toEqual({ missingInEn: [], missingInTh: [] })
    })
    it('UT-I18N-02 each key has the same value type in both locales', () => {
        const diff = [...th].filter(([k, l]) => en.has(k) && en.get(k)!.type !== l.type).map(([k, l]) => `${k}: th=${l.type} en=${en.get(k)!.type}`)
        expect(diff).toEqual([])
    })
    it.each([['th', th], ['en', en]] as const)('UT-I18N-03 %s has no empty / TODO / broken values', (_l, m) => {
        const bad = [
            ...[...m].filter(([, l]) => l.value === undefined || l.value === null).map(([k]) => `${k}: nullish`),
            ...strings(m).filter(([k, l]) => (l.value.trim() === '' && !ALLOW_EMPTY.has(k)) || /\bTODO\b|\[object Object\]|\bundefined\b/.test(l.value)).map(([k, l]) => `${k}: ${JSON.stringify(l.value)}`),
        ]
        expect(bad).toEqual([])
    })
    it('UT-I18N-04 placeholders match between locales', () => {
        const diff = strings(th)
            .filter(([k]) => en.get(k)?.type === 'string')
            .filter(([k, l]) => holders(l.value).join() !== holders(en.get(k)!.value as string).join())
            .map(([k]) => k)
        expect(diff).toEqual([])
    })
    it('UT-I18N-05 English strings contain no Thai text', () => {
        expect(strings(en).filter(([, l]) => THAI.test(l.value) && !ALLOW_THAI_IN_EN.has(l.value)).map(([k]) => k)).toEqual([])
    })
    it('UT-I18N-06 no top-level group is identical in both locales (untranslated / hard-wired to one locale)', () => {
        const a = getT('th') as unknown as Record<string, unknown>
        const b = getT('en') as unknown as Record<string, unknown>
        const same = Object.keys(a).filter((k) => typeof a[k] === 'object' && JSON.stringify(a[k]) === JSON.stringify(b[k]))
        expect(same).toEqual([])
    })
    it.each(['', 'fr', 'TH', '__proto__'])('UT-I18N-07 getDict(%j) falls back to th', (l) => {
        expect(getDict(l)).toBe(getDict('th'))
    })
})