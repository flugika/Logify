// Place at apps/web/src/features/articles/lib/share/share-fit.test.ts
import { describe, it, expect } from 'vitest'
import {
    SIZE, SIZE_STEPS, GAP_EM, geometry, isPaperLike, layoutUnits, planFit, fillOf, totalHeight, showQuoteMark,
    type SizeKind, type LayoutKind
} from './share-fit'

// Minimal ShareUnit: one paragraph with n characters on a single logical line.
const para = (n: number) => ({ kind: 'paragraph', n, ln: [n] }) as never
const units = (...ns: number[]) => ns.map(para)
const KINDS = Object.keys(SIZE) as SizeKind[]
const LAYOUTS: LayoutKind[] = ['quote', 'record', 'paper', 'chat', 'polaroid']
const PAIRS = KINDS.flatMap((k) => LAYOUTS.map((l) => [k, l] as const))

describe('SIZE / geometry', () => {
    it('UT-FIT-01 canvas sizes', () => {
        expect(SIZE.story).toEqual([1080, 1920])
        expect(SIZE.square).toEqual([1080, 1080])
        expect(SIZE.og).toEqual([1200, 630])
    })
    it.each(PAIRS)('UT-FIT-02 %s/%s: text box is positive and inside the canvas', (kind, layout) => {
        const g = geometry(kind, layout)
        expect(g.textW).toBeGreaterThan(0)
        expect(g.textH).toBeGreaterThan(0)
        expect(g.area.x).toBeGreaterThanOrEqual(0)
        expect(g.area.y).toBeGreaterThanOrEqual(0)
        expect(g.area.x + g.area.w).toBeLessThanOrEqual(g.W)
        expect(g.area.y + g.area.h).toBeLessThanOrEqual(g.H)
    })
    it.each(KINDS)('UT-FIT-03 %s: polaroid card sits inside the area and the caption inside the card', (kind) => {
        const g = geometry(kind, 'polaroid')
        expect(g.card.x).toBeGreaterThanOrEqual(g.area.x)
        expect(g.card.x + g.card.w).toBeLessThanOrEqual(g.area.x + g.area.w)
        expect(g.cap.y + g.cap.h).toBeLessThanOrEqual(g.card.y + g.card.h)
    })
    it('UT-FIT-04 isPaperLike', () => {
        expect(LAYOUTS.filter(isPaperLike)).toEqual(['paper', 'polaroid'])
    })
})

describe('layoutUnits / showQuoteMark', () => {
    it('UT-FIT-05 chat turns every block into alternating in/out bubbles', () => {
        const out = layoutUnits(units(10, 10, 10), 'chat') as unknown as { kind: string; side: string }[]
        expect(out.map((u) => u.kind)).toEqual(['chat', 'chat', 'chat'])
        expect(out.map((u) => u.side)).toEqual(['in', 'out', 'in'])
    })
    it('UT-FIT-06 other layouts return an equal copy, not the same array', () => {
        const u = units(10, 20)
        const out = layoutUnits(u, 'quote')
        expect(out).toEqual(u)
        expect(out).not.toBe(u)
    })
    it('UT-FIT-07 quote mark only for quote layout + full tier + leading paragraph', () => {
        const u = units(50)
        expect(showQuoteMark(u, 'full', 'quote')).toBe(true)
        expect(showQuoteMark(u, 'compact', 'quote')).toBe(false)
        expect(showQuoteMark(u, 'full', 'paper')).toBe(false)
        expect(showQuoteMark([{ kind: 'heading', n: 5, ln: [5], level: 2 }] as never, 'full', 'quote')).toBe(false)
    })
})

