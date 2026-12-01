export type SuggestError =
    | 'unauthenticated' | 'invalid_link' | 'not_found' | 'not_embeddable'
    | 'invalid_hook' | 'invalid_moods' | 'rate_limited' | 'unknown'

export type PubTrack = {
    id: string; video_id: string; title: string; artist: string | null; thumb_url: string | null
    duration_sec: number; created_at: string; mood_ids: number[]; start_ms: number; end_ms: number; use_count: number
}
export type MySug = {
    id: string; video_id: string; title: string | null; artist: string | null; thumb_url: string | null
    status: string; reason: string | null; created_at: string
}

export type AiVerdict = Record<string, unknown> | null
export type Dup = { track_id: string; title: string; artist: string | null; provider_track_id: string; kind: 'same_video' | 'similar'; score: number }
export type Sug = {
    id: string; url: string; video_id: string; title: string | null; artist: string | null; thumb_url: string | null
    duration_sec: number | null; embeddable: boolean | null; start_ms: number; end_ms: number; mood_ids: number[]
    note: string | null; status: string; reason: string | null; ai_verdict: AiVerdict; created_at: string
    by: { username: string; pen_name: string } | null; waiting: number; dups: Dup[]
}
export type Clip = { id: string; start_ms: number; end_ms: number; label: string | null; is_default: boolean; status: string; use_count: number }
export type Track = { id: string; video_id: string; title: string; artist: string | null; thumb_url: string | null; duration_sec: number; embeddable: boolean; created_at: string; mood_ids: number[]; clips: Clip[] }
export type St = 'pending' | 'approved' | 'rejected'

export type MusicTrack = {
    id: string;
    provider_track_id: string;
    title: string;
    artist: string;
    duration_sec: number;
    availability: 'available' | 'unavailable' | 'unknown'
}
export type MusicClip = {
    id: string;
    track_id: string;
    start_ms: number;
    end_ms: number;
    label: string | null
}