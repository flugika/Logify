import { afterEach, describe, expect, it, vi } from 'vitest'
import { DROPCAP_MIN, dropCapLen } from './drop-cap'

afterEach(() => vi.restoreAllMocks())

// Thai / emoji samples are written as escapes so the source and the test output stay English-only.
const TH = {
  ka: '\u0e01\u0e32', // consonant + following vowel
  kon: '\u0e01\u0e48\u0e2d\u0e19', // consonant + tone mark + more
  kin: '\u0e01\u0e34\u0e19', // consonant + above vowel
  kem: '\u0e40\u0e01\u0e21', // leading vowel + consonant
  keng: '\u0e40\u0e01\u0e48\u0e07', // leading vowel + consonant + tone mark
  maew: '\u0e41\u0e21\u0e27', // another leading vowel
  ke: '\u0e40\u0e01',
}
const GRIN = '\u{1F600}'
const FLAG_TH = '\u{1F1F9}\u{1F1ED}'
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'

describe('dropCapLen', () => {
  it('UT-DC-01: DROPCAP_MIN is 30', () => expect(DROPCAP_MIN).toBe(30))
  it('UT-DC-02: empty → 0', () => expect(dropCapLen('')).toBe(0))

  it.each([
    ['plain latin', 'Hello', 1],
    ['thai consonant + following vowel is a separate grapheme', `${TH.ka}`, 1],
    ['thai consonant + tone mark stays together', TH.kon, 2],
    ['consonant + above vowel', TH.kin, 2],
    ['leading vowel + consonant', TH.kem, 2],
    ['leading vowel + consonant + tone mark', TH.keng, 3],
    ['another leading vowel + consonant', TH.maew, 2],
    ['emoji (surrogate pair)', `${GRIN}x`, 2],
    ['flag (two regional indicators)', `${FLAG_TH}x`, 4],
    ['ZWJ family emoji is one grapheme', `${FAMILY}x`, 8],
    ['latin + combining accent', 'e\u0301x', 2],
    ['digit', '1984', 1],
    ['opening quote', '\u201cHi', 1],
  ])('UT-DC-10: %s', (_n, text, want) => expect(dropCapLen(text)).toBe(want))

  it.each([
    ['sara o', '\u0e42'],
    ['sara ai maimalai', '\u0e44'],
    ['sara ai maimuan', '\u0e43'],
    ['sara e', '\u0e40'],
    ['sara ae', '\u0e41'],
  ])('UT-DC-11: lone leading vowel (%s) does not throw and returns its own length', (_n, v) => {
    expect(dropCapLen(v)).toBe(1)
  })

  it('UT-DC-12: never longer than the text', () => {
    for (const t of ['\u0e40', 'a', GRIN, TH.ke]) expect(dropCapLen(t)).toBeLessThanOrEqual(t.length)
  })

  it('UT-DC-13: falls back to the first code point when Intl.Segmenter is unavailable', () => {
    vi.spyOn(Intl, 'Segmenter').mockImplementation(() => { throw new Error('no segmenter') })
    expect(dropCapLen('abc')).toBe(1)
    expect(dropCapLen(`${GRIN}abc`)).toBe(2)
  })
})
