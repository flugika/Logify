import { describe, expect, it } from 'vitest'
import {
  extractUnits, hashText, previewUnits, rangeHash, selectionHash, sliceRuns, splitSentences, subUnit, type ShareUnit,
} from './share-units'

const p = (text: string, attrs?: Record<string, unknown>, marks?: object[]) => ({
  type: 'paragraph', attrs, content: [{ type: 'text', text, ...(marks ? { marks } : {}) }],
})
const doc = (...content: object[]) => ({ type: 'doc', content })

describe('hashText', () => {
  it('UT-SU-01: deterministic and differs for different text', () => {
    expect(hashText('สวัสดี')).toBe(hashText('สวัสดี'))
    expect(hashText('a')).not.toBe(hashText('b'))
  })
  it('UT-SU-02: empty string → FNV offset basis in base36', () => {
    expect(hashText('')).toBe((0x811c9dc5).toString(36))
  })
  it('UT-SU-03: output is a short base36 string', () => {
    expect(hashText('x'.repeat(5000))).toMatch(/^[0-9a-z]{1,7}$/)
  })
})

describe('extractUnits — structure', () => {
  it.each([[null], [undefined], ['str'], [{}], [{ content: 'x' }], [{ type: 'doc' }]])('UT-SU-10: non-doc input %j → []', (v) => {
    expect(extractUnits(v)).toEqual([])
  })

  it('UT-SU-11: one block = one unit; i is index in the unit list, not the doc', () => {
    const u = extractUnits(doc({ type: 'sceneBreak' }, ), )
    expect(u).toEqual([])
    const units = extractUnits(doc({ type: 'sceneBreak' }, p('A'), { type: 'figure' }, p('B')))
    expect(units.map((x) => [x.i, x.text])).toEqual([[0, 'A'], [1, 'B']])
  })

  it('UT-SU-12: skips unknown types, nodes without type, empty and whitespace-only blocks', () => {
    const units = extractUnits(doc({ type: 'figure' }, {}, { type: 'paragraph', content: [] }, p('   \n  '), p('keep')))
    expect(units.map((x) => x.text)).toEqual(['keep'])
  })

  it.each(['paragraph', 'heading', 'dialogue', 'pullQuote', 'letter', 'verse', 'chat'])('UT-SU-13: kind %s is extracted', (kind) => {
    const [u] = extractUnits(doc({ type: kind, content: [{ type: 'text', text: 'x' }] }))
    expect(u.kind).toBe(kind)
  })

  it('UT-SU-14: collects text across nested nodes', () => {
    const [u] = extractUnits(doc({ type: 'letter', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }, { type: 'text', text: 'b' }] }] }))
    expect(u.text).toBe('ab')
  })

  it('UT-SU-15: hardBreak becomes \\n and ln has one entry per line', () => {
    const [u] = extractUnits(doc({ type: 'verse', content: [{ type: 'text', text: 'ab' }, { type: 'hardBreak' }, { type: 'text', text: 'cde' }] }))
    expect(u.text).toBe('ab\ncde')
    expect(u.ln).toEqual([2, 3])
  })

  it('UT-SU-16: trims leading/trailing whitespace across run boundaries', () => {
    const [u] = extractUnits(doc({ type: 'paragraph', content: [{ type: 'text', text: '  ' }, { type: 'text', text: ' hi ' }, { type: 'text', text: '  ' }] }))
    expect(u.text).toBe('hi')
    expect(u.runs).toEqual([{ t: 'hi' }])
  })
})

describe('extractUnits — metrics', () => {
  it('UT-SU-20: n counts code points (emoji = 1), h hashes full text', () => {
    const [u] = extractUnits(doc(p('😀😀ก')))
    expect(u.n).toBe(3)
    expect(u.h).toBe(hashText('😀😀ก'))
  })

  it('UT-SU-21: ln ignores Thai combining marks (vowels above / tone marks)', () => {
    const [u] = extractUnits(doc(p('ก็ได้')))
    // ก ็ ไ ด ้ → ็ และ ้ เป็น Mn → 3 glyph
    expect(u.n).toBe(5)
    expect(u.ln).toEqual([3])
  })

  it('UT-SU-22: mixed Thai/English/emoji text keeps both metrics sane', () => {
    const [u] = extractUnits(doc(p('Hello โลก 🌏')))
    expect(u.text).toBe('Hello โลก 🌏')
    expect(u.n).toBe([...'Hello โลก 🌏'].length)
  })
})

