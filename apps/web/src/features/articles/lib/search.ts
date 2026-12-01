import type { Taxonomy } from '@/lib/data'
import type { FuzzyKey } from '@/lib/search'
import { Article } from '../types'

/**
 * field ที่ใช้ค้นบทความ + น้ำหนัก (ชื่อเรื่องสำคัญสุด)
 * ใส่ moods เพิ่มถ้าอยากให้ค้นด้วยชื่ออารมณ์ได้ด้วย
 */
export function articleSearchKeys(categories: readonly Taxonomy[], moods?: readonly Taxonomy[]): FuzzyKey<Article>[] {
    const names = (list: readonly Taxonomy[] | undefined, slugs: string[]) =>
        slugs
            .map((s) => list?.find((x) => x.slug === s))
            .filter((x): x is Taxonomy => Boolean(x))
            .map((x) => `${x.name_th} ${x.name_en}`)
            .join(' ')

    const keys: FuzzyKey<Article>[] = [
        { get: (a) => a.title },
        { get: (a) => a.author.pen_name, weight: 0.8 },
        { get: (a) => a.excerpt, weight: 0.6 },
        { get: (a) => names(categories, [a.category]), weight: 0.5 },
    ]
    if (moods) keys.push({ get: (a) => names(moods, a.moods), weight: 0.4 })
    return keys
}

/**
 * ค้นด้วยเพลงโดยเฉพาะ (แยกจาก articleSearchKeys): ชื่อเพลงสำคัญสุด ตามด้วยศิลปิน
 * a.music มาจาก queries.ts (clip → track)
 */
export function articleMusicKeys(): FuzzyKey<Article>[] {
    return [
        { get: (a) => a.music?.title ?? '' },
        { get: (a) => a.music?.artist ?? '', weight: 0.8 },
    ]
}