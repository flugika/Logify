// apps/web/tests/db/music-suggestion.db.test.ts   P0/P1
// public.submit_music_suggestion(): trusts p_user, so only the server (service role) may execute it.
// Calls below run without a JWT, i.e. the same auth.uid() = null situation as a service-role call.
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb } from './_helpers'

const SIG = 'public.submit_music_suggestion(uuid,text,text,text,text,text,integer,boolean,integer,integer,smallint[],text)'
const vid = (n: number) => `qaVideo${String(n).padStart(4, '0')}` // 11 chars

describe.skipIf(!DB_URL)('DB music suggestion (DB-MSUG)', () => {
    const { q, inTx, mkUser } = useDb()

    const moods = async (n: number) =>
        (await q('select id from public.moods where is_active order by id limit $1', [n])).rows.map((r) => r.id as number)
    type Over = Partial<{ user: string | null; video: string; title: string; embeddable: boolean; start: number | null; end: number | null; moods: number[] | null; note: string | null }>
    const submit = async (user: string, o: Over = {}) => {
        const p = { user, video: vid(1), title: 'เพลงทดสอบ Test 🎵', embeddable: true, start: 0, end: 30_000, moods: await moods(1), note: null, ...o }
        return (await q(
            `select public.submit_music_suggestion($1::uuid, 'https://youtu.be/x', $2, $3, 'ศิลปิน', null, 200, $4, $5, $6, $7::smallint[], $8) as id`,
            [p.user, p.video, p.title, p.embeddable, p.start, p.end, p.moods, p.note])).rows[0].id as string
    }
    const hits = async (uid: string) =>
        (await q('select coalesce(sum(hits), 0)::int as n from public.rate_limits where key = $1', [`music_suggest:${uid}`])).rows[0].n as number

    it('DB-MSUG-01 anon / authenticated cannot execute it (else: impersonate any user, incl. an admin)', async () => {
        const r = (await q(`select r as role, has_function_privilege(r, $1, 'execute') as can from unnest(array['anon','authenticated']) r`, [SIG])).rows
        expect(r.filter((x) => x.can).map((x) => x.role)).toEqual([])
    })
    it('DB-MSUG-02 only one overload exists (a stale signature may keep old grants / old rules)', async () => {
        const r = await q(`select count(*)::int as n from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_music_suggestion'`)
        expect(r.rows[0].n).toBe(1)
    })
    it('DB-MSUG-03 normal user: 5 per hour, the 6th raises rate_limited', () => inTx(async () => {
        const u = await mkUser('ms')
        for (let i = 1; i <= 5; i++) await submit(u, { video: vid(i) })
        await expect(submit(u, { video: vid(6) })).rejects.toMatchObject({ message: 'rate_limited' })
    }))
    it('DB-MSUG-04 resubmitting a pending video returns the same id and costs no quota', () => inTx(async () => {
        const u = await mkUser('ms')
        const first = await submit(u)
        expect(await submit(u)).toBe(first)
        expect(await hits(u)).toBe(1)
    }))
    it('DB-MSUG-05 admin is not limited and writes no counter', () => inTx(async () => {
        const u = await mkUser('ms'); await q(`update public.users set role = 'admin' where id = $1`, [u])
        for (let i = 1; i <= 7; i++) await submit(u, { video: vid(i) })
        expect(await hits(u)).toBe(0)
    }))
    // is_moderator() presumably reads auth.uid(), which is null for a service-role call -> moderators may still be limited (F-NEW-45)
    it('DB-MSUG-06 moderator (p_user) is not limited on the service path', () => inTx(async () => {
        const u = await mkUser('ms'); await q(`update public.users set role = 'moderator' where id = $1`, [u])
        for (let i = 1; i <= 7; i++) await submit(u, { video: vid(i) })
    }))
    it.each([5_000, 60_000])('DB-MSUG-07 hook length %i ms is accepted', (end) => inTx(async () => {
        await expect(submit(await mkUser('ms'), { end })).resolves.toBeTruthy()
    }))
    it.each([
        ['4999 ms', { end: 4_999 }, 'invalid_hook'],
        ['60001 ms', { end: 60_001 }, 'invalid_hook'],
        ['negative start', { start: -1, end: 10_000 }, 'invalid_hook'],
        ['video id too short', { video: 'short' }, 'invalid_link'],
        ['not embeddable', { embeddable: false }, 'not_embeddable'],
        ['no mood', { moods: [] }, 'invalid_moods'],
        ['null moods', { moods: null }, 'invalid_moods'],
        ['unknown mood', { moods: [32000] }, 'invalid_moods'],
    ] as [string, Over, string][])('DB-MSUG-08 rejects %s', (_n, o, msg) => inTx(async () => {
        await expect(submit(await mkUser('ms'), o)).rejects.toMatchObject({ message: msg })
    }))
    it('DB-MSUG-09 rejects 4 moods and duplicated moods', () => inTx(async () => {
        const u = await mkUser('ms'); const m = await moods(4)
        expect(m, 'seed needs >= 4 active moods').toHaveLength(4)
        await q('savepoint s')
        await expect(submit(u, { moods: m })).rejects.toMatchObject({ message: 'invalid_moods' })
        await q('rollback to savepoint s')
        await expect(submit(u, { moods: [m[0], m[0]] })).rejects.toMatchObject({ message: 'invalid_moods' })
    }))
    it('DB-MSUG-10 null p_user -> 42501', () => inTx(async () => {
        await expect(submit(null as unknown as string)).rejects.toMatchObject({ code: '42501' })
    }))
    // "null not between ..." is null, so the function's own check lets it through; the table must catch it
    it.each([['start', { start: null }], ['end', { end: null }]] as [string, Over][])(
        'DB-MSUG-11 null hook %s is rejected', (_n, o) => inTx(async () => {
            await expect(submit(await mkUser('ms'), o)).rejects.toBeTruthy()
        }))
    it('DB-MSUG-12 stores a canonical URL, caps title at 200, turns a blank note into null', () => inTx(async () => {
        const id = await submit(await mkUser('ms'), { title: 'ก'.repeat(250), note: '   ' })
        const r = (await q('select url, char_length(title)::int as len, note from public.music_suggestions where id = $1', [id])).rows[0]
        expect(r).toEqual({ url: `https://www.youtube.com/watch?v=${vid(1)}`, len: 200, note: null })
    }))
})
