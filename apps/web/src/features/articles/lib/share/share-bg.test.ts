import { describe, expect, it } from 'vitest'
import {
  BG_DEFAULT, BG_NEW, BG_STARTS, BG_TYPES, MAX_BG_ELEMENTS, bgExtent, bgNodes, cleanElement, parseBg, serializeBg, slotColor, type BgElement,
} from './share-bg'

const el = (o: Partial<BgElement> = {}): BgElement => ({ t: 'glow', x: 50, y: 50, s: 50, c: 0, o: 50, ...o })
const colors = { g1: '10,20,30', g2: '30,40,50', ink: '0,0,0' }

describe('cleanElement', () => {
  it('UT-BG-01: clamps every field to its range and rounds', () => {
    expect(cleanElement(el({ x: -5, y: 140, s: 1, o: 1000, c: 9 as never }))).toEqual({ t: 'glow', x: 0, y: 100, s: 5, c: 3, o: 100 })
    expect(cleanElement(el({ x: 10.6, s: 149.4 }))).toMatchObject({ x: 11, s: 149 })
  })
  it('UT-BG-02: valid element is unchanged', () => {
    const e = el()
    expect(cleanElement(e)).toEqual(e)
  })
  // F-NEW-18 (P3): NaN ผ่าน clamp ออกมาเป็น NaN แล้ว serialize เป็น "NaN" ที่ parse กลับไม่ได้ — ทางเข้า parseBg กัน NaN ด้วย regex แต่ editor ฝั่ง client เรียก cleanElement ตรง
  it.fails('UT-BG-03: NaN input is clamped to a finite number', () => {
    expect(Number.isFinite(cleanElement(el({ x: NaN })).x)).toBe(true)
  })
})

describe('serializeBg / parseBg', () => {
  it('UT-BG-10: roundtrip of every preset start', () => {
    for (const s of BG_STARTS) expect(parseBg(serializeBg(s.items)), s.id).toEqual(s.items.map(cleanElement))
  })
  it('UT-BG-11: format is code.x.y.s.c.o joined by _', () => {
    expect(serializeBg([el({ t: 'glow', x: 10, y: 6, s: 60, c: 0, o: 55 }), el({ t: 'rings', x: 94, y: 100, s: 50, c: 3, o: 9 })])).toBe('g.10.6.60.0.55_r.94.100.50.3.9')
  })
  it('UT-BG-12: serialize caps at MAX_BG_ELEMENTS', () => {
    expect(serializeBg(Array.from({ length: 10 }, () => el())).split('_')).toHaveLength(MAX_BG_ELEMENTS)
  })
  it('UT-BG-13: parse caps at MAX_BG_ELEMENTS', () => {
    expect(parseBg(Array.from({ length: 10 }, () => 'g.1.1.10.0.10').join('_'))).toHaveLength(MAX_BG_ELEMENTS)
  })
  it.each([[null], [undefined], [''], ['x'.repeat(201)]])('UT-BG-14: %j → []', (v) => {
    expect(parseBg(v as never)).toEqual([])
  })
  it('UT-BG-15: out-of-range numbers are clamped, not rejected', () => {
    expect(parseBg('g.999.999.999.0.999')[0]).toEqual({ t: 'glow', x: 100, y: 100, s: 150, c: 0, o: 100 })
  })
  it.each([['z.1.1.10.0.10'], ['g.1.1.10.4.10'], ['g.1.1.10.0'], ['g.a.1.10.0.10'], ['g.-1.1.10.0.10'], ['g.1.1.10.0.10.9'], ['G.1.1.10.0.10'], ['g.1.1.1000.0.10']])('SEC-BG-16: malformed part %s is dropped', (part) => {
    expect(parseBg(part)).toEqual([])
  })
  it('UT-BG-17: bad parts are skipped but good ones survive', () => {
    expect(parseBg('zzz_g.1.1.10.0.10_junk')).toHaveLength(1)
  })
  it('UT-BG-18: worst-case serialized length fits parse limit (200)', () => {
    const worst = serializeBg(Array.from({ length: MAX_BG_ELEMENTS }, () => el({ x: 100, y: 100, s: 150, o: 100, c: 3 })))
    expect(worst.length).toBeLessThanOrEqual(200)
    expect(parseBg(worst)).toHaveLength(MAX_BG_ELEMENTS)
  })
  it('UT-BG-19: every BgType has a distinct code that roundtrips', () => {
    for (const t of BG_TYPES) expect(parseBg(serializeBg([el({ t })]))[0].t).toBe(t)
  })
})