describe('extractUnits — marks and attrs', () => {
  it('UT-SU-30: maps bold/italic/strike/tokenColor/highlight to run flags', () => {
    const [u] = extractUnits(doc(p('x', undefined, [
      { type: 'bold' }, { type: 'italic' }, { type: 'strike' },
      { type: 'tokenColor', attrs: { token: 'accent' } }, { type: 'highlight', attrs: { token: 'warm' } },
    ])))
    expect(u.runs).toEqual([{ t: 'x', b: 1, i: 1, s: 1, c: 'accent', h: 'warm' }])
  })

  it.each([['Bad Token!'], ['UPPER'], ['a'], ['x'.repeat(13)], [123], [null], ["'; drop"]])('SEC-SU-31: invalid color token %j falls back to "accent"', (token) => {
    const [u] = extractUnits(doc(p('x', undefined, [{ type: 'tokenColor', attrs: { token } }])))
    expect(u.runs[0].c).toBe('accent')
  })

  it('UT-SU-32: unknown marks are ignored', () => {
    const [u] = extractUnits(doc(p('x', undefined, [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }])))
    expect(u.runs).toEqual([{ t: 'x' }])
  })

  it('UT-SU-33: chat side defaults to "in"; "out" is kept', () => {
    const mk = (side?: string) => extractUnits(doc({ type: 'chat', attrs: side ? { side } : undefined, content: [{ type: 'text', text: 'x' }] }))[0]
    expect(mk().side).toBe('in')
    expect(mk('out').side).toBe('out')
    expect(mk('weird').side).toBe('in')
  })

  it('UT-SU-34: textAlign center/right kept for paragraph/heading only', () => {
    expect(extractUnits(doc(p('x', { textAlign: 'center' })))[0].align).toBe('center')
    expect(extractUnits(doc(p('x', { textAlign: 'left' })))[0].align).toBeUndefined()
    expect(extractUnits(doc({ type: 'pullQuote', attrs: { textAlign: 'right' }, content: [{ type: 'text', text: 'x' }] }))[0].align).toBeUndefined()
  })

  it('UT-SU-35: dropcap only on paragraph; heading level 3 only', () => {
    expect(extractUnits(doc(p('x', { dropcap: true })))[0].dropcap).toBe(1)
    expect(extractUnits(doc({ type: 'heading', attrs: { dropcap: true, level: 3 }, content: [{ type: 'text', text: 'x' }] }))[0]).toMatchObject({ level: 3 })
    expect(extractUnits(doc({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'x' }] }))[0].level).toBeUndefined()
  })
})

describe('splitSentences', () => {
  it('UT-SU-40: single sentence → []', () => {
    expect(splitSentences('Just one sentence.')).toEqual([])
    expect(splitSentences('')).toEqual([])
  })

  it('UT-SU-41: English splits after . ! ? followed by space', () => {
    const t = 'First sentence here. Second one now! Third one?'
    const s = splitSentences(t)
    expect(s.map(([a, b]) => t.slice(a, b))).toEqual(['First sentence here.', 'Second one now!', 'Third one?'])
  })

  it('UT-SU-42: English does not split on spaces alone', () => {
    expect(splitSentences('no punctuation but many words here')).toEqual([])
  })

  it('UT-SU-43: decimal numbers are not sentence ends', () => {
    expect(splitSentences('Pi is 3.14159 and e is 2.71828 approx')).toEqual([])
  })

  it('UT-SU-44: Thai splits on spaces', () => {
    const t = 'วันนี้อากาศดีมากเลย ฉันไปเดินเล่นที่สวน'
    const s = splitSentences(t)
    expect(s).toHaveLength(2)
    expect(t.slice(s[0][0], s[0][1])).toBe('วันนี้อากาศดีมากเลย')
  })

  it('UT-SU-45: short Thai fragments merge with neighbours (< 8 glyphs)', () => {
    const t = 'ใช่ วันนี้อากาศดีมากเลย'
    expect(splitSentences(t)).toEqual([])
  })

  it('UT-SU-46: ranges are ordered, non-overlapping, inside text; third item is glyph count', () => {
    const t = 'ประโยคแรกยาวพอสมควร ประโยคสองก็ยาวพอสมควร ประโยคสามก็ยาวพอสมควร'
    const s = splitSentences(t)
    expect(s.length).toBeGreaterThanOrEqual(2)
    let prev = 0
    for (const [a, b, g] of s) {
      expect(a).toBeGreaterThanOrEqual(prev)
      expect(b).toBeGreaterThan(a)
      expect(b).toBeLessThanOrEqual(t.length)
      expect(g).toBeGreaterThan(0)
      prev = b
    }
  })

  it('UT-SU-47: closing quote after punctuation stays with its sentence', () => {
    const t = 'She said “stop it now.” Then she left the room.'
    const s = splitSentences(t)
    expect(t.slice(s[0][0], s[0][1])).toBe('She said “stop it now.”')
  })

  it('UT-SU-48: extractUnits attaches sent only for single-line paragraph/pullQuote with ≥2 sentences', () => {
    const t = 'First sentence here. Second sentence here.'
    expect(extractUnits(doc(p(t)))[0].sent).toHaveLength(2)
    expect(extractUnits(doc({ type: 'verse', content: [{ type: 'text', text: t }] }))[0].sent).toBeUndefined()
    expect(extractUnits(doc({ type: 'paragraph', content: [{ type: 'text', text: 'First sentence here.' }, { type: 'hardBreak' }, { type: 'text', text: 'Second sentence here.' }] }))[0].sent).toBeUndefined()
  })
})

