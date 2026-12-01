// validate + เปิดรูป + ครอปตามที่ผู้ใช้เลือก (ฝั่ง client) ก่อนอัปโหลด
export type ImageKind = 'avatar' | 'cover'
export type ImageErrorCode = 'type' | 'size' | 'dimensions' | 'decode'

const MB = 1024 * 1024
export const IMAGE_RULES = {
  // ไฟล์ต้นฉบับใหญ่ได้ เพราะเราครอป/ย่อให้ก่อนอัปโหลด
  avatar: { maxBytes: 5 * MB, minW: 200, minH: 200, ratio: 1, outW: 512 },   // 1:1
  cover: { maxBytes: 10 * MB, minW: 1200, minH: 400, ratio: 3, outW: 2000 }, // 3:1
} as const

export const ACCEPT = 'image/jpeg,image/png,image/webp'
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp']

/* ---------- ปกถูกแสดงจริงกี่แบบ ----------
   ตัวเลขอ้างอิงจากหน้าโปรไฟล์ (h-44 / sm:h-60, avatar h-24 / h-28, -mt-14 / -mt-16, max-w-[1200px])
   ถ้า COVER_PROFILE_CLASS ใน features/articles/lib/cover.ts ต่างจากนี้ ให้แก้ w/h ตรงนี้ที่เดียว */
export const COVER_ANCHOR_Y = 0.3 // = object-[50%_30%] ที่หน้าโปรไฟล์ใช้
export type CoverViewKey = 'mobile' | 'tablet' | 'desktop'

const RAW_VIEWS: { key: CoverViewKey; w: number; h: number; avatarX: number; d: number; ov: number }[] = [
  { key: 'mobile', w: 390, h: 176, avatarX: 20, d: 96, ov: 56 },
  { key: 'tablet', w: 768, h: 240, avatarX: 32, d: 112, ov: 64 },
  { key: 'desktop', w: 1440, h: 240, avatarX: 152, d: 112, ov: 64 },
]

export const COVER_VIEWS = RAW_VIEWS.map((v) => ({ ...v, ratio: v.w / v.h }))
export type CoverView = (typeof COVER_VIEWS)[number]

/** ส่วนของรูปปก (สัดส่วน 0–1) ที่จอนั้นมองเห็นจริงด้วย object-cover */
export function visibleBox(viewRatio: number, imgRatio: number = IMAGE_RULES.cover.ratio) {
  if (viewRatio >= imgRatio) {
    const h = imgRatio / viewRatio
    return { x: 0, y: (1 - h) * COVER_ANCHOR_Y, w: 1, h }
  }
  const w = viewRatio / imgRatio
  return { x: (1 - w) / 2, y: 0, w, h: 1 }
}

export class ImageError extends Error {
  constructor(public code: ImageErrorCode) { super(code) }
}

/** ตรวจไฟล์แล้ว decode เป็น <img> (เบราว์เซอร์หมุนตาม EXIF ให้เอง) — ผู้เรียกต้อง revoke url เมื่อเลิกใช้ */
export async function openImage(file: File, kind: ImageKind) {
  const r = IMAGE_RULES[kind]
  if (!ALLOWED.includes(file.type)) throw new ImageError('type')
  if (file.size > r.maxBytes) throw new ImageError('size')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    if (img.naturalWidth < r.minW || img.naturalHeight < r.minH) throw new ImageError('dimensions')
    return { img, url }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e instanceof ImageError ? e : new ImageError('decode')
  }
}

export type CropArea = { x: number; y: number; width: number; height: number }

export async function cropToBlob(img: HTMLImageElement, a: CropArea, kind: ImageKind, outW?: number, quality = 0.88): Promise<Blob> {
  const r = IMAGE_RULES[kind]
  const w = Math.min(outW ?? r.outW, Math.round(a.width))
  const h = Math.round(w / r.ratio)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff' // PNG โปร่งใสจะได้พื้นขาวตอนเป็น JPEG
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(img, a.x, a.y, a.width, a.height, 0, 0, w, h)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new ImageError('decode'))), 'image/jpeg', quality))
}