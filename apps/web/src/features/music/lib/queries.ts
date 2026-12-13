import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import type { Row } from '@/lib/supabase/helpers'
import type { MusicClip, MusicTrack, MySug, PubTrack, Sug, Track } from '../types'

const PUBLIC_LIMIT = 200
const MY_SUGGESTION_LIMIT = 100
const TRACK_OPTIONS_LIMIT = 500

export type ClipOption = { id: string; label: string }

type SuggestionRow = {
    id: string
    provider_track_id: string
    title: string
    artist: string | null
    thumb_url: string | null
    status: string
    reason: string | null
    created_at: string
}

export async function getPublicTracks(): Promise<PubTrack[]> {
    const sb = await createClient()
    const { data, error } = await sb.rpc('music_library_public', { p_limit: PUBLIC_LIMIT })
    if (error) throw error
    return (data ?? []) as PubTrack[]
}

// ไม่รับ userId จากภายนอก — ใช้ session ของ request นี้เท่านั้น
export async function getMySuggestions(): Promise<MySug[]> {
    const userId = await getCurrentUserId()
    if (!userId) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from('music_suggestions')
        .select('id, provider_track_id, title, artist, thumb_url, status, reason, created_at')
        .eq('suggested_by', userId)
        .order('created_at', { ascending: false })
        .limit(MY_SUGGESTION_LIMIT)
        .returns<SuggestionRow[]>()
    if (error) throw error

    return data.map((r) => ({
        id: r.id,
        video_id: r.provider_track_id,
        title: r.title,
        artist: r.artist,
        thumb_url: r.thumb_url,
        status: r.status === 'duplicate' ? 'pending' : r.status, // ให้ผู้ใช้เห็นเป็น pending
        reason: r.reason,
        created_at: r.created_at,
    })) as MySug[]
}

export async function getClip(id: string | null): Promise<{ clip: MusicClip; track: MusicTrack } | null> {
    if (!id) return null
    const sb = await createClient()
    const { data, error } = await sb
        .from('music_clips')
        .select('id, track_id, start_ms, end_ms, label, track:music_tracks(id, provider_track_id, title, artist, duration_sec, availability, embeddable)')
        .eq('id', id)
        .eq('status', 'active') // clip ที่ปิดแล้วไม่ต้องคืน
        .maybeSingle<Row>()
    if (error) throw error
    if (!data?.track) return null
    const { track: t, ...clip } = data
    const track: MusicTrack = {
        id: t.id,
        provider_track_id: t.provider_track_id,
        title: t.title,
        artist: t.artist ?? '',
        duration_sec: t.duration_sec,
        availability: t.embeddable === false ? 'unavailable' : t.availability,
    }
    return { clip: clip as MusicClip, track }
}

export type HookOption = { id: string; label: string; startMs: number; endMs: number }
export type TrackOption = { id: string; title: string; artist: string; videoId: string; hooks: HookOption[], durationSec: number }

export async function getTrackOptions(): Promise<TrackOption[]> {
    const sb = await createClient()
    const { data, error } = await sb
        .from('music_tracks')
        .select('id, provider_track_id, duration_sec, title, artist, embeddable, clips:music_clips(id, label, start_ms, end_ms, is_default, status)')
        .eq('availability', 'available')
        .order('title')
        .limit(TRACK_OPTIONS_LIMIT)
        .returns<Row[]>()
    if (error) throw error
    return data
        .filter((t) => t.embeddable !== false)
        .map((t) => ({
            id: t.id,
            title: t.title,
            artist: t.artist ?? '',
            videoId: t.provider_track_id,
            durationSec: t.duration_sec,
            hooks: (t.clips as Row[])
                .filter((c) => c.status === 'active')
                .sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.start_ms - b.start_ms)
                .map((c, i) => ({ id: c.id, label: c.label || `Hook ${i + 1}`, startMs: c.start_ms, endMs: c.end_ms })),
        }))
        .filter((t) => t.hooks.length > 0)
}

export type QueueStatus = 'pending' | 'approved' | 'rejected'

export async function getAdminQueue(status: QueueStatus = 'pending'): Promise<Sug[]> {
    const sb = await createClient()
    const { data, error } = await sb.rpc('admin_music_queue', { p_status: status })
    if (error) throw error
    return (data ?? []) as Sug[]
}

export async function getAdminLibrary(): Promise<Track[]> {
    const sb = await createClient()
    const { data, error } = await sb.rpc('admin_music_library')
    if (error) throw error
    return (data ?? []) as Track[]
}