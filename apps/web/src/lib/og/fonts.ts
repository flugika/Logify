import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// ฟอนต์สำหรับ next/og (satori): ใช้ร่วมกันได้ทั้งการ์ดโปรไฟล์และการ์ดบทความ
// next/og อ่านฟอนต์จาก next/font ไม่ได้ ต้องใช้ TTF แบบ static
// ลำดับ: ไฟล์ใน src/assets/fonts/ (ถ้าวางไว้) → ไม่มีก็ดึงจาก Google Fonts ตอนเรนเดอร์ครั้งแรกแล้วเก็บในหน่วยความจำ
const fontCache = new Map<string, Promise<ArrayBuffer | Buffer>>()

async function googleFont(family: string, weight: number): Promise<ArrayBuffer> {
    // ไม่ส่ง User-Agent → Google ตอบเป็น TTF (satori อ่าน woff2 ไม่ได้)
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`)).text()
    const url = css.match(/src:\s*url\((.+?)\)\s*format\('(?:opentype|truetype)'\)/)?.[1]
    if (!url) throw new Error(`font url not found: ${family} ${weight}`)
    const res = await fetch(url)
    if (!res.ok) throw new Error(`font download failed: ${family} ${weight}`)
    return res.arrayBuffer()
}

function loadFont(file: string, family: string, weight: number) {
    let p = fontCache.get(file)
    if (!p) {
        p = readFile(join(process.cwd(), 'src/assets/fonts', file)).catch(() => googleFont(family, weight))
        p.catch(() => fontCache.delete(file)) // พลาดครั้งนี้ ครั้งหน้าลองใหม่
        fontCache.set(file, p)
    }
    return p
}

/** [Sans 400, Sans 700, Serif 700, Serif 400] */
export const loadFonts = () =>
    Promise.all([
        loadFont('NotoSansThai-Regular.ttf', 'Noto+Sans+Thai', 400),
        loadFont('NotoSansThai-Bold.ttf', 'Noto+Sans+Thai', 700),
        loadFont('NotoSerifThai-Bold.ttf', 'Noto+Serif+Thai', 700),
        loadFont('NotoSerifThai-Regular.ttf', 'Noto+Serif+Thai', 400),
    ])
