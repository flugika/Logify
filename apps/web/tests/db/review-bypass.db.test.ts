import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

const LINK = 'visit https://spam.example.com'
const DOC = JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: LINK }] }] })

describe.skipIf(!DB_URL)('DB review flag bypass', () => {
    const { q, as, inTx, mkUser, mkArticle } = useDb()

    // อัปเดตในฐานะเจ้าของ แล้วอ่านผลในฐานะ postgres (client อาจอ่าน flag ไม่ได้)
    const flaggedAfter = async (set: string, value: string) => {
        const a = await mkUser('a'); const art = await mkArticle(a)
        return as(a, async () => {
            const r = await q(`update public.articles set ${set} where id = $1`, [art, value])
            expect(r.rowCount).toBe(1)
            await q('reset role')
            return (await q('select needs_review from public.articles where id = $1', [art])).rows[0].needs_review
        })
    }

    it('control: a link in plain_text is flagged', () => inTx(async () => {
        expect(await flaggedAfter('plain_text = $2', LINK)).toBe(true)
    }))

    it('a link written only to content is flagged too', () => inTx(async () => {
        expect(await flaggedAfter('content = $2::jsonb', DOC)).toBe(true)
    }))

    const para = (...nodes: object[]) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: nodes }] })

    it('a hidden link mark is flagged', () => inTx(async () => {
        const doc = para({ type: 'text', text: 'click here', marks: [{ type: 'link', attrs: { href: 'https://spam.example.com' } }] })
        expect(await flaggedAfter('content = $2::jsonb', doc)).toBe(true)
    }))

    it('a URL split across text nodes is flagged', () => inTx(async () => {
        const doc = para({ type: 'text', text: 'spam.exam' }, { type: 'text', text: 'ple.com', marks: [{ type: 'bold' }] })
        expect(await flaggedAfter('content = $2::jsonb', doc)).toBe(true)
    }))
})