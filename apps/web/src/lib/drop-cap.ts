/** ย่อหน้าที่ตัวอักษรแรกใหญ่ได้ต้องยาวพอ ไม่งั้นดูเพี้ยน */
export const DROPCAP_MIN = 30

const LEAD_VOWEL = /^[เแโใไ]$/

/** ความยาว (หน่วย UTF-16) ของ "ตัวอักษรแรก" ที่ควรขยาย: 1 grapheme หรือ สระหน้า + พยัญชนะ */
export function dropCapLen(text: string): number {
  if (!text) return 0
  try {
    const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)[Symbol.iterator]()
    let first = it.next().value?.segment ?? ''
    if (LEAD_VOWEL.test(first)) first += it.next().value?.segment ?? ''
    return first.length
  } catch {
    return Array.from(text)[0]?.length ?? 0
  }
}
