//  (A) ส่วน "articles" -> apps/web/src/features/articles/lib/search.test.ts  (import './search')
import { describe, it, expect } from 'vitest'
import { toGetter } from '@/lib/search'

/* ============================ (A) articles ============================ */
import { articleSearchKeys, articleMusicKeys } from './search'

const cats = [{ slug: 'life', name_th: 'ชีวิต', name_en: 'Life' }] as never[]
const moods = [
    { slug: 'calm', name_th: 'สงบ', name_en: 'Calm' },
    { slug: 'joy', name_th: 'สุข', name_en: 'Joy' },
] as never[]
const art = (o: object = {}) => ({
    title: 'ชื่อเรื่อง', author: { pen_name: 'นักเขียน' }, excerpt: 'สรุป', category: 'life', moods: ['calm', 'joy'], music: null, ...o,
}) as never

describe('articleSearchKeys', () => {
    it('UT-SRCH-20 without moods -> 4 keys, weights in order (title highest)', () => {
        const k = articleSearchKeys(cats)
        expect(k).toHaveLength(4)
        expect(k.map((x) => toGetter(x).weight)).toEqual([1, 0.8, 0.6, 0.5])
    })
    it('UT-SRCH-21 with moods -> 5th key has weight 0.4', () => {
        const k = articleSearchKeys(cats, moods)
        expect(k).toHaveLength(5)
        expect(toGetter(k[4]).weight).toBe(0.4)
    })
    it('UT-SRCH-22 returned getter values', () => {
        const k = articleSearchKeys(cats, moods)
        const a = art()
        expect(k.map((x) => toGetter(x).get(a))).toEqual(['ชื่อเรื่อง', 'นักเขียน', 'สรุป', 'ชีวิต Life', 'สงบ Calm สุข Joy'])
    })
    it('UT-SRCH-23 unknown category/mood are filtered out, no undefined', () => {
        const k = articleSearchKeys(cats, moods)
        const a = art({ category: 'nope', moods: ['joy', 'ghost'] })
        expect(toGetter(k[3]).get(a)).toBe('')
        expect(toGetter(k[4]).get(a)).toBe('สุข Joy')
        expect(toGetter(k[4]).get(art({ moods: [] }))).toBe('')
    })
})

describe('articleMusicKeys', () => {
    it('UT-SRCH-24 missing track/artist -> empty string, does not throw', () => {
        const [t, ar] = articleMusicKeys().map(toGetter)
        expect(t.get(art())).toBe('')
        expect(ar.get(art({ music: { title: 'เพลง', artist: null } }))).toBe('')
        expect(t.get(art({ music: { title: 'เพลง', artist: 'ศิลปิน' } }))).toBe('เพลง')
        expect(ar.get(art({ music: { title: 'เพลง', artist: 'ศิลปิน' } }))).toBe('ศิลปิน')
        expect(ar.weight).toBe(0.8)
    })
})