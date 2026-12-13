// apps/web/tests/db/music.db.test.ts   P1
// 20261112000000_daily_vinyl.sql (pick_daily_vinyl) + 20261112000001_default_hook_rules.sql (admin_save_clip, one default hook per track).
// music_tracks / music_clips definitions were not available: rows are filled from information_schema like mkBook() in books.db.test.ts.
// If a required column cannot be filled (or a CHECK rejects the filler), pass it in `overrides` in mkRow() calls below.
// Plain failing tests = unknown whether the DB is wrong; if red, that IS the finding (docs/test-findings.md).
import { describe, it, expect } from 'vitest'
import { DB_URL, useDb, type Row } from './_helpers'
import { makeAct } from './_act'


describe.skipIf(!DB_URL)('DB music: daily vinyl + default hook (DB-MUS)', () => {
    const d = useDb()
    const { q, inTx, mkUser, attempt } = d
    const act = makeAct(q)
    const one = async (sql: string, p: unknown[] = []): Promise<Row> => (await q(sql, p)).rows[0]
    const rnd = () => ('x' + Math.random().toString(36).slice(2) + '0000000000').slice(0, 11)

    async function mkRow(table: string, owner: string, overrides: Record<string, unknown> = {}): Promise<string> {
        const { rows: cols } = await q(
            `select column_name as n, data_type as t, udt_name as u from information_schema.columns
              where table_schema = 'public' and table_name = $1 and is_nullable = 'NO'
                and column_default is null and is_generated = 'NEVER' and coalesce(is_identity, 'NO') = 'NO'`, [table])
        const vals: Record<string, unknown> = { ...overrides }
        for (const c of cols) {
            if (c.n in vals) continue
            if (c.t === 'uuid') vals[c.n] = owner
            else if (['text', 'character varying', 'citext'].includes(c.t) || c.u === 'citext') vals[c.n] = rnd()
            else if (['integer', 'smallint', 'bigint', 'numeric'].includes(c.t)) vals[c.n] = 1
            else if (c.t === 'boolean') vals[c.n] = false
            else if (c.t === 'jsonb' || c.t === 'json') vals[c.n] = JSON.stringify([])
            else if (c.t === 'ARRAY') vals[c.n] = '{}'
            else if (c.t === 'USER-DEFINED') vals[c.n] = (await q(`select e.enumlabel as l from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = $1 order by e.enumsortorder limit 1`, [c.u])).rows[0]?.l
            else throw new Error(`mkRow(${table}): cannot fill ${c.n} (${c.t}); pass it in overrides`)
        }
        const names = Object.keys(vals)
        const { rows } = await q(`insert into public.${table}(${names.map((n) => `"${n}"`).join(', ')}) values (${names.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, names.map((n) => vals[n]))
        return rows[0].id as string
    }
    const PLAYABLE = { status: 'approved', embeddable: true, availability: 'available' }
    // admin_save_clip rejects clips longer than the track ("clip exceeds track duration"): give fixtures a 1 hour duration (unit taken from the column name)
    const durationOverride = async () => {
        const c = (await q(`select column_name as n from information_schema.columns where table_schema = 'public' and table_name = 'music_tracks' and column_name like '%duration%' order by 1 limit 1`)).rows[0]
        return c ? { [c.n]: /(^|_)(ms|millis)/.test(c.n) || /ms$/.test(c.n) ? 3_600_000 : 3_600 } : {}
    }
    const mkTrack = async (owner: string, o: Record<string, unknown> = {}) => mkRow('music_tracks', owner, { ...PLAYABLE, ...(await durationOverride()), ...o })
    const otherStatus = async () => (await q(`select e.enumlabel as l from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'track_status' and e.enumlabel <> 'approved' order by e.enumsortorder limit 1`)).rows[0]?.l as string | undefined
    /** Only our fixtures may be playable: every other track is made unembeddable for this transaction (rolled back). */
    const isolate = (ids: string[]) => q('update public.music_tracks set embeddable = false where id <> all($1::uuid[])', [ids])
    const mkMod = async () => { const m = await mkUser('m'); await d.setRole(m, 'moderator'); return m }

    describe('pick_daily_vinyl', () => {
        const pick = async () => (await one('select public.pick_daily_vinyl() as id')).id as string | null
        const dayRow = async () => one(`select (now() at time zone 'Asia/Bangkok')::date::text as today, date_trunc('quarter', (now() at time zone 'Asia/Bangkok')::date)::date::text as qs,
                                          ((now() at time zone 'Asia/Bangkok')::date - date_trunc('quarter', (now() at time zone 'Asia/Bangkok')::date)::date) as gap`)
        const played = (day: string, track: string) => q('insert into public.daily_vinyl(day, track_id) values ($1::date, $2)', [day, track])
        const addDays = async (day: string, n: number) => (await one(`select ($1::date + $2::int)::text as d`, [day, n])).d as string

        it('DB-MUS-01 daily_vinyl is closed to clients (no table privilege)', async () => {
            for (const role of ['anon', 'authenticated']) for (const p of ['SELECT', 'INSERT', 'UPDATE', 'DELETE'])
                expect((await one('select has_table_privilege($1, $2, $3) as ok', [role, 'public.daily_vinyl', p])).ok, `${role} ${p}`).toBe(false)
        })
        it('DB-MUS-02 no playable track at all -> null and nothing is saved', () => inTx(async () => {
            await isolate([])
            const day = (await dayRow()).today
            expect(await pick()).toBeNull()
            expect((await q('select 1 from public.daily_vinyl where day = $1::date', [day])).rowCount).toBe(0)
        }))
        it('DB-MUS-03 picks a playable track, saves it under TODAY (Asia/Bangkok date); a second call returns the same track and keeps one row', () => inTx(async () => {
            const o = await mkUser('o'); const t = await mkTrack(o); await isolate([t])
            const { today } = await dayRow()
            expect(await pick()).toBe(t); expect(await pick()).toBe(t)
            expect((await q('select track_id from public.daily_vinyl where day = $1::date', [today])).rows).toEqual([{ track_id: t }])
        }))
        it('DB-MUS-04 tracks that are not approved / not embeddable / not available are never chosen', () => inTx(async () => {
            const o = await mkUser('o')
            const st = await otherStatus()
            const bad = [await mkTrack(o, { embeddable: false }), await mkTrack(o, { availability: 'unavailable' })]
            if (st) bad.push(await mkTrack(o, { status: st }))
            const good = await mkTrack(o); await isolate([good, ...bad])
            expect(await pick()).toBe(good)
        }))
        it('DB-MUS-05 if today\'s saved track stopped being playable, the next call replaces it (still one row for the day)', () => inTx(async () => {
            const o = await mkUser('o'); const [t1, t2] = [await mkTrack(o), await mkTrack(o)]; await isolate([t1, t2])
            const first = (await pick())!; const other = first === t1 ? t2 : t1
            await q('update public.music_tracks set embeddable = false where id = $1', [first])
            expect(await pick()).toBe(other)
            expect((await q('select track_id from public.daily_vinyl where day = (now() at time zone \'Asia/Bangkok\')::date')).rows).toEqual([{ track_id: other }])
        }))
        it('DB-MUS-06 a track already played earlier in this quarter is skipped while an unplayed one exists (skipped on the first day of a quarter)', (ctx) => inTx(async () => {
            const { qs, gap } = await dayRow(); if (Number(gap) < 1) ctx.skip()
            const o = await mkUser('o'); const [t1, t2] = [await mkTrack(o), await mkTrack(o)]; await isolate([t1, t2])
            await played(qs, t1)
            expect(await pick()).toBe(t2)
        }))
        it('DB-MUS-07 pool exhausted (everything played this quarter) -> the track played longest ago is reused (needs 2+ days into the quarter)', (ctx) => inTx(async () => {
            const { qs, gap } = await dayRow(); if (Number(gap) < 2) ctx.skip()
            const o = await mkUser('o'); const [t1, t2] = [await mkTrack(o), await mkTrack(o)]; await isolate([t1, t2])
            await played(qs, t1); await played(await addDays(qs, 1), t2)
            expect(await pick()).toBe(t1)
        }))
        it('DB-MUS-08 deleting a track keeps the history row with track_id = null', () => inTx(async () => {
            const o = await mkUser('o'); const t = await mkTrack(o); await isolate([t])
            await pick(); await q('delete from public.music_tracks where id = $1', [t])
            expect((await q(`select track_id from public.daily_vinyl where day = (now() at time zone 'Asia/Bangkok')::date`)).rows).toEqual([{ track_id: null }])
        }))
    })

    describe('admin_save_clip + one default hook per track', () => {
        const save = (u: string | null, track: string, clip: string | null, s: number, e: number, label: string | null, def: boolean | null) =>
            act(u, async () => (await q('select public.admin_save_clip($1::uuid, $2::uuid, $3::int, $4::int, $5::text, $6::boolean) as r', [track, clip, s, e, label, def])).rows[0].r as string)
        const clips = async (track: string) => (await q('select id, is_default, start_ms, end_ms, label from public.music_clips where track_id = $1 order by start_ms', [track])).rows
        const defaults = async (track: string) => (await clips(track)).filter((c) => c.is_default).map((c) => c.id as string)
        const setup = async () => { const o = await mkUser('o'); const m = await mkMod(); return { o, m, t: await mkTrack(o) } }

        it('DB-MUS-20 only staff: a signed-in non-moderator and anon get 42501', () => inTx(async () => {
            const { o, t } = await setup(); const u = await mkUser('u')
            await expect(attempt(() => save(u, t, null, 0, 6000, null, null))).rejects.toMatchObject({ code: '42501' })
            await expect(attempt(() => save(null, t, null, 0, 6000, null, null))).rejects.toMatchObject({ code: '42501' })
            expect(o).toBeTruthy(); expect(await clips(t)).toEqual([])
        }))
        it.each([
            ['negative start', -1, 6000], ['end = start', 5000, 5000], ['end < start', 6000, 5000], ['longer than 120 s', 0, 120001],
        ])('DB-MUS-21 %s -> invalid hook range', async (_n, s, e) => inTx(async () => {
            const { m, t } = await setup()
            await expect(attempt(() => save(m, t, null, s as number, e as number, null, null))).rejects.toThrow(/invalid hook range/)
        }))
        it('DB-MUS-22 ordinary hooks (10 s, 30 s) are accepted by admin_save_clip and the clip_len CHECK', () => inTx(async () => {
            const { m, t } = await setup()
            await save(m, t, null, 0, 10000, null, null)
            await save(m, t, null, 20000, 50000, null, null)
            expect(await clips(t)).toHaveLength(2)
        }))
        it('DB-MUS-22b a 1 ms clip is refused by CHECK clip_len (23514)', () => inTx(async () => {
            const { m, t } = await setup()
            await expect(attempt(() => save(m, t, null, 200000, 200001, null, null)))
                .rejects.toMatchObject({ code: '23514', constraint: 'clip_len' })
        }))
        it('DB-MUS-23 unknown track -> "track not found"; unknown clip or a clip of another track -> "clip not found"', () => inTx(async () => {
            const { o, m, t } = await setup(); const t2 = await mkTrack(o)
            await expect(attempt(() => save(m, '00000000-0000-4000-8000-000000000000', null, 0, 6000, null, null))).rejects.toThrow(/track not found/)
            const c = await save(m, t, null, 0, 6000, null, null)
            await expect(attempt(() => save(m, t2, c, 0, 6000, null, null))).rejects.toThrow(/clip not found/)
            await expect(attempt(() => save(m, t, '00000000-0000-4000-8000-000000000000', 0, 6000, null, null))).rejects.toThrow(/clip not found/)
        }))
        it('DB-MUS-24 the first clip of a track becomes the default even when p_default is false; a second one does not', () => inTx(async () => {
            const { m, t } = await setup()
            const c1 = await save(m, t, null, 0, 6000, null, false); const c2 = await save(m, t, null, 10000, 16000, null, false)
            expect(await defaults(t)).toEqual([c1]); expect(c2).not.toBe(c1)
        }))
        it('DB-MUS-25 a new clip with p_default = true takes over; the previous default is demoted in the same call (exactly one default)', () => inTx(async () => {
            const { m, t } = await setup()
            const c1 = await save(m, t, null, 0, 6000, null, null); const c2 = await save(m, t, null, 10000, 16000, null, true)
            expect(await defaults(t)).toEqual([c2]); expect(c1).not.toBe(c2)
        }))
        it('DB-MUS-26 editing: the default clip cannot be un-defaulted (stays true); promoting another clip demotes the old one; the range / label are updated', () => inTx(async () => {
            const { m, t } = await setup()
            const c1 = await save(m, t, null, 0, 6000, null, true); const c2 = await save(m, t, null, 10000, 16000, null, false)
            await save(m, t, c1, 1000, 7000, 'edited', false)
            expect(await defaults(t)).toEqual([c1]); expect((await clips(t)).find((c) => c.id === c1)).toMatchObject({ start_ms: 1000, end_ms: 7000, label: 'edited' })
            await save(m, t, c2, 10000, 16000, null, true)
            expect(await defaults(t)).toEqual([c2])
        }))
        it('DB-MUS-27 label: cut at 40 chars, empty string -> null', () => inTx(async () => {
            const { m, t } = await setup()
            const c1 = await save(m, t, null, 0, 6000, 'L'.repeat(60), null); const c2 = await save(m, t, null, 10000, 16000, '', null)
            const by = Object.fromEntries((await clips(t)).map((c) => [c.id, c.label]))
            expect(by[c1]).toHaveLength(40); expect(by[c2]).toBeNull()
        }))
        it('DB-MUS-28 every save is logged in moderation_log (music_clip_save)', () => inTx(async () => {
            const { m, t } = await setup()
            const c = await save(m, t, null, 0, 6000, null, null)
            expect((await one(`select count(*)::int as n from public.moderation_log where action = 'music_clip_save' and target_id = $1 and actor_id = $2`, [c, m])).n).toBe(1)
        }))
        it('DB-MUS-29 the database itself refuses a second default hook on the same track (23505), whatever the caller does', () => inTx(async () => {
            const { o, t } = await setup()
            await mkRow('music_clips', o, { track_id: t, start_ms: 0, end_ms: 6000, is_default: true })
            await expect(attempt(() => mkRow('music_clips', o, { track_id: t, start_ms: 10000, end_ms: 16000, is_default: true }))).rejects.toMatchObject({ code: '23505' })
            await mkRow('music_clips', o, { track_id: t, start_ms: 20000, end_ms: 26000, is_default: false })
        }))
        it('DB-MUS-30 a signed-in user cannot submit on behalf of another user (42501)', () => inTx(async () => {
            const [a, b] = [await mkUser('a'), await mkUser('b')]
            await expect(attempt(() => act(a, async () => (await q(
                `select public.submit_music_suggestion($1::uuid,'u','dQw4w9WgXcQ','t','a',null,200,true,0,10000,array[1]::smallint[],null)`, [b])).rows)))
                .rejects.toMatchObject({ code: '42501' })
        }))
    })
    describe('music_library_public', () => {
        it('DB-MUS-40 lists only approved, embeddable, available tracks that have an active clip; no extra columns', () => inTx(async () => {
            const o = await mkUser('o')
            const withClip = async (override: Record<string, unknown> = {}) => {
                const t = await mkTrack(o, override)
                await mkRow('music_clips', o, { track_id: t, start_ms: 0, end_ms: 6000, is_default: true, status: 'active' })
                return t
            }
            const good = await withClip()
            const bad = [await withClip({ embeddable: false }), await withClip({ availability: 'unavailable' }), await mkTrack(o)]
            const st = await otherStatus()
            if (st) bad.push(await withClip({ status: st }))
            await isolate([good, ...bad])

            const list = (await one('select public.music_library_public(500) as r')).r as Row[]
            expect(list.map((x) => x.id)).toEqual([good])
            expect(Object.keys(list[0]).sort()).toEqual(
                ['artist', 'created_at', 'duration_sec', 'end_ms', 'id', 'mood_ids', 'start_ms', 'thumb_url', 'title', 'use_count', 'video_id'])
        }))
    })
})
