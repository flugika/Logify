import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import * as legalContent from '../../src/features/legal/content'
import { DB_URL, useDb } from './_helpers'

const TERMS_VERSION = (legalContent as unknown as Record<string, unknown>).TERMS_VERSION as string | undefined

describe.skipIf(!DB_URL)('DB terms version (DB-TERMS)', () => {
    const { q, inTx } = useDb()

    const signup = async (meta: Record<string, unknown>) => {
        const id = randomUUID()
        await q('insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)',
            [id, `qa_${id.slice(0, 8)}@example.test`, JSON.stringify(meta)])
        return (await q(
            `select user_id, terms_version, terms_accepted_at is not null as accepted, terms_accepted_at = now() as server_time
               from public.user_settings where user_id = $1`, [id])).rows[0]
    }

    it('DB-TERMS-01 a well-formed version is stored with the server time', () => inTx(async () => {
        expect(await signup({ terms_version: '2026-11-23' })).toMatchObject({ terms_version: '2026-11-23', accepted: true, server_time: true })
    }))
    it('DB-TERMS-02 the app\'s current TERMS_VERSION is accepted by the DB', () => inTx(async () => {
        expect(TERMS_VERSION, 'TERMS_VERSION export not found under src/features/legal').toBeDefined()
        expect(await signup({ terms_version: TERMS_VERSION })).toMatchObject({ terms_version: TERMS_VERSION, accepted: true })
    }))
    it('DB-TERMS-03 no version (e.g. OAuth sign-up) -> not accepted', () => inTx(async () => {
        expect(await signup({})).toMatchObject({ terms_version: null, accepted: false })
    }))
    it.each(['', '2026-1-1', ' 2026-11-23', '2026-11-23x', '23-11-2026', 'latest', 20261123, null])(
        'DB-TERMS-04 malformed %j -> sign-up succeeds, nothing recorded', (v) => inTx(async () => {
            expect(await signup({ terms_version: v })).toMatchObject({ terms_version: null, accepted: false })
        }))
    it('DB-TERMS-05 a client-supplied terms_accepted_at is ignored', () => inTx(async () => {
        expect(await signup({ terms_accepted_at: '2000-01-01T00:00:00Z' })).toMatchObject({ accepted: false })
        expect(await signup({ terms_version: '2026-11-23', terms_accepted_at: '2000-01-01T00:00:00Z' })).toMatchObject({ server_time: true })
    }))
    it('DB-TERMS-06 the CHECK constraint rejects a malformed value written directly', () => inTx(async () => {
        const { user_id } = await signup({})
        await expect(q(`update public.user_settings set terms_version = 'latest' where user_id = $1`, [user_id])).rejects.toMatchObject({ code: '23514' })
    }))
    // Current behaviour (F-NEW-46): format only. A client can record a version that never existed.
    it.each(['2999-01-01', '2026-99-99'])('DB-TERMS-07 characterization: DB accepts %s', (v) => inTx(async () => {
        expect(await signup({ terms_version: v })).toMatchObject({ terms_version: v, accepted: true })
    }))
})
