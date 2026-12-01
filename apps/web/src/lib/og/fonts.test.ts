// apps/web/src/lib/og/fonts.test.ts   P3   OGC-FONT-01..  (font loading only; rendering is tested with next/og)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ readFile: vi.fn() }))
vi.mock('node:fs/promises', () => ({ readFile: h.readFile, default: { readFile: h.readFile } }))

const CSS = (url: string) => `@font-face { font-family: 'Noto Sans Thai'; src: url(${url}) format('truetype'); }`
const bytes = (n: number) => new Uint8Array([n]).buffer
let fetchMock: ReturnType<typeof vi.fn>

async function load() { vi.resetModules(); return (await import('./fonts')).loadFonts }

beforeEach(() => {
    h.readFile.mockReset(); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => { vi.unstubAllGlobals() })

describe('loadFonts', () => {
    it('OGC-FONT-01 reads the four static TTF files from src/assets/fonts in the documented order [Sans 400, Sans 700, Serif 700, Serif 400]', async () => {
        h.readFile.mockImplementation(async (p: string) => Buffer.from(p))
        const out = await (await load())()
        expect(out).toHaveLength(4)
        const files = h.readFile.mock.calls.map((c) => String(c[0]).replace(/\\/g, '/').split('/').pop())
        expect(files).toEqual(['NotoSansThai-Regular.ttf', 'NotoSansThai-Bold.ttf', 'NotoSerifThai-Bold.ttf', 'NotoSerifThai-Regular.ttf'])
        for (const c of h.readFile.mock.calls) expect(String(c[0]).replace(/\\/g, '/')).toContain('src/assets/fonts/')
        expect(fetchMock).not.toHaveBeenCalled()
    })
    it('OGC-FONT-02 fonts are cached in memory: a second call does not read the disk again', async () => {
        h.readFile.mockResolvedValue(Buffer.from('x'))
        const loadFonts = await load()
        await loadFonts(); await loadFonts()
        expect(h.readFile).toHaveBeenCalledTimes(4)
    })
    it('OGC-FONT-03 a missing file falls back to Google Fonts: CSS is fetched WITHOUT a User-Agent header (so the answer is TTF), then the font file', async () => {
        h.readFile.mockRejectedValue(new Error('ENOENT'))
        fetchMock.mockImplementation(async (u: string) => u.startsWith('https://fonts.googleapis.com/')
            ? { ok: true, text: async () => CSS('https://fonts.gstatic.com/a.ttf') }
            : { ok: true, arrayBuffer: async () => bytes(7) })
        const out = await (await load())()
        expect(out).toHaveLength(4)
        const css = fetchMock.mock.calls.map((c) => c[0] as string).filter((u) => u.includes('googleapis'))
        expect(css).toEqual([
            'https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@400', 'https://fonts.googleapis.com/css2?family=Noto+Sans+Thai:wght@700',
            'https://fonts.googleapis.com/css2?family=Noto+Serif+Thai:wght@700', 'https://fonts.googleapis.com/css2?family=Noto+Serif+Thai:wght@400'])
        expect(fetchMock.mock.calls.every((c) => c.length === 1)).toBe(true)      // no init / headers
        expect(new Uint8Array(out[0] as ArrayBuffer)[0]).toBe(7)
    })
    it('OGC-FONT-04 Google CSS without a truetype/opentype url -> rejects; the failure is not cached (next call retries and can succeed)', async () => {
        h.readFile.mockRejectedValue(new Error('ENOENT'))
        fetchMock.mockResolvedValue({ ok: true, text: async () => '/* woff2 only */ src: url(x) format("woff2")' })
        const loadFonts = await load()
        await expect(loadFonts()).rejects.toThrow(/font url not found/)
        h.readFile.mockResolvedValue(Buffer.from('ok'))
        await expect(loadFonts()).resolves.toHaveLength(4)
    })
    it('OGC-FONT-05 font download that is not ok -> rejects with "font download failed"', async () => {
        h.readFile.mockRejectedValue(new Error('ENOENT'))
        fetchMock.mockImplementation(async (u: string) => u.includes('googleapis')
            ? { ok: true, text: async () => CSS('https://fonts.gstatic.com/a.ttf') } : { ok: false, arrayBuffer: async () => bytes(0) })
        await expect((await load())()).rejects.toThrow(/font download failed/)
    })
})
