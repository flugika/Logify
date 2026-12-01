// ต้องตรงกับ constraint articles_slug_check: [a-z0-9 + ไทย U+0E00–0E7F] คั่นด้วย "-" เดี่ยว
const THAI = /[\u0E00-\u0E7F]/
// อักษรที่ไม่ใช่ไทย: ตัดเครื่องหมายกำกับ (é -> e) ไม่แตะอักษรไทย เพราะ NFD/NFKD จะแยก สระอำ
const fold = (c: string) => (THAI.test(c) ? c : c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))

export function makeSlug(title: string): string {
    const base = Array.from(title.normalize('NFC').toLowerCase())
        .map(fold)
        .join('')
        .normalize('NFC')
        .replace(/[^a-z0-9\u0E00-\u0E7F]+/g, '-')
        .replace(/^-+|-+$/g, '')

    // ตัดตาม code point กันตัดครึ่งตัวอักษร แล้วตัดขีดท้ายซ้ำ
    let head = ''
    for (const { segment } of new Intl.Segmenter('th').segment(base)) {
        if (Array.from(head + segment).length > 60) break
        head += segment
    }
    const cut = head.replace(/-+$/g, '')

    const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 8)
    return `${cut || 'story'}-${rand}`
}