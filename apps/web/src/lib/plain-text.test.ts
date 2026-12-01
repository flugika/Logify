// Place at apps/web/src/lib/plain-text.test.ts
import { describe, it, expect } from 'vitest'
import { docToPlainText } from './plain-text'

type N = { type: string; text?: string; content?: N[]; marks?: unknown[] }
const t = (text: string, marks?: unknown[]): N => ({ type: 'text', text, ...(marks ? { marks } : {}) })
const p = (...c: N[]): N => ({ type: 'paragraph', content: c })
const doc = (...c: N[]): N => ({ type: 'doc', content: c })

describe('docToPlainText', () => {
    it.each([[null], [undefined]])('UT-PLAIN-01 %s -> empty string', (v) => { expect(docToPlainText(v)).toBe('') })
    it('UT-PLAIN-02 empty doc -> empty string', () => { expect(docToPlainText(doc())).toBe('') })
    it('UT-PLAIN-03 blocks are separated by newline', () => {
        expect(docToPlainText(doc(p(t('first')), p(t('second'))))).toBe('first\nsecond')
    })
    it('UT-PLAIN-04 marks do not drop or split text', () => {
        expect(docToPlainText(doc(p(t('a'), t('b', [{ type: 'bold' }]), t('c'))))).toBe('abc')
    })
    it('UT-PLAIN-05 hardBreak becomes a space', () => {
        expect(docToPlainText(doc(p(t('a'), { type: 'hardBreak' }, t('b'))))).toBe('a b')
    })
    it('UT-PLAIN-06 unknown / empty nodes do not throw and contribute nothing', () => {
        expect(docToPlainText(doc({ type: 'figure' }, p(t('x'))))).toBe('\nx')
        expect(docToPlainText({ type: 'mystery' })).toBe('')
    })
    it('UT-PLAIN-07 Thai, English, emoji and mixed text pass through unchanged', () => {
        // Thai and emoji are written as escapes so the source and the test output stay English-only
        const s = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35\u0e0a\u0e32\u0e27\u0e42\u0e25\u0e01 hello \u{1F600} \u0e1c\u0e2a\u0e21 mixed'
        expect(docToPlainText(doc(p(t(s))))).toBe(s)
    })
    it('UT-PLAIN-08 a 500KB document converts in under 200ms', () => {
        const big = doc(...Array.from({ length: 5000 }, () => p(t('\u0e01'.repeat(100)))))
        const t0 = performance.now()
        expect(docToPlainText(big).length).toBeGreaterThan(500_000 - 5000)
        expect(performance.now() - t0).toBeLessThan(200)
    })

    const li = (s: string): N => ({ type: 'listItem', content: [p(t(s))] })
    it.fails('UT-PLAIN-09 (F-27) list items must not be glued together ("onetwo")', () => {
        const out = docToPlainText(doc({ type: 'bulletList', content: [li('one'), li('two')] }))
        expect(out).toMatch(/one\s+two/)
    })
    it.fails('UT-PLAIN-10 (F-27) paragraphs nested in a blockquote must stay separated', () => {
        const out = docToPlainText(doc({ type: 'blockquote', content: [p(t('a')), p(t('b'))] }))
        expect(out).toMatch(/a\s+b/)
    })
})
