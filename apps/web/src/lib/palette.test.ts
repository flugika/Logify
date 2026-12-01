// apps/web/src/lib/palette.test.ts   P2   UT-PAL-01..
import { describe, expect, it } from 'vitest'
import { COLOR_TOKENS, NEXT_TOKEN, PALETTE, tokenVar } from './palette'

describe('palette', () => {
    it('UT-PAL-01 COLOR_TOKENS lists every palette key in declaration order (this order drives the wave / ambient colours)', () => {
        expect(COLOR_TOKENS).toEqual(['accent', 'plum', 'indigo', 'teal', 'olive', 'wine'])
        expect(COLOR_TOKENS).toEqual(Object.keys(PALETTE))
    })
    it('UT-PAL-02 every token has a hue in 0..359 and a dark-mode "r,g,b" triplet in 0..255', () => {
        for (const [name, v] of Object.entries(PALETTE)) {
            expect(Number.isInteger(v.hue) && v.hue >= 0 && v.hue < 360, name).toBe(true)
            const parts = v.dark.split(',').map(Number)
            expect(parts, name).toHaveLength(3)
            for (const n of parts) expect(Number.isInteger(n) && n >= 0 && n <= 255, name).toBe(true)
        }
    })
    it('UT-PAL-03 tokenVar builds the CSS custom property name used in globals.css', () => {
        expect(tokenVar('accent')).toBe('--c-accent'); expect(tokenVar('wine')).toBe('--c-wine')
    })
    it('UT-PAL-04 NEXT_TOKEN walks the palette in a full cycle (last wraps to first)', () => {
        expect(NEXT_TOKEN.accent).toBe('plum'); expect(NEXT_TOKEN.olive).toBe('wine'); expect(NEXT_TOKEN.wine).toBe('accent')
        let t = COLOR_TOKENS[0]; const seen = new Set<string>()
        for (let i = 0; i < COLOR_TOKENS.length; i++) { seen.add(t); t = NEXT_TOKEN[t] }
        expect(seen.size).toBe(COLOR_TOKENS.length); expect(t).toBe(COLOR_TOKENS[0])
    })
})
