// apps/web/src/features/profile/lib/profile-image.test.ts  ·  UT-IMG-01..06 (P2)
// openImage/cropToBlob ใช้ API ของเบราว์เซอร์ → stub ด้วย vi.stubGlobal (ไม่แตะ jsdom/canvas จริง)
import { describe, it, expect, afterEach, vi } from 'vitest'
import { visibleBox, openImage, cropToBlob, ImageError, IMAGE_RULES, COVER_VIEWS, COVER_ANCHOR_Y } from './profile-image'

const MB = 1024 * 1024

describe('visibleBox', () => {
  it('อัตราส่วนเท่ารูป (3) → เห็นทั้งรูป', () => {
    expect(visibleBox(3)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
  it('จอกว้างกว่ารูป (6) → ตัดบน/ล่าง h = 0.5 โดย anchor ที่ 30%', () => {
    const b = visibleBox(6)
    expect(b.x).toBe(0)
    expect(b.w).toBe(1)
    expect(b.h).toBeCloseTo(0.5, 10)
    expect(b.y).toBeCloseTo(0.15, 10) // (1-0.5)*0.3
  })
  it('จอแคบกว่ารูป (390/176) → ตัดซ้าย/ขวา กึ่งกลาง', () => {
    const r = 390 / 176
    const b = visibleBox(r)
    expect(b.w).toBeCloseTo(r / 3, 10)
    expect(b.x).toBeCloseTo((1 - r / 3) / 2, 10)
    expect(b.y).toBe(0)
    expect(b.h).toBe(1)
  })
  it('รับ imgRatio กำหนดเอง', () => {
    expect(visibleBox(1, 1)).toEqual({ x: 0, y: 0, w: 1, h: 1 })
  })
  it('ทุก view ในตาราง: กล่องอยู่ในรูปเสมอ (0 ≤ x,y และ x+w, y+h ≤ 1)', () => {
    for (const v of COVER_VIEWS) {
      const b = visibleBox(v.ratio)
      expect(b.x).toBeGreaterThanOrEqual(0)
      expect(b.y).toBeGreaterThanOrEqual(0)
      expect(b.x + b.w).toBeLessThanOrEqual(1 + 1e-12)
      expect(b.y + b.h).toBeLessThanOrEqual(1 + 1e-12)
    }
  })
})

describe('ค่าคงที่', () => {
  it('COVER_ANCHOR_Y = 0.3 (ตรงกับ object-[50%_30%] ที่หน้าโปรไฟล์ใช้)', () => expect(COVER_ANCHOR_Y).toBe(0.3))
  it('COVER_VIEWS: ratio = w/h และมี 3 จอ', () => {
    expect(COVER_VIEWS.map((v) => v.key)).toEqual(['mobile', 'tablet', 'desktop'])
    for (const v of COVER_VIEWS) expect(v.ratio).toBeCloseTo(v.w / v.h, 10)
  })
  it('IMAGE_RULES: ขนาดขั้นต่ำสอดคล้องกับอัตราส่วนที่ครอป', () => {
    for (const r of Object.values(IMAGE_RULES)) expect(r.minW / r.minH).toBeCloseTo(r.ratio, 10)
  })
})

// ---------- stub เบราว์เซอร์ ----------
type Dim = { w: number; h: number; fail?: boolean }
let dim: Dim = { w: 1000, h: 1000 }
class FakeImage {
  src = ''
  naturalWidth = 0
  naturalHeight = 0
  async decode() {
    if (dim.fail) throw new Error('decode failed')
    this.naturalWidth = dim.w
    this.naturalHeight = dim.h
  }
}
const setup = () => {
  const created: string[] = []
  const revoked: string[] = []
  vi.stubGlobal('Image', FakeImage)
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { const u = `blob:${created.length}`; created.push(u); return u })
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => { revoked.push(u) })
  return { created, revoked }
}
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); dim = { w: 1000, h: 1000 } })

const file = (bytes: number, type: string) => new File([new Uint8Array(bytes)], 'x', { type })
const errOf = (p: Promise<unknown>) => p.then(() => null, (e) => e)

describe('openImage', () => {
  it('ไฟล์ถูกต้อง → คืน img + url (ผู้เรียก revoke เอง)', async () => {
    const { created, revoked } = setup()
    dim = { w: 200, h: 200 }
    const r = await openImage(file(10, 'image/png'), 'avatar')
    expect(r.url).toBe(created[0])
    expect(r.img).toBeInstanceOf(FakeImage)
    expect(revoked).toHaveLength(0)
  })
  it('ชนิดไฟล์นอก jpeg/png/webp → ImageError("type") โดยไม่สร้าง URL', async () => {
    const { created } = setup()
    for (const t of ['image/gif', 'image/svg+xml', 'application/pdf', '']) {
      const e = await errOf(openImage(file(10, t), 'avatar'))
      expect(e).toBeInstanceOf(ImageError)
      expect(e.code).toBe('type')
    }
    expect(created).toHaveLength(0)
  })
  it('ตรวจ type ก่อน size', async () => {
    setup()
    const e = await errOf(openImage(file(6 * MB, 'image/gif'), 'avatar'))
    expect(e.code).toBe('type')
  })
  it('ขอบขนาด: = maxBytes ผ่าน, +1 → "size" (avatar 5MB / cover 10MB)', async () => {
    setup()
    dim = { w: 2000, h: 700 }
    expect((await openImage(file(5 * MB, 'image/jpeg'), 'avatar')).url).toBeDefined()
    expect((await errOf(openImage(file(5 * MB + 1, 'image/jpeg'), 'avatar'))).code).toBe('size')
    expect((await openImage(file(10 * MB, 'image/webp'), 'cover')).url).toBeDefined()
    expect((await errOf(openImage(file(10 * MB + 1, 'image/webp'), 'cover'))).code).toBe('size')
  })
  it('ขอบมิติ: 200×200 ผ่าน, 199×200 / 200×199 → "dimensions" และ revoke URL', async () => {
    const { created, revoked } = setup()
    dim = { w: 200, h: 200 }
    await openImage(file(10, 'image/png'), 'avatar')
    for (const d of [{ w: 199, h: 200 }, { w: 200, h: 199 }]) {
      dim = d
      const e = await errOf(openImage(file(10, 'image/png'), 'avatar'))
      expect(e.code).toBe('dimensions')
    }
    expect(revoked).toEqual([created[1], created[2]])
  })
  it('cover ขั้นต่ำ 1200×400', async () => {
    setup()
    dim = { w: 1200, h: 400 }
    expect((await openImage(file(10, 'image/jpeg'), 'cover')).url).toBeDefined()
    dim = { w: 1199, h: 400 }
    expect((await errOf(openImage(file(10, 'image/jpeg'), 'cover'))).code).toBe('dimensions')
  })
  it('decode ล้ม (ไฟล์เสีย) → "decode" และ revoke URL', async () => {
    const { created, revoked } = setup()
    dim = { w: 0, h: 0, fail: true }
    const e = await errOf(openImage(file(10, 'image/jpeg'), 'avatar'))
    expect(e).toBeInstanceOf(ImageError)
    expect(e.code).toBe('decode')
    expect(revoked).toEqual([created[0]])
  })
})

describe('cropToBlob', () => {
  const setupCanvas = (blob: Blob | null = new Blob(['x'])) => {
    const log: unknown[][] = []
    const ctx = {
      set fillStyle(v: string) { log.push(['fillStyle', v]) },
      fillRect: (...a: number[]) => log.push(['fillRect', ...a]),
      drawImage: (...a: unknown[]) => log.push(['drawImage', ...a]),
    }
    const canvas = {
      width: 0, height: 0,
      getContext: () => ctx,
      toBlob: (cb: (b: Blob | null) => void, type: string, q: number) => { log.push(['toBlob', type, q]); cb(blob) },
    }
    vi.stubGlobal('document', { createElement: () => canvas })
    return { canvas, log }
  }
  const img = {} as HTMLImageElement

  it('avatar: ออกกว้าง min(512, กว้างที่ครอป) สัดส่วน 1:1 พื้นขาวก่อนวาด JPEG 0.88', async () => {
    const { canvas, log } = setupCanvas()
    await cropToBlob(img, { x: 10, y: 20, width: 1000, height: 1000 }, 'avatar')
    expect([canvas.width, canvas.height]).toEqual([512, 512])
    expect(log).toEqual([
      ['fillStyle', '#fff'], ['fillRect', 0, 0, 512, 512],
      ['drawImage', img, 10, 20, 1000, 1000, 0, 0, 512, 512],
      ['toBlob', 'image/jpeg', 0.88],
    ])
  })
  it('ครอปเล็กกว่า outW → ไม่ขยาย (w = กว้างที่ครอป)', async () => {
    const { canvas } = setupCanvas()
    await cropToBlob(img, { x: 0, y: 0, width: 300, height: 300 }, 'avatar')
    expect([canvas.width, canvas.height]).toEqual([300, 300])
  })
  it('cover: กว้างสูงสุด 2000 สัดส่วน 3:1 (สูง = round(w/3))', async () => {
    const { canvas } = setupCanvas()
    await cropToBlob(img, { x: 0, y: 0, width: 3000, height: 1000 }, 'cover')
    expect([canvas.width, canvas.height]).toEqual([2000, 667])
  })
  it('outW/quality กำหนดเองได้', async () => {
    const { canvas, log } = setupCanvas()
    await cropToBlob(img, { x: 0, y: 0, width: 3000, height: 1000 }, 'cover', 1000, 0.5)
    expect([canvas.width, canvas.height]).toEqual([1000, 333])
    expect(log.at(-1)).toEqual(['toBlob', 'image/jpeg', 0.5])
  })
  it('toBlob คืน null → ImageError("decode")', async () => {
    setupCanvas(null)
    const e = await errOf(cropToBlob(img, { x: 0, y: 0, width: 600, height: 600 }, 'avatar'))
    expect(e).toBeInstanceOf(ImageError)
    expect(e.code).toBe('decode')
  })
  it('คืน Blob ที่ canvas ให้มา', async () => {
    const b = new Blob(['abc'])
    setupCanvas(b)
    expect(await cropToBlob(img, { x: 0, y: 0, width: 600, height: 600 }, 'avatar')).toBe(b)
  })
})
