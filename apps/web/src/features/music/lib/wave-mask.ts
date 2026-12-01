// วางที่ src/features/music/lib/wave-mask.ts
// สร้าง "รูปคลื่น" เป็น SVG data URI สำหรับใช้เป็น CSS mask ของแถบเวลา (deterministic: SSR กับ client ตรงกัน)
// ใช้สูตรเดียวกับ Wave ใน Hero เพื่อให้หน้าตาเป็นตระกูลเดียวกัน

const N = 48
const W = 240
const H = 32
const STEP = W / N

const bars = Array.from({ length: N }, (_, i) => {
    const amp = 0.28 + 0.5 * Math.abs(Math.sin(i * 0.55)) * (0.6 + 0.4 * Math.cos(i * 0.21))
    const h = Math.max(6, amp * H * 1.15)
    const x = i * STEP + STEP * 0.25
    return `<rect x="${x.toFixed(2)}" y="${((H - h) / 2).toFixed(2)}" width="${(STEP * 0.5).toFixed(2)}" height="${h.toFixed(2)}" rx="${(STEP * 0.25).toFixed(2)}"/>`
}).join('')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g fill="#000">${bars}</g></svg>`

export const WAVE_MASK = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`