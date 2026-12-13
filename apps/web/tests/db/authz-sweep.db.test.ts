// Place at apps/web/tests/db/authz-sweep.db.test.ts   (NOT RUN YET)
// Run: pnpm test:db
// Two generic checks that do not depend on function NAMES being in a regex (unlike the audit script's `trusting` heuristic):
//   DB-SWEEP-01  every admin_* SECURITY DEFINER function callable by `authenticated` refuses a plain signed-in user
//   DB-SWEEP-02  every SECURITY DEFINER function callable by anon/authenticated mentions an identity / role check in its body
// Red is information, not necessarily a bug: read the sig, open the function, then either fix it or add it to REVIEWED with a reason.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { DB_URL, useDb, code } from './_helpers'

// Fill after reading each function body. Same idea as the "_why" block in security-audit.allow.json.
const REVIEWED: Record<string, string> = {
    // is_username_available: 'boolean only, anon by design',
}

// Functions that deliberately answer a non-staff caller with a neutral value instead of raising (badge counters). Proven by DB-SWEEP-03.
const NEUTRAL = new Set(['admin_reports_open_count'])

function allowedAnonNames(): string[] {
    try {
        const a = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'scripts', 'security-audit.allow.json'), 'utf8'))
        return [...(a.anonExec ?? []), ...(a.authExec ?? []), ...Object.keys(a._why ?? {})]   // a function with a dated reason in _why counts as reviewed
    } catch { return [] }
}

describe.skipIf(!DB_URL)('DB authorization sweep (DB-SWEEP)', () => {
    const d = useDb()
    const { q, inTx, as, attempt, mkUser, setRole, mkArticle } = d

    it('DB-SWEEP-01 admin_* RPCs refuse a plain signed-in user with 42501 (null arguments, rolled back)', () => inTx(async () => {
        const { rows: fns } = await q(
            `select p.proname as name, p.oid::regprocedure::text as sig,
                    coalesce((select string_agg(format('null::%s', t::regtype), ', ' order by o)
                                from unnest(p.proargtypes::oid[]) with ordinality as x(t, o)), '') as args
               from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef
                and left(p.proname, 6) = 'admin_'
                and has_function_privilege('authenticated', p.oid, 'execute')
              order by 2`)
        expect(fns.length, 'no admin_* functions found - is the query still right?').toBeGreaterThan(10)
        const u = await mkUser('sweep')
        const bad: string[] = []
        for (const f of fns) {
            if (NEUTRAL.has(f.name)) continue   // see DB-SWEEP-03
            try {
                await attempt(() => as(u, () => q(`select * from public.${f.name}(${f.args})`)))
                bad.push(`${f.sig}: ran without error (sql-language function with an inline check? verify by hand)`)
            } catch (e) {
                if (code(e) !== '42501') bad.push(`${f.sig}: ${code(e)} ${String((e as Error).message).slice(0, 80)}`)
            }
        }
        expect(bad).toEqual([])
    }))

    it('DB-SWEEP-02 definer functions callable by clients reference auth.uid / is_admin / is_moderator / _as_user', async () => {
        const { rows } = await q(
            `select p.proname as name, p.oid::regprocedure::text as sig
               from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef and p.prorettype <> 'trigger'::regtype
                and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
                and left(p.proname, 6) <> 'admin_'   -- admin_* are proven by DB-SWEEP-01 (they use a staff helper, not a literal is_admin())
                and p.prosrc !~* '(auth\\.uid\\(|is_admin\\(|is_moderator\\(|_as_user\\()'
              order by 2`)
        const ok = new Set([...allowedAnonNames(), ...Object.keys(REVIEWED)])
        expect(rows.filter((r) => !ok.has(r.name)).map((r) => r.sig)).toEqual([])
    })

    it('DB-SWEEP-03 admin_reports_open_count gives a non-staff user 0 even with open reports, and the real count to a moderator', () => inTx(async () => {
        const [author, u, mod] = [await mkUser('a'), await mkUser('u'), await mkUser('m')]
        await setRole(mod, 'moderator')
        const art = await mkArticle(author)
        await q(`insert into public.reports(reporter_id, target_type, target_id, topic_id)
                 select $1::uuid, 'article'::public.report_target, $2::uuid, id from public.report_topics order by id limit 1`, [u, art])
        const n = async (who: string) => Number(Object.values((await as(who, () => q('select * from public.admin_reports_open_count()'))).rows[0])[0])
        expect(await n(u)).toBe(0)
        expect(await n(mod)).toBeGreaterThanOrEqual(1)
    }))
})