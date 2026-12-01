'use client'
import { useMemo } from 'react'
import { createFuzzy, type FuzzyKey, type FuzzyOptions } from './fuzzy'

/**
 * hook สำหรับค้นหา fuzzy ใน component
 * - `keys` ต้องคงที่: ประกาศไว้นอก component หรือห่อด้วย useMemo
 *   (ถ้าสร้างใหม่ทุก render ดัชนีจะถูกสร้างใหม่ทุกครั้ง)
 * - `items` ควรเป็น reference เดิมจนกว่าข้อมูลจะเปลี่ยนจริง
 *
 *   const KEYS = [{ get: (t: TrackOption) => t.title }, { get: (t: TrackOption) => t.artist, weight: 0.9 }]
 *   const results = useFuzzy(tracks, KEYS, query)
 */
export function useFuzzy<T>(items: readonly T[], keys: readonly FuzzyKey<T>[], query: string, opts?: FuzzyOptions): T[] {
  const limit = opts?.limit
  const minScore = opts?.minScore
  const fuzzy = useMemo(() => createFuzzy(items, keys, { limit, minScore }), [items, keys, limit, minScore])
  return useMemo(() => fuzzy.search(query), [fuzzy, query])
}