describe('sliceRuns / subUnit', () => {
  const runs = [{ t: 'Hello ', b: 1 as const }, { t: 'world', i: 1 as const }]

  it('UT-SU-50: slices across runs keeping format', () => {
    expect(sliceRuns(runs, 3, 8)).toEqual([{ t: 'lo ', b: 1 }, { t: 'wo', i: 1 }])
  })
  it('UT-SU-51: empty / out-of-range → []', () => {
    expect(sliceRuns(runs, 5, 5)).toEqual([])
    expect(sliceRuns(runs, 50, 60)).toEqual([])
  })

  const make = (): ShareUnit => extractUnits(doc(p('First sentence here. Second sentence here. Third sentence here.', { dropcap: true })))[0]

  it('UT-SU-52: subUnit picks sentences a..b and drops sent', () => {
    const u = make()
    const s = subUnit(u, 1, 1)
    expect(s.text).toBe('Second sentence here.')
    expect(s.sent).toBeUndefined()
    expect(s.dropcap).toBeUndefined()
  })
  it('UT-SU-53: dropcap kept only when starting at sentence 0', () => {
    expect(subUnit(make(), 0, 1).dropcap).toBe(1)
  })
  it.each([[-1, 0], [0, 9], [2, 1]])('UT-SU-54: invalid range (%i,%i) returns same unit', (a, b) => {
    const u = make()
    expect(subUnit(u, a, b)).toBe(u)
  })
  it('UT-SU-55: unit without sent returns itself', () => {
    const [u] = extractUnits(doc(p('One.')))
    expect(subUnit(u, 0, 0)).toBe(u)
  })
})

describe('previewUnits', () => {
  it('UT-SU-60: short units are returned untouched (same reference)', () => {
    const units = extractUnits(doc(p('short')))
    expect(previewUnits(units)[0]).toBe(units[0])
  })

  it('UT-SU-61: long units are truncated with ellipsis but n/h stay full-text', () => {
    const long = 'ก'.repeat(500)
    const [u] = extractUnits(doc(p(long)))
    const [pv] = previewUnits([u], 320)
    expect([...pv.text]).toHaveLength(321)
    expect(pv.text.endsWith('…')).toBe(true)
    expect(pv.n).toBe(500)
    expect(pv.h).toBe(u.h)
  })

  it('UT-SU-62: truncation never splits a surrogate pair', () => {
    const [u] = extractUnits(doc(p('😀'.repeat(400))))
    const [pv] = previewUnits([u], 320)
    expect(pv.text).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/)
  })

  it('UT-SU-63: cut spans multiple runs and keeps format of the surviving ones', () => {
    const [u] = extractUnits(doc({ type: 'paragraph', content: [
      { type: 'text', text: 'a'.repeat(300), marks: [{ type: 'bold' }] }, { type: 'text', text: 'b'.repeat(300) },
    ] }))
    const [pv] = previewUnits([u], 320)
    expect(pv.runs).toHaveLength(2)
    expect(pv.runs[0].b).toBe(1)
    expect(pv.runs[1].t).toBe('b'.repeat(20) + '…')
  })

  it('UT-SU-64: does not mutate input units', () => {
    const [u] = extractUnits(doc(p('ก'.repeat(500))))
    const before = JSON.stringify(u)
    previewUnits([u])
    expect(JSON.stringify(u)).toBe(before)
  })
})

describe('rangeHash / selectionHash', () => {
  const units = extractUnits(doc(p('one'), p('two'), p('three'), p('four')))

  it('UT-SU-70: range hash changes when any unit text in range changes', () => {
    const edited = extractUnits(doc(p('one'), p('TWO'), p('three'), p('four')))
    expect(rangeHash(units, 0, 1)).not.toBe(rangeHash(edited, 0, 1))
    expect(rangeHash(units, 2, 3)).toBe(rangeHash(edited, 2, 3))
  })
  it('UT-SU-71: a single segment equals rangeHash of the same span', () => {
    expect(selectionHash(units, [[1, 2]])).toBe(rangeHash(units, 1, 2))
  })
  it('UT-SU-72: multiple segments hash all blocks in order', () => {
    expect(selectionHash(units, [[0, 0], [2, 3]])).toBe(hashText([units[0].h, units[2].h, units[3].h].join('|')))
  })
  it('UT-SU-73: order of segments matters', () => {
    expect(selectionHash(units, [[0, 0], [2, 2]])).not.toBe(selectionHash(units, [[2, 2], [0, 0]]))
  })
  it('UT-SU-74: empty selection hashes empty string', () => {
    expect(selectionHash(units, [])).toBe(hashText(''))
  })
})
