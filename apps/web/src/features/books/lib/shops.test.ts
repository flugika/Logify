// Place at apps/web/src/features/books/lib/shops.test.ts  (security P1)
import { describe, it, expect } from 'vitest'
import {
    normalizeUrl, hostOf, matchShop, checkLink, priceOf, formatTHB, parsePrice,
    MAX_BOOK_LINKS, MAX_BOOKS_PER_ARTICLE, MAX_BOOKS_PER_USER, MAX_PRICE, type Shop,
} from './shops'

const SHOPS: Shop[] = [
    { domain: 'amazon.com', label: 'Amazon' },
    { domain: 'se-ed.com', label: 'SE-ED' },
]

describe('ค่าคงที่ต้องตรงกับ DB (plan 10.4)', () => {
    it('UT-BOOK-01', () => {
        expect(MAX_BOOK_LINKS).toBe(5)
        expect(MAX_PRICE).toBe(100_000)
        expect(MAX_BOOKS_PER_ARTICLE).toBe(3)
        expect(MAX_BOOKS_PER_USER).toBe(30)
    })
})

describe('normalizeUrl', () => {
    it.each([
        ['https://amazon.com/dp/1', 'https://amazon.com/dp/1'],
        ['amazon.com/dp/1', 'https://amazon.com/dp/1'],
        ['http://amazon.com/x', 'https://amazon.com/x'],
        ['  https://Amazon.COM/X  ', 'https://amazon.com/X'],
        ['https://amazon.com:8443/x', 'https://amazon.com:8443/x'],
        ['https://amazon.com/a b', 'https://amazon.com/a%20b'],
    ])('UT-BOOK-02 %j -> %j', (inp, want) => { expect(normalizeUrl(inp)).toBe(want) })
    it.each([
        '', '   ', 'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'data:text/html,<script>1</script>', 'vbscript:x',
        'ftp://amazon.com/x', 'file:///etc/passwd', 'https://user@amazon.com', 'https://user:pw@amazon.com',
        'https://amazon.com@evil.com', 'https://a_b.amazon.com', 'https://',
        'https://amazon.com/' + 'a'.repeat(500),
    ])('UT-BOOK-03 rejects %j', (inp) => { expect(normalizeUrl(inp)).toBeNull() })

    // Protocol-relative input ("//host/path") is treated like a schemeless host: the code prefixes https://
    // and the URL parser drops the extra slashes. This is intentionally lenient; the shop whitelist
    // (matchShop) is the security boundary, see UT-BOOK-03c.
    it('UT-BOOK-03b protocol-relative input is normalized to https', () => {
        expect(normalizeUrl('//amazon.com/x')).toBe('https://amazon.com/x')
        expect(normalizeUrl('///amazon.com/x')).toBe('https://amazon.com/x')
    })
    it('UT-BOOK-03c protocol-relative input still goes through the shop whitelist', () => {
        expect(checkLink('//evil.com/x', SHOPS)).toMatchObject({ kind: 'unsupported', host: 'evil.com' })
        expect(checkLink('//amazon.com/x', SHOPS)).toMatchObject({ kind: 'ok', url: 'https://amazon.com/x' })
    })

    it('UT-BOOK-04 length 500 exact passes length check', () => {
        const s = 'amazon.com/' + 'a'.repeat(500 - 'amazon.com/'.length)
        expect(s).toHaveLength(500)
        expect(normalizeUrl(s)).not.toBeNull()
    })
    it('UT-BOOK-04b length 501 is rejected', () => {
        const s = 'amazon.com/' + 'a'.repeat(501 - 'amazon.com/'.length)
        expect(s).toHaveLength(501)
        expect(normalizeUrl(s)).toBeNull()
    })
    it('UT-BOOK-05 schemeless host:port is read as a host, not a scheme', () => {
        expect(normalizeUrl('amazon.com:443/x')).toBe('https://amazon.com/x')
        expect(normalizeUrl('amazon.com:8443/x')).toBe('https://amazon.com:8443/x')
    })
})

describe('hostOf / matchShop (กัน spoof โดเมน)', () => {
    it('UT-BOOK-06 hostOf', () => {
        expect(hostOf('https://WWW.Amazon.com/x')).toBe('www.amazon.com')
        expect(hostOf('not a url')).toBeNull()
    })
    it.each([
        'https://amazon.com/x', 'https://www.amazon.com/x', 'https://m.amazon.com/x', 'https://a.b.amazon.com/x',
        'https://AMAZON.COM/x', 'https://amazon.com:8443/x',
    ])('UT-BOOK-07 allows %s', (u) => { expect(matchShop(u, SHOPS)?.label).toBe('Amazon') })
    it.each([
        'https://amazon.com.evil.com/x', 'https://evil.com/amazon.com', 'https://notamazon.com/x',
        'https://evil-amazon.com/x', 'https://amazon.com./x', 'https://amazon.co/x', 'https://evil.com/?u=amazon.com',
        'https://evil.com#amazon.com', 'https://127.0.0.1/x', 'https://localhost/x',
    ])('UT-BOOK-08 rejects %s', (u) => { expect(matchShop(u, SHOPS)).toBeNull() })
    it('UT-BOOK-09 empty shop list / malformed URL -> null', () => {
        expect(matchShop('https://amazon.com', [])).toBeNull()
        expect(matchShop('%%%', SHOPS)).toBeNull()
    })
})

