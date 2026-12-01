import { describe, it, expect } from 'vitest'
import * as content from './content'

const mod = content as unknown as Record<string, unknown>

type Pair = { path: string; th: unknown; en: unknown }
function findPairs(v: unknown, path: string, out: Pair[] = []): Pair[] {
    if (v === null || typeof v !== 'object') return out
    const o = v as Record<string, unknown>
    if ('th' in o || 'en' in o) out.push({ path, th: o.th, en: o.en })
    else for (const [k, c] of Object.entries(o)) findPairs(c, `${path}.${k}`, out)
    return out
}
/** structure only: object keys, array lengths, leaf types */
const shape = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(shape)
        : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, c]) => [k, shape(c)]))
            : typeof v
const blanks = (v: unknown, path: string): string[] =>
    typeof v === 'string' ? (v.trim() === '' || /\bTODO\b|lorem ipsum/i.test(v) ? [path] : [])
        : v !== null && typeof v === 'object' ? Object.entries(v).flatMap(([k, c]) => blanks(c, `${path}.${k}`)) : []

const pairs = findPairs(mod, 'content')

describe('legal content', () => {
    it('UT-LEGAL-01 TERMS_VERSION is a real calendar date, YYYY-MM-DD', () => {
        const v = mod.TERMS_VERSION as string
        expect(v).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10)).toBe(v)
    })
    it('UT-LEGAL-02 TERMS_VERSION is not in the future (Asia/Bangkok)', () => {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
        expect((mod.TERMS_VERSION as string) <= today).toBe(true)
    })
    it('UT-LEGAL-03 bilingual content is found (guard: the next tests must not pass on nothing)', () => {
        expect(pairs.length).toBeGreaterThan(0)
    })
    it('UT-LEGAL-04 th and en have the same documents, sections and item counts', () => {
        for (const p of pairs) expect(shape(p.en), p.path).toEqual(shape(p.th))
    })
    it('UT-LEGAL-05 no empty or placeholder text', () => {
        expect(pairs.flatMap((p) => [...blanks(p.th, `${p.path}.th`), ...blanks(p.en, `${p.path}.en`)])).toEqual([])
    })
})