describe('planFit', () => {
    it('UT-FIT-08 no units -> null', () => { expect(planFit([], 'square', 'quote')).toBeNull() })
    it('UT-FIT-09 short text fits with the full tier and a positive font size', () => {
        const r = planFit(units(60), 'square', 'quote')
        expect(r).not.toBeNull()
        expect(r!.tier).toBe('full')
        expect(r!.fs).toBeGreaterThan(0)
        expect(r!.step).toBe(0)
    })
    it('UT-FIT-10 more text never gets a larger font', () => {
        const fs = (n: number) => planFit(units(n), 'square', 'quote')?.fs ?? 0
        expect(fs(60)).toBeGreaterThanOrEqual(fs(300))
        expect(fs(300)).toBeGreaterThanOrEqual(fs(900))
    })
    it('UT-FIT-11 text that cannot fit even at the smallest size -> null', () => {
        expect(planFit(units(50000), 'square', 'quote')).toBeNull()
    })
    // F-29: planFit rounds the binary-search result with Math.round, which can round UP across a line-wrap
    // boundary and overflow by a whole line (e.g. square/paper, 200 chars: 630px used vs 581px available).
    // Fix in share-fit.ts: Math.floor(a). Remove the entry below once fixed (it.fails will then turn red).
    const KNOWN_F29 = new Set(['square/paper'])
    for (const [kind, layout] of PAIRS) {
        const run = KNOWN_F29.has(`${kind}/${layout}`) ? it.fails : it
        run(`UT-FIT-12 ${kind}/${layout}: when a plan exists it stays within the text box`, () => {
            const u = units(200)
            const r = planFit(u, kind, layout)
            if (!r) return
            const g = geometry(kind, layout)
            expect(totalHeight(u, r.fs, r.tier, kind, layout)).toBeLessThanOrEqual(g.textH)
        })
    }
    it('UT-FIT-13 user step is clamped to [-2, maxStep] and maxStep <= 2', () => {
        const hi = planFit(units(60), 'square', 'quote', 99)!
        const lo = planFit(units(60), 'square', 'quote', -99)!
        expect(hi.maxStep).toBeLessThanOrEqual(2)
        expect(hi.step).toBe(hi.maxStep)
        expect(lo.step).toBe(-2)
        expect(lo.fs).toBeLessThan(hi.fs)
    })
    it('UT-FIT-14 a step that would overflow the card is reduced automatically', () => {
        // pick a length that is tight but still fits (700 chars does not fit a square quote card at all)
        const n = [300, 350, 400, 450, 500].find((x) => planFit(units(x), 'square', 'quote') !== null)
        expect(n, 'no sample length fits a square quote card').toBeDefined()
        const r = planFit(units(n!), 'square', 'quote', 2)
        expect(r).not.toBeNull()
        expect(r!.step).toBeLessThanOrEqual(r!.maxStep)
    })
    it('UT-FIT-15 deterministic', () => {
        expect(planFit(units(120), 'story', 'paper', 1)).toEqual(planFit(units(120), 'story', 'paper', 1))
    })
    it('UT-FIT-16 SIZE_STEPS is increasing and has 1 at the middle', () => {
        expect([...SIZE_STEPS].sort((a, b) => a - b)).toEqual([...SIZE_STEPS])
        expect(SIZE_STEPS[2]).toBe(1)
    })
})

describe('fillOf / totalHeight', () => {
    it('UT-FIT-17 empty -> 0; more text -> larger fill; huge text > 1', () => {
        expect(fillOf([], 'square', 'quote')).toBe(0)
        expect(fillOf(units(100), 'square', 'quote')).toBeLessThan(fillOf(units(1000), 'square', 'quote'))
        expect(fillOf(units(50000), 'square', 'quote')).toBeGreaterThan(1)
        expect(fillOf(units(50), 'square', 'quote')).toBeLessThanOrEqual(1)
    })
    it('UT-FIT-18 each "…" gap adds exactly GAP_EM font sizes of height', () => {
        const u = units(100)
        const fs = 40
        expect(totalHeight(u, fs, 'full', 'square', 'paper', 2) - totalHeight(u, fs, 'full', 'square', 'paper', 0)).toBeCloseTo(2 * fs * GAP_EM, 6)
    })
    it('UT-FIT-19 total height grows with the number of blocks', () => {
        expect(totalHeight(units(50, 50), 40, 'full', 'square', 'paper')).toBeGreaterThan(totalHeight(units(50), 40, 'full', 'square', 'paper'))
    })
    it.todo('UT-FIT-20 Thai text: calibrate the per-character width estimate (CHAR = 0.54) against a rendered card; E2E visual check')
})