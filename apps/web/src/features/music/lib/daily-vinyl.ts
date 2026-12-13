// วางที่ src/features/music/lib/daily-vinyl.ts
import 'server-only'
import { unstable_cache } from 'next/cache'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { thaiDay, type VinylData } from '@/lib/daily'

const FALLBACK_LEN_SEC = 60
const HOUR_SEC = 3600

type ClipRow = { start_ms: number; end_ms: number; is_default: boolean; status: string }
type TrackRow = {
    id: string
    provider_track_id: string
    title: string
    artist: string | null
    duration_sec: number
    clips: ClipRow[] | null
}

// client สาธารณะ ไม่อ่าน cookies จึงใช้ใน unstable_cache ได้ (ข้อมูลเหมือนกันทุกคน)
function publicClient() {
    return createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } },
    )
}

async function loadDailyVinyl(day: string): Promise<VinylData> {
    try {
        const sb = publicClient()

        const { data: pickedId, error: pickErr } = await sb.rpc('pick_daily_vinyl')
        if (pickErr) throw pickErr
        if (!pickedId) return { day, track: null } // pool ว่าง: ห้ามแคช ให้ลองใหม่ครั้งหน้า

        const { data: pick, error } = await sb
            .from('music_tracks')
            .select('id, provider_track_id, title, artist, duration_sec, clips:music_clips(start_ms, end_ms, is_default, status)')
            .eq('id', pickedId as string)
            .single<TrackRow>()
        if (error) throw error

        const clip = (pick.clips ?? [])
            .filter((c) => c.status === 'active' && c.end_ms > c.start_ms)
            .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.start_ms - b.start_ms)[0]

        const startSec = clip ? Math.floor(clip.start_ms / 1000) : 0
        const fallbackEnd = Math.min(Number(pick.duration_sec) || 0, FALLBACK_LEN_SEC)
        // ไม่มี clip และ duration เป็น 0/null: ใช้ 60 วิ ไม่ให้ช่วงเป็น 0 วินาที
        const endSec = clip ? Math.ceil(clip.end_ms / 1000) : fallbackEnd > 0 ? fallbackEnd : FALLBACK_LEN_SEC

        return {
            day,
            track: { title: pick.title, artist: pick.artist, videoId: pick.provider_track_id, startSec, endSec },
        }
    } catch (e) {
        // โยนต่อเพื่อไม่ให้ผลล้มเหลวถูกแคช (จับที่ getDailyVinyl)
        console.error('[daily-vinyl] failed to load daily track', e)
        throw e
    }
}

// key รวม "วันไทย" ไว้ ข้ามเที่ยงคืนไทยแล้ว key เปลี่ยน → ไม่มีทางได้เพลงเมื่อวานค้าง
// revalidate 1 ชม. เผื่อ clip ถูกแก้ระหว่างวัน; แอดมินแก้เพลงจะเรียก revalidateTag('daily-vinyl') ทันที
const cachedDailyVinyl = unstable_cache(
    (day: string) => loadDailyVinyl(day),
    ['daily-vinyl'],
    { revalidate: HOUR_SEC, tags: ['daily-vinyl'] },
)

// ล้มเหลว = ไม่แคช ลองใหม่ครั้งหน้า
export async function getDailyVinyl(): Promise<VinylData> {
    const day = thaiDay(new Date())
    try {
        return await cachedDailyVinyl(day)
    } catch {
        return { day, track: null } // ล้มเหลว/ไม่มีเพลง = ไม่แคช ลองใหม่ครั้งหน้า
    }
}