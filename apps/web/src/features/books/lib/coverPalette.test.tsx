// apps/web/src/features/books/lib/coverPalette.test.tsx   P2   UT-CPAL-01..   (dom project; canvas + Image are the boundary)
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useCoverPalette } from './coverPalette'

type Px = [number, number, number, number]
const W = 32, H = 48
const fill = (px: (i: number) => Px) => { const d = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) d.set(px(i), i * 4); return d }
const solid = (r: number, g: number, b: number, a = 255) => fill(() => [r, g, b, a])
const half = (p1: Px, p2: Px) => fill((i) => (i < (W * H) / 2 ? p1 : p2))

let imgs: FakeImage[] = []
class FakeImage {
    onload: (() => void) | null = null; onerror: (() => void) | null = null
    crossOrigin = ''; decoding = ''; private _src = ''
    set src(v: string) { this._src = v; imgs.push(this) }
    get src() { return this._src }
}
let pixels: Uint8ClampedArray | Error | null
const ctxMock = { drawImage: vi.fn(), getImageData: vi.fn() }
let n = 0
const uniq = () => `https://cdn.test/cover-${++n}.jpg`
const last = () => imgs[imgs.length - 1]
const load = () => act(() => { last().onload!() })

beforeEach(() => {
    imgs = []; pixels = solid(255, 0, 0)
    vi.stubGlobal('Image', FakeImage)
    ctxMock.drawImage.mockReset(); ctxMock.getImageData.mockReset()
    ctxMock.getImageData.mockImplementation(() => { if (pixels instanceof Error) throw pixels; return { data: pixels } })
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ctxMock) as never
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('useCoverPalette', () => {
    it('UT-CPAL-01 null src -> null palette and no image is loaded', () => {
        const { result } = renderHook(() => useCoverPalette(null)); expect(result.current).toBeNull(); expect(imgs).toHaveLength(0)
    })
    it('UT-CPAL-02 loads the image anonymously (CORS) and async-decoded; the canvas is sampled at 32x48', () => {
        const src = uniq(); renderHook(() => useCoverPalette(src))
        expect(last().src).toBe(src); expect(last().crossOrigin).toBe('anonymous'); expect(last().decoding).toBe('async')
        load(); expect(ctxMock.drawImage).toHaveBeenCalledWith(last(), 0, 0, 32, 48)
        expect(ctxMock.getImageData).toHaveBeenCalledWith(0, 0, 32, 48)
    })
    it('UT-CPAL-03 a single dominant colour: a = that colour clamped to the glow range (red -> "236 19 19"), b = the neighbouring hue (+38 degrees)', () => {
        pixels = solid(255, 0, 0)
        const { result } = renderHook(() => useCoverPalette(uniq())); load()
        expect(result.current!.a).toBe('236 19 19'); expect(result.current!.b).toMatch(/^\d+ \d+ \d+$/); expect(result.current!.b).not.toBe(result.current!.a)
    })
    it('UT-CPAL-04 two distinct colours: a = the dominant, b = the second (red + blue -> "236 19 19" and "19 19 236")', () => {
        pixels = half([255, 0, 0, 255], [0, 0, 255, 255])
        const { result } = renderHook(() => useCoverPalette(uniq())); load()
        expect(result.current).toEqual({ a: '236 19 19', b: '19 19 236' })
    })
    it('UT-CPAL-05 the second colour must be at least two hue bins away and strong enough; otherwise the neighbouring hue is used', () => {
        // red (hue 0) and orange-red (hue ~15 = bin 0 as well) are the same bin -> still only one colour
        pixels = half([255, 0, 0, 255], [255, 64, 0, 255])
        const { result } = renderHook(() => useCoverPalette(uniq())); load()
        expect(result.current!.a).toMatch(/^2\d\d \d+ \d+$/)
        // a tiny blue speck (< 18% of the dominant weight) is ignored
        pixels = fill((i) => (i < 20 ? [0, 0, 255, 255] : [255, 0, 0, 255]))
        const r2 = renderHook(() => useCoverPalette(uniq())); load()
        expect(r2.result.current!.a).toBe('236 19 19'); expect(r2.result.current!.b).not.toBe('19 19 236')
    })
    it.each([
        ['grey (low saturation)', solid(128, 128, 128)], ['white', solid(255, 255, 255)], ['black', solid(0, 0, 0)],
        ['almost transparent', solid(255, 0, 0, 100)],
    ])('UT-CPAL-06 %s cover -> null (the app keeps the brand palette)', (_n, px) => {
        pixels = px
        const { result } = renderHook(() => useCoverPalette(uniq())); load(); expect(result.current).toBeNull()
    })
    it('UT-CPAL-07 too few coloured pixels (total weight < 12) -> null', () => {
        pixels = fill((i) => (i < 10 ? [255, 0, 0, 255] : [128, 128, 128, 255]))
        const { result } = renderHook(() => useCoverPalette(uniq())); load(); expect(result.current).toBeNull()
    })
    it('UT-CPAL-08 a tainted canvas (getImageData throws) or no 2d context -> null, no crash', () => {
        pixels = new Error('SecurityError')
        const a = renderHook(() => useCoverPalette(uniq())); load(); expect(a.result.current).toBeNull()
        HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
        const b = renderHook(() => useCoverPalette(uniq())); load(); expect(b.result.current).toBeNull()
    })
    it('UT-CPAL-09 results are cached per URL: the same cover (even in another component) is not analysed or loaded twice', () => {
        const src = uniq(); const a = renderHook(() => useCoverPalette(src)); load()
        const first = a.result.current; expect(first).not.toBeNull()
        const b = renderHook(() => useCoverPalette(src))
        expect(b.result.current).toBe(first); expect(imgs).toHaveLength(1)
    })
    it('UT-CPAL-10 a failed analysis is cached as well (no retry loop for a grey cover)', () => {
        pixels = solid(128, 128, 128); const src = uniq()
        renderHook(() => useCoverPalette(src)); load(); cleanup()
        const again = renderHook(() => useCoverPalette(src)); expect(imgs).toHaveLength(1); expect(again.result.current).toBeNull()
    })
    it('UT-CPAL-11 image load error: palette stays null and the failure is remembered', () => {
        const src = uniq(); const { result } = renderHook(() => useCoverPalette(src))
        act(() => { last().onerror!() }); expect(result.current).toBeNull(); cleanup()
        renderHook(() => useCoverPalette(src)); expect(imgs).toHaveLength(1)
    })
    it('UT-CPAL-12 changing to a cover that cannot be analysed keeps the previous palette (no flicker); src null clears it', () => {
        pixels = solid(255, 0, 0)
        const { result, rerender } = renderHook(({ s }) => useCoverPalette(s), { initialProps: { s: uniq() as string | null } }); load()
        const before = result.current; expect(before).not.toBeNull()
        pixels = solid(128, 128, 128); rerender({ s: uniq() }); load(); expect(result.current).toBe(before)
        rerender({ s: null }); expect(result.current).toBeNull()
    })
    it('UT-CPAL-13 unmounting before the image loads: handlers are detached and nothing is set afterwards', () => {
        const { unmount } = renderHook(() => useCoverPalette(uniq())); const img = last(); unmount()
        expect(img.onload).toBeNull(); expect(img.onerror).toBeNull()
    })
    it('UT-CPAL-14 a late load after the src changed does not overwrite the new palette', () => {
        pixels = solid(255, 0, 0)
        const { result, rerender } = renderHook(({ s }) => useCoverPalette(s), { initialProps: { s: uniq() } })
        const oldImg = last(); const onloadOld = oldImg.onload
        rerender({ s: uniq() }); pixels = solid(0, 0, 255); load()
        const blue = result.current; expect(blue!.a).toBe('19 19 236')
        pixels = solid(255, 0, 0); onloadOld?.(); expect(result.current).toBe(blue)
    })
})
