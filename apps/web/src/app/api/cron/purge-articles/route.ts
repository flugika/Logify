import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'node:crypto'
import { createAdminClient } from '@/lib/supabase/admin'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const BUCKET = 'article-covers'
const KEEP_DAYS = 30
const BATCH = 100
const CHUNK = 100

const same = (a: string, b: string) => {
    const x = Buffer.from(a), y = Buffer.from(b)
    return x.length === y.length && timingSafeEqual(x, y)
}

export async function GET(req: Request) {
    const secret = process.env.CRON_SECRET
    if (!secret || !same(req.headers.get('authorization') ?? '', `Bearer ${secret}`)) {
        return new NextResponse('unauthorized', { status: 401 })
    }

    const sb = createAdminClient()
    const { data, error } = await sb.rpc('purgeable_articles', { p_days: KEEP_DAYS, p_limit: BATCH })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const rows = (data ?? []) as { article_id: string; paths: string[] }[]
    const ok: string[] = []

    for (const row of rows) {
        let failed = false
        for (let i = 0; i < row.paths.length; i += CHUNK) {
            const { error: e } = await sb.storage.from(BUCKET).remove(row.paths.slice(i, i + CHUNK))
            if (e) { console.error('[purge] storage', row.article_id, e.message); failed = true; break }
        }
        if (!failed) ok.push(row.article_id)
    }

    let deleted = 0
    if (ok.length) {
        const r = await sb.rpc('hard_delete_articles', { p_ids: ok })
        if (r.error) return NextResponse.json({ error: r.error.message }, { status: 500 })
        deleted = r.data as number
    }
    return NextResponse.json({ scanned: rows.length, deleted, failed: rows.length - ok.length })
}