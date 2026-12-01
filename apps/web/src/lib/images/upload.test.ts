// วางที่ apps/web/src/lib/images/upload.test.ts  (ยังไม่ได้รันใน repo จริง)
// รันใน environment node: stub createImageBitmap / document.createElement เอง ไม่พึ่ง jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'

const m = vi.hoisted(() => ({ getUser: vi.fn(), upload: vi.fn(), getPublicUrl: vi.fn(), from: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({
    createClient: () => ({ auth: { getUser: m.getUser }, storage: { from: m.from } }),
}))

import { createImageUploader, ImageUploadError } from './upload'

const F = (type: string, size = 100, name = 'a.png') => ({ type, size, name }) as unknown as File
const blobOf = (bytes: number[]) => ({ size: bytes.length, type: 'image/webp', arrayBuffer: async () => new Uint8Array(bytes).buffer })
const hash = (bytes: number[]) => createHash('sha256').update(Buffer.from(bytes)).digest('hex').slice(0, 32)

let bmp: { width: number; height: number; close: ReturnType<typeof vi.fn> }
let ctx: { drawImage: ReturnType<typeof vi.fn> }
let canvas: { width: number; height: number; getContext: ReturnType<typeof vi.fn>; toBlob: ReturnType<typeof vi.fn> }

beforeEach(() => {
    m.getUser.mockReset().mockResolvedValue({ data: { user: { id: 'u-1' } } })
    m.upload.mockReset().mockResolvedValue({ error: null })
    m.getPublicUrl.mockReset().mockReturnValue({ data: { publicUrl: 'https://cdn.test/x.webp' } })
    m.from.mockReset().mockReturnValue({ upload: m.upload, getPublicUrl: m.getPublicUrl })
    bmp = { width: 4000, height: 2000, close: vi.fn() }
    ctx = { drawImage: vi.fn() }
    canvas = {
        width: 0, height: 0, getContext: vi.fn(() => ctx),
        toBlob: vi.fn((cb: (b: unknown) => void) => cb(blobOf([1, 2, 3]))),
    }
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bmp))
    vi.stubGlobal('document', { createElement: vi.fn(() => canvas) })
})
afterEach(() => vi.unstubAllGlobals())

const up = (o: Partial<Parameters<typeof createImageUploader>[0]> = {}) => createImageUploader({ bucket: 'image', ...o })
const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: ImageUploadError) => e.code)

describe('createImageUploader: ตรวจไฟล์ก่อนแตะเครือข่าย', () => {
    it.each(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])('UT-UPL-01 accepts %s', async (t) => {
        expect(await code(up()(F(t)))).toBe('ok')
    })
    it.each(['image/gif', 'image/svg+xml', 'text/html', 'application/pdf', '', 'image/jpegx', 'image/pngg', 'IMAGE/PNG', 'ximage/png'])(
        'UT-UPL-02 rejects type %j (skips Supabase/decode)', async (t) => {
            expect(await code(up()(F(t)))).toBe('type')
            expect(m.getUser).not.toHaveBeenCalled()
            expect(createImageBitmap).not.toHaveBeenCalled()
        })
    it('UT-UPL-03 size: at limit passes, 1 byte over -> size; default 15MB', async () => {
        expect(await code(up({ maxInputBytes: 1000 })(F('image/png', 1000)))).toBe('ok')
        expect(await code(up({ maxInputBytes: 1000 })(F('image/png', 1001)))).toBe('size')
        expect(await code(up()(F('image/png', 15 * 1024 * 1024)))).toBe('ok')
        expect(await code(up()(F('image/png', 15 * 1024 * 1024 + 1)))).toBe('size')
        expect(m.getUser).toHaveBeenCalledTimes(2) // เฉพาะสองครั้งที่ผ่านขนาด
    })
    it('UT-UPL-04 checks type before size', async () => {
        expect(await code(up({ maxInputBytes: 1 })(F('image/gif', 999)))).toBe('type')
    })
    it('UT-UPL-05 unauthenticated -> auth without decoding/uploading', async () => {
        m.getUser.mockResolvedValue({ data: { user: null } })
        expect(await code(up()(F('image/png')))).toBe('auth')
        expect(createImageBitmap).not.toHaveBeenCalled()
        expect(m.upload).not.toHaveBeenCalled()
    })
})