describe('presets', () => {
  it('UT-BG-20: BG_DEFAULT is the aurora start', () => {
    expect(BG_DEFAULT).toBe(BG_STARTS[0].items)
    expect(BG_STARTS[0].id).toBe('aurora')
  })
  it('UT-BG-21: all presets have ≤ MAX elements', () => {
    for (const s of BG_STARTS) expect(s.items.length, s.id).toBeLessThanOrEqual(MAX_BG_ELEMENTS)
  })
  // F-NEW-19 (P3): preset 'spotlight' มี glow y:104 แต่ cleanElement บีบเป็น 100 → ตำแหน่งที่ออกแบบไว้ไม่เคยถูกใช้จริง (แก้ค่าใน BG_STARTS เป็น 100 หรือขยายช่วง y)
  it.fails('UT-BG-21b: every preset value is already within clamp range', () => {
    for (const s of BG_STARTS) expect(s.items.map(cleanElement), s.id).toEqual(s.items)
  })
  it('UT-BG-22: BG_NEW has a clean entry for each type with matching t', () => {
    for (const t of BG_TYPES) {
      expect(BG_NEW[t].t).toBe(t)
      expect(cleanElement(BG_NEW[t])).toEqual(BG_NEW[t])
    }
  })
  it('UT-BG-23: preset ids are unique', () => {
    const ids = BG_STARTS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('slotColor', () => {
  it('UT-BG-30: slots 0..3 map to g1, g2, mix, ink', () => {
    expect(slotColor(0, colors)).toBe('10,20,30')
    expect(slotColor(1, colors)).toBe('30,40,50')
    expect(slotColor(2, colors)).toBe('20,30,40')
    expect(slotColor(3, colors)).toBe('0,0,0')
  })
  it('UT-BG-31: mix rounds to integers', () => {
    expect(slotColor(2, { ...colors, g1: '0,0,1', g2: '0,0,2' })).toBe('0,0,2')
  })
})

describe('bgNodes', () => {
  const W = 1080, H = 1350
  const nodes = (e: BgElement) => bgNodes([e], W, H, colors)

  it('UT-BG-40: glow = 1 full-card node with radial gradient and min radius 8', () => {
    const [n] = nodes(el({ t: 'glow', s: 5 }))
    expect(n.style).toMatchObject({ left: 0, top: 0, width: W, height: H })
    expect(String(n.style.backgroundImage)).toMatch(/^radial-gradient\(circle \d+px at 50% 50%, rgba\(10,20,30,0\.5\) 0%, rgba\(10,20,30,0\) 100%\)$/)
  })
  it('UT-BG-41: glow radius does not depend on position', () => {
    const r = (x: number) => /circle (\d+)px/.exec(String(nodes(el({ t: 'glow', x }))[0].style.backgroundImage))![1]
    expect(r(0)).toBe(r(100))
  })
  it('UT-BG-42: orb is a centred circle sized from the short side', () => {
    const [n] = nodes(el({ t: 'orb', s: 50, x: 50, y: 50 }))
    expect(n.style).toMatchObject({ width: 540, height: 540, borderRadius: 9999, left: 270, top: 405 })
  })
  it('UT-BG-43: rings = 5 concentric circles with fading border', () => {
    const ns = nodes(el({ t: 'rings' }))
    expect(ns).toHaveLength(5)
    expect(new Set(ns.map((n) => n.key)).size).toBe(5)
    const alphas = ns.map((n) => +/rgba\([^)]*,([0-9.]+)\)/.exec(String(n.style.border))![1])
    expect(alphas[4]).toBeLessThan(alphas[0])
  })
  it('UT-BG-44: dots = 7×7 grid with unique keys', () => {
    const ns = nodes(el({ t: 'dots' }))
    expect(ns).toHaveLength(49)
    expect(new Set(ns.map((n) => n.key)).size).toBe(49)
  })
  it.each(['stripes', 'grid', 'frame'] as const)('UT-BG-45: %s is a single node', (t) => {
    expect(nodes(el({ t }))).toHaveLength(1)
  })
  it('UT-BG-46: frame size follows card aspect, not the short side', () => {
    const [n] = nodes(el({ t: 'frame', s: 50 }))
    expect(n.style).toMatchObject({ width: 540, height: 675 })
  })
  it('UT-BG-47: keys are unique across a full composition and order is preserved', () => {
    const ns = bgNodes(BG_STARTS[0].items, W, H, colors)
    expect(new Set(ns.map((n) => n.key)).size).toBe(ns.length)
    expect(ns[0].key.startsWith('e0')).toBe(true)
  })
  it('UT-BG-48: more than MAX elements are ignored', () => {
    expect(bgNodes(Array.from({ length: 10 }, () => el({ t: 'orb' })), W, H, colors)).toHaveLength(MAX_BG_ELEMENTS)
  })
  it('UT-BG-49: out-of-range input is cleaned before drawing', () => {
    const [n] = nodes(el({ t: 'orb', s: 9999 as number }))
    expect(n.style.width).toBe(Math.round(1.5 * 1080))
  })
  it('UT-BG-50: empty list → []', () => {
    expect(bgNodes([], W, H, colors)).toEqual([])
  })
  it('UT-BG-51: same input → same output (SSR/client parity)', () => {
    expect(bgNodes(BG_STARTS[1].items, W, H, colors)).toEqual(bgNodes(BG_STARTS[1].items, W, H, colors))
  })
})

describe('bgExtent', () => {
  it('UT-BG-60: orb/default use short side; round only for circles', () => {
    expect(bgExtent(el({ t: 'orb', s: 50 }), 1000, 500)).toEqual({ w: 250, h: 250, round: true })
    expect(bgExtent(el({ t: 'stripes', s: 50 }), 1000, 500)).toEqual({ w: 250, h: 250, round: false })
  })
  it('UT-BG-61: frame follows both axes', () => {
    expect(bgExtent(el({ t: 'frame', s: 50 }), 1000, 500)).toEqual({ w: 500, h: 250, round: false })
  })
  it('UT-BG-62: rings use the outermost ring diameter', () => {
    expect(bgExtent(el({ t: 'rings', s: 50 }), 1000, 500).w).toBeCloseTo(500 * 1.36)
  })
  it('UT-BG-63: glow uses half the diagonal scaled by s', () => {
    expect(bgExtent(el({ t: 'glow', s: 100 }), 300, 400).w).toBeCloseTo(250)
  })
})