describe('checkLink', () => {
    it('UT-BOOK-10 all kinds', () => {
        expect(checkLink('   ', SHOPS)).toEqual({ kind: 'empty' })
        expect(checkLink('javascript:alert(1)', SHOPS)).toEqual({ kind: 'bad' })
        expect(checkLink('amazon.com/dp/1', SHOPS)).toEqual({ kind: 'ok', url: 'https://amazon.com/dp/1', shop: SHOPS[0] })
        expect(checkLink('https://evil.com/x', SHOPS)).toEqual({ kind: 'unsupported', host: 'evil.com', url: 'https://evil.com/x' })
    })
    it('UT-BOOK-11 lookalike domain (IDN homograph) becomes punycode and does not match shop', () => {
        const r = checkLink('https://amаzon.com/x', SHOPS) // "а" คือ Cyrillic
        expect(r.kind).toBe('unsupported')
        if (r.kind === 'unsupported') expect(r.host).toMatch(/^xn--/)
    })
    it('UT-BOOK-12 backslash/userinfo parser trick -> not an allowed shop', () => {
        expect(checkLink('https://evil.com\\@amazon.com', SHOPS)).toMatchObject({ kind: 'unsupported', host: 'evil.com' })
        expect(checkLink('https://amazon.com@evil.com', SHOPS)).toEqual({ kind: 'bad' })
    })
})

describe('priceOf', () => {
    it('UT-BOOK-13', () => {
        expect(priceOf({ price_thb: 0, buy_links: [{ price: 300 }] } as never)).toBe(0)
        expect(priceOf({ price_thb: 250, buy_links: [] } as never)).toBe(250)
        expect(priceOf({ price_thb: null, buy_links: [{ price: 300 }, { price: 200 }, {}] } as never)).toBe(200)
        expect(priceOf({ price_thb: null, buy_links: [{}] } as never)).toBeNull()
        expect(priceOf({ price_thb: null, buy_links: null } as never)).toBeNull()
    })
})

describe('formatTHB', () => {
    it('UT-BOOK-14 integers have no decimals, does not throw (maxFractionDigits < currency default)', () => {
        expect(formatTHB(249, 'th')).toMatch(/^฿\s?249$/)
        expect(formatTHB(0, 'th')).toMatch(/^฿\s?0$/)
        expect(formatTHB(249, 'en')).not.toMatch(/\./)
    })
    it('UT-BOOK-15 non-integers -> 2 decimal places, with thousands separator', () => {
        expect(formatTHB(1249.5, 'th')).toMatch(/1,249\.50$/)
        expect(formatTHB(1249.5, 'en')).toMatch(/1,249\.50$/)
        expect(formatTHB(249.456, 'th')).toMatch(/249\.46$/)
    })
})

describe('parsePrice', () => {
    it.each([
        ['', null], ['   ', null], ['249', 249], ['0', 0], ['1,249.50', 1249.5], ['100000', 100000], [' 12 ', 12],
    ])('UT-BOOK-16 parsePrice(%j) -> %j', (s, want) => { expect(parsePrice(s)).toBe(want) })
    it.each(['-1', '100000.01', 'abc', 'Infinity', '12abc', '١٢٣', '1.2.3'])('UT-BOOK-17 parsePrice(%j) -> NaN', (s) => {
        expect(parsePrice(s)).toBeNaN()
    })
    it('UT-BOOK-18 (F-30) non-standard decimal formats (0x10, 1e3) must be rejected', () => {
        expect(parsePrice('0x10')).toBeNaN()
        expect(parsePrice('1e3')).toBeNaN()
    })
    it('UT-BOOK-19 (F-30) rounding 1.005 should yield 1.01 (currently 1 due to floating point)', () => {
        expect(parsePrice('1.005')).toBe(1.01)
    })
    it('UT-BOOK-20 a comma with 1-2 digits is a decimal mark; with 3 it separates thousands', () => {
        expect(parsePrice('249,50')).toBe(249.5)
        expect(parsePrice('1,000')).toBe(1000)
        expect(parsePrice('1,249.50')).toBe(1249.5)
    })
})