describe('createImageUploader: แปลงภาพ', () => {
    it.each([
        [4000, 2000, 1600, 1600, 800], [2000, 4000, 1600, 800, 1600], [100, 50, 1600, 100, 50], [1000, 250, 500, 500, 125],
    ])('UT-UPL-06 %sx%s maxEdge=%s -> %sx%s (does not upscale small images)', async (w, h, edge, cw, ch) => {
        bmp.width = w; bmp.height = h
        await up({ maxEdge: edge })(F('image/png'))
        expect([canvas.width, canvas.height]).toEqual([cw, ch])
        expect(ctx.drawImage).toHaveBeenCalledWith(bmp, 0, 0, cw, ch)
    })
    it('UT-UPL-07 encodes to webp with quality (default 0.85/custom) and closes bitmap', async () => {
        await up()(F('image/png'))
        expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.85)
        expect(bmp.close).toHaveBeenCalledTimes(1)
        await up({ quality: 0.5 })(F('image/png'))
        expect(canvas.toBlob).toHaveBeenLastCalledWith(expect.any(Function), 'image/webp', 0.5)
    })
    it('UT-UPL-08 failed decode (spoofed extension/corrupt file) -> decode without uploading', async () => {
        vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('bad image') }))
        expect(await code(up()(F('image/png', 10, 'fake.png')))).toBe('decode')
        expect(m.upload).not.toHaveBeenCalled()
    })
    it('UT-UPL-09 toBlob returns null -> decode', async () => {
        canvas.toBlob.mockImplementation((cb: (b: unknown) => void) => cb(null))
        expect(await code(up()(F('image/png')))).toBe('decode')
        expect(m.upload).not.toHaveBeenCalled()
    })
    it.fails('UT-UPL-10 (F-28) getContext returning null should yield ImageUploadError("decode") instead of TypeError', async () => {
        canvas.getContext.mockReturnValue(null)
        expect(await code(up()(F('image/png')))).toBe('decode')
    })
})

describe('createImageUploader: path และอัปโหลด', () => {
    it('UT-UPL-11 path = {uid}/{32-char sha256}.webp without using user filename', async () => {
        const url = await up()(F('image/png', 10, '../../evil/ไทย😀.png'))
        const [path] = m.upload.mock.calls[0]
        expect(path).toBe(`u-1/${hash([1, 2, 3])}.webp`)
        expect(path).not.toMatch(/\.\.|evil|ไทย/)
        expect(m.from).toHaveBeenCalledWith('image')
        expect(url).toBe('https://cdn.test/x.webp')
        expect(m.getPublicUrl).toHaveBeenCalledWith(path)
    })
    it('UT-UPL-12 subfolder', async () => {
        await up({ folder: 'inline', bucket: 'article-covers' })(F('image/png'))
        expect(m.upload.mock.calls[0][0]).toBe(`u-1/inline/${hash([1, 2, 3])}.webp`)
        expect(m.from).toHaveBeenCalledWith('article-covers')
    })
    it('UT-UPL-13 storage options: webp, 1-year cache, no overwrite', async () => {
        await up()(F('image/png'))
        expect(m.upload.mock.calls[0][2]).toEqual({ contentType: 'image/webp', cacheControl: '31536000', upsert: false })
    })
    it('UT-UPL-14 same content -> same path, different content -> different path', async () => {
        await up()(F('image/png'))
        await up()(F('image/png'))
        canvas.toBlob.mockImplementationOnce((cb: (b: unknown) => void) => cb(blobOf([9, 9, 9])))
        await up()(F('image/png'))
        const [a, b, c] = m.upload.mock.calls.map((x) => x[0])
        expect(a).toBe(b)
        expect(c).not.toBe(a)
    })
    it.each(['The resource already exists', 'Duplicate', 'duplicate key value'])('UT-UPL-15 error "%s" = reuses existing file, not a failure', async (msg) => {
        m.upload.mockResolvedValue({ error: { message: msg } })
        expect(await up()(F('image/png'))).toBe('https://cdn.test/x.webp')
    })
    it('UT-UPL-16 other error -> upload with original message', async () => {
        m.upload.mockResolvedValue({ error: { message: 'new row violates row-level security policy' } })
        const err = await up()(F('image/png')).catch((e) => e)
        expect(err).toBeInstanceOf(ImageUploadError)
        expect(err).toMatchObject({ code: 'upload', message: 'new row violates row-level security policy' })
    })
    it('UT-UPL-17 ImageUploadError: message falls back to code when no detail is provided', () => {
        const e = new ImageUploadError('size')
        expect(e).toBeInstanceOf(Error)
        expect(e.message).toBe('size')
    })
    it.todo('UT-UPL-18 EXIF/GPS stripped (re-encoded via canvas) -> verify with Playwright + real image file; bucket policies tested in DB test')
})