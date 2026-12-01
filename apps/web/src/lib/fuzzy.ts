// fuzzy search แบบเบา ไม่พึ่ง library: ใช้ได้ทั้ง server และ client
// ใช้กับรายการขนาดเล็กถึงกลาง (หลักร้อยถึงหลักพัน) ถ้าใหญ่กว่านั้นควรค้นที่ DB ด้วย pg_trgm

export function toGetter<T>(k: FuzzyKey<T>) {
  return typeof k === 'function'
    ? { get: k, weight: 1 }
    : { get: k.get, weight: k.weight ?? 1 }
}

/** ทำให้ข้อความเทียบกันได้: ตัดวรรณยุกต์ละติน, ตัวพิมพ์เล็ก, ตัดช่องว่าง/เครื่องหมาย */
export const normalize = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .toLowerCase()
    .replace(/[\s\-–—_.,:;|/\\()[\]{}'"`!?]+/g, '')

/** ระยะแก้ไขน้อยที่สุดระหว่าง q กับ "ช่วงใดช่วงหนึ่ง" ของ t (Levenshtein แบบหน้าต่างเลื่อน) */
function windowDist(q: string, t: string): number {
  const m = q.length
  let best = m
  const last = Math.max(0, t.length - m + 1)
  for (let i = 0; i <= last; i++) {
    const w = t.slice(i, i + m)
    const prev = Array.from({ length: w.length + 1 }, (_, k) => k)
    for (let a = 1; a <= m; a++) {
      let diag = prev[0]
      prev[0] = a
      for (let b = 1; b <= w.length; b++) {
        const tmp = prev[b]
        prev[b] = Math.min(prev[b] + 1, prev[b - 1] + 1, diag + (q[a - 1] === w[b - 1] ? 0 : 1))
        diag = tmp
      }
    }
    if (prev[w.length] < best) best = prev[w.length]
    if (best === 0) break
  }
  return best
}

/**
 * คะแนนความตรงของ q (normalize แล้ว) กับ t (normalize แล้ว) 0–100
 *  - 100..50 : q เป็นส่วนหนึ่งของ t (ตรงต้นคำได้คะแนนสูงกว่า)
 *  - 70..    : ตัวอักษรของ q เรียงตามลำดับใน t แต่ไม่ติดกัน
 *  - 40..    : พิมพ์ผิดเล็กน้อย
 *  - 0       : ไม่ตรง
 */
export function scoreText(q: string, t: string): number {
  if (!q) return 1
  if (!t) return 0
  const at = t.indexOf(q)
  if (at >= 0) return 100 - Math.min(at, 50) * 0.5

  let pos = -1, gaps = 0, ok = true
  for (const ch of q) {
    const next = t.indexOf(ch, pos + 1)
    if (next < 0) { ok = false; break }
    if (pos >= 0) gaps += next - pos - 1
    pos = next
  }
  if (ok && gaps <= q.length * 2) return 70 - gaps

  if (q.length >= 3) {
    const d = windowDist(q, t)
    if (d <= Math.max(1, Math.floor(q.length / 4))) return 40 - d * 10
  }
  return 0
}

export type FuzzyKey<T> = ((item: T) => string | null | undefined) | { get: (item: T) => string | null | undefined; weight?: number }

export type FuzzyOptions = {
  /** จำนวนผลลัพธ์สูงสุด (ค่าเริ่มต้น 50) */
  limit?: number
  /** ตัดผลที่คะแนนต่ำกว่านี้ทิ้ง (ค่าเริ่มต้น 1) */
  minScore?: number
}

export type Fuzzy<T> = {
  /** ค้นหา: คำค้นว่าง = คืนรายการเดิมตามลำดับเดิม; หลายคำ (คั่นช่องว่าง) ต้องตรงครบทุกคำ ข้าม field ได้ */
  search: (query: string) => T[]
  /** เหมือน search แต่มีคะแนนมาด้วย */
  searchScored: (query: string) => { item: T; score: number }[]
}

/**
 * สร้างตัวค้นหา (คำนวณข้อความ normalize ล่วงหน้าครั้งเดียว)
 *
 *   const f = createFuzzy(tracks, [
 *     { get: (t) => t.title },
 *     { get: (t) => t.artist, weight: 0.9 },
 *   ])
 *   f.search('wsih')
 */
export function createFuzzy<T>(items: readonly T[], keys: readonly FuzzyKey<T>[], opts: FuzzyOptions = {}): Fuzzy<T> {
  const { limit = 50, minScore = 1 } = opts
  const getters = keys.map(toGetter)
  const index = items.map((item) => ({
    item,
    texts: getters.map((g) => ({ t: normalize(g.get(item) ?? ''), w: g.weight })),
  }))

  const searchScored = (query: string) => {
    const tokens = query.trim().split(/\s+/).map(normalize).filter(Boolean)
    if (tokens.length === 0) return index.slice(0, limit).map((x) => ({ item: x.item, score: 1 }))

    const out: { item: T; score: number; i: number }[] = []
    index.forEach((x, i) => {
      let total = 0
      for (const q of tokens) {
        let best = 0
        for (const { t, w } of x.texts) best = Math.max(best, scoreText(q, t) * w)
        if (best <= 0) return // มีคำไหนไม่ตรงเลย = ตัดทิ้ง
        total += best
      }
      const score = total / tokens.length
      if (score >= minScore) out.push({ item: x.item, score, i })
    })
    return out
      .sort((a, b) => b.score - a.score || a.i - b.i) // คะแนนเท่ากัน คงลำดับเดิม
      .slice(0, limit)
      .map(({ item, score }) => ({ item, score }))
  }

  return { search: (q) => searchScored(q).map((r) => r.item), searchScored }
}
