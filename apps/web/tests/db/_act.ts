// apps/web/tests/db/_act.ts  - helper shared by the batch 7 db tests (not a test file: name does not match *.db.test.ts)
// _helpers.ts `as()` rolls everything back to a savepoint when the callback ends, so an RPC's side effects can never be
// inspected afterwards. `act` switches role + JWT claims, runs fn and switches back WITHOUT rolling back.
// For statements that are EXPECTED to fail wrap the call: `await expect(d.attempt(() => act(u, fn))).rejects...`
// (a failed statement aborts the transaction; attempt() rolls back to its savepoint, which also restores the role).
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Q = (sql: string, params?: unknown[]) => Promise<any>

export function makeAct(q: Q) {
    return async function act<T>(who: string | null | 'service', fn: () => Promise<T>): Promise<T> {
        await q(`set local role ${who === null ? 'anon' : who === 'service' ? 'service_role' : 'authenticated'}`)
        const claims = who === 'service' ? { role: 'service_role' } : who ? { sub: who, role: 'authenticated' } : {}
        await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
        try {
            return await fn()
        } finally {
            try { await q('reset role'); await q(`select set_config('request.jwt.claims', '', true)`) } catch { /* tx already aborted: attempt() will roll back */ }
        }
    }
}
