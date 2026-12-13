/** ตัดจากหัว โดยไม่ทิ้งครึ่ง emoji (high surrogate ค้างท้าย) */
export const safeSlice = (s: string, max: number) =>
    max <= 0 ? '' : s.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')

/** ตัดจากท้าย โดยไม่เริ่มด้วยครึ่งหลังของ emoji (low surrogate นำหน้า) */
export const safeTail = (s: string, n: number) =>
    n <= 0 ? '' : s.slice(-n).replace(/^[\uDC00-\uDFFF]/, '')