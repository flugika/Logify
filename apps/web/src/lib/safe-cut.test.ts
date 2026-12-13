import { describe, it, expect } from 'vitest'
import { safeSlice, safeTail } from './safe-cut'

describe('safe-cut', () => {
    it('UT-CUT-01 head cut never leaves a lone high surrogate', () => {
        expect(safeSlice('ab😀', 3)).toBe('ab')
        expect(safeSlice('ab😀', 4)).toBe('ab😀')
        expect(safeSlice('abc', 0)).toBe('')
    })
    it('UT-CUT-02 tail cut never starts with a lone low surrogate', () => {
        expect(safeTail('😀ab', 3)).toBe('ab')
        expect(safeTail('😀ab', 4)).toBe('😀ab')
    })
})