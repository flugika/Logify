//  (B) ส่วน "music"    -> apps/web/src/features/music/lib/search.test.ts     (import './search')
import { describe, it, expect } from 'vitest'
import { toGetter } from '@/lib/search'

/* ============================ (B) music ============================ */
import { trackSearchKeys, pubTrackSearchKeys } from './search'

describe('trackSearchKeys / pubTrackSearchKeys', () => {
    const ms = [{ id: 1, name_th: 'สงบ', name_en: 'Calm' }, { id: 2, name_th: 'สุข', name_en: 'Joy' }] as never[]
    it('UT-SRCH-25 song title before artist (0.8) and null artist -> empty', () => {
        const k = trackSearchKeys<{ title: string; artist: string | null }>().map(toGetter)
        expect(k.map((x) => x.weight)).toEqual([1, 0.8])
        expect(k[1].get({ title: 't', artist: null })).toBe('')
    })
    it('UT-SRCH-26 appends extra keys at the end', () => {
        const k = trackSearchKeys<{ title: string; artist: string | null }>([{ get: () => 'x', weight: 0.1 }])
        expect(k).toHaveLength(3)
    })
    it('UT-SRCH-27 pub: search by mood name th+en, unknown IDs are filtered out', () => {
        const k = pubTrackSearchKeys(ms).map(toGetter)
        const t = { title: 't', artist: 'a', mood_ids: [2, 99, 1] } as never
        expect(k[2].get(t)).toBe('สุข Joy สงบ Calm')
        expect(k[2].weight).toBe(0.4)
        expect(k[2].get({ ...(t as object), mood_ids: [] } as never)).toBe('')
    })
})