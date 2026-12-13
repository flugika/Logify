'use server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentUserId } from '@/lib/auth/session'
import { parseYouTubeId } from './youtube'
import { fetchYouTubeMeta, type YtMeta } from './youtube-meta'
import type { SuggestError } from '../types'
import { HOOK_MIN_MS, HOOK_MAX_MS } from './hook-limits'

export type LookupResult =
    | { ok: true; meta: YtMeta; inLibrary: boolean; alreadySent: boolean }
    | { ok: false; error: SuggestError }

const MAX_URL_LEN = 2048 // ลิงก์ YouTube จริงสั้นกว่านี้มาก

const KNOWN: SuggestError[] = ['invalid_link', 'not_embeddable', 'invalid_hook', 'invalid_moods', 'rate_limited']
const toError = (msg: string, code?: string): SuggestError =>
    code === '42501' ? 'unauthenticated' : KNOWN.find((k) => msg.includes(k)) ?? 'unknown'

async function limited(uid: string, scope: string, max: number, windowS: number) {
    const { data, error } = await createAdminClient().rpc('check_rate_limit', {
        p_key: `${scope}:${uid}`, p_max: max, p_window_seconds: windowS,
    })
    return !error && data === false      // ล้มเหลว = ปล่อยผ่าน (เหมือน login)
}

/** ขั้นที่ 1: วางลิงก์ -> ดึงข้อมูลวิดีโอมาให้ดูก่อนส่ง */
export async function lookupVideo(url: string): Promise<LookupResult> {
    const uid = await getCurrentUserId()
    if (!uid) return { ok: false, error: 'unauthenticated' }
    if (await limited(uid, 'yt_lookup', 30, 600)) return { ok: false, error: 'rate_limited' }
    const id = typeof url === 'string' && url.length <= MAX_URL_LEN ? parseYouTubeId(url) : null
    if (!id) return { ok: false, error: 'invalid_link' }

    const meta = await fetchYouTubeMeta(id)
    if (!meta) return { ok: false, error: 'not_found' }
    if (meta.embeddable === false) return { ok: false, error: 'not_embeddable' }

    const db = createAdminClient()
    const [lib, mine] = await Promise.all([
        db.from('music_tracks').select('id', { head: true, count: 'exact' }).eq('provider_track_id', id),
        db.from('music_suggestions').select('id', { head: true, count: 'exact' })
            .eq('suggested_by', uid).eq('provider_track_id', id).in('status', ['pending', 'duplicate']),
    ])
    return { ok: true, meta, inLibrary: (lib.count ?? 0) > 0, alreadySent: (mine.count ?? 0) > 0 }
}

/** ขั้นที่ 2: ส่งเข้าคิว admin — ดึง metadata ใหม่ฝั่ง server อีกรอบ ไม่เชื่อค่าจาก client */

export async function submitSuggestion(a: {
    url: string; start: number; end: number; moods: number[]; note: string
}): Promise<{ ok: true; id: string } | { ok: false; error: SuggestError }> {
    const uid = await getCurrentUserId()
    if (!uid) return { ok: false, error: 'unauthenticated' }

    // ---- กัน input จาก client ----
    const url = String(a.url ?? '')
    if (url.length > MAX_URL_LEN) return { ok: false, error: 'invalid_link' } // ก่อน parse และก่อนนับ rate limit
    const start = Math.round(Number(a.start))
    const end = Math.round(Number(a.end))
    if (
        !Number.isFinite(start) || !Number.isFinite(end) ||
        start < 0 || end - start < HOOK_MIN_MS || end - start > HOOK_MAX_MS
    ) return { ok: false, error: 'invalid_hook' }

    const moods = Array.isArray(a.moods)
        ? [...new Set(a.moods.map(Number))].filter((n) => Number.isInteger(n) && n > 0)
        : []
    if (moods.length < 1 || moods.length > 3) return { ok: false, error: 'invalid_moods' }

    const note = String(a.note ?? '').trim().slice(0, 200)
    // -----------------------------

    if (await limited(uid, 'yt_submit', 10, 3600)) return { ok: false, error: 'rate_limited' }
    const id = parseYouTubeId(url)
    if (!id) return { ok: false, error: 'invalid_link' }

    const meta = await fetchYouTubeMeta(id)
    if (!meta) return { ok: false, error: 'not_found' }
    if (meta.embeddable === false) return { ok: false, error: 'not_embeddable' }

    const { data, error } = await createAdminClient().rpc('submit_music_suggestion', {
        p_user: uid,
        p_url: `https://www.youtube.com/watch?v=${id}`,
        p_video: id,
        p_title: meta.title,
        p_artist: meta.artist,
        p_thumb: meta.thumb_url,
        p_duration: meta.duration_sec,
        p_embeddable: meta.embeddable,
        p_start: start,
        p_end: end,
        p_moods: moods,
        p_note: note,
    })
    if (error) {
        console.error('[suggest:submit]', error)
        return { ok: false, error: toError(error.message, error.code) }
    }
    return { ok: true, id: data as string }
}