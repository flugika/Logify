import type { FuzzyKey } from '@/lib/search'
import type { Mood } from '@/lib/types'
import type { PubTrack } from '../types'

type Named = { title: string; artist: string | null }

/** keys พื้นฐาน: ชื่อเพลงสำคัญสุด ตามด้วยศิลปิน */
export function trackSearchKeys<T extends Named>(extra: FuzzyKey<T>[] = []): FuzzyKey<T>[] {
    return [{ get: (t) => t.title }, { get: (t) => t.artist ?? '', weight: 0.8 }, ...extra]
}

/** หน้า public: ค้นด้วยชื่ออารมณ์ได้ด้วย (ไทย+อังกฤษ) */
export function pubTrackSearchKeys(moods: readonly Mood[]): FuzzyKey<PubTrack>[] {
    const names = (ids: number[]) =>
        ids
            .map((id) => moods.find((m) => m.id === id))
            .filter((m): m is Mood => Boolean(m))
            .map((m) => `${m.name_th} ${m.name_en}`)
            .join(' ')
    return trackSearchKeys<PubTrack>([{ get: (t) => names(t.mood_ids), weight: 0.4 }])
}