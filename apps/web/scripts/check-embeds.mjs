// pnpm embeds       → check only tracks that were never checked (last_checked_at is null)
// pnpm embeds:all   → re-check every approved track
// Uses the service-role key: run it on your own machine only
import { createClient } from '@supabase/supabase-js'

const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, YOUTUBE_API_KEY: ytKey } = process.env
const missing = Object.entries({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, YOUTUBE_API_KEY: ytKey })
    .filter(([, v]) => !v).map(([k]) => k)
if (missing.length) {
    console.error(`Missing env: ${missing.join(', ')}`)
    process.exit(1)
}

const all = process.argv.includes('--all')
const sb = createClient(url, key, { auth: { persistSession: false } })

let q = sb
    .from('music_tracks')
    .select('id, title, provider_track_id, embeddable, availability')
    .eq('status', 'approved')
    .order('created_at')
    .limit(5000)
if (!all) q = q.is('last_checked_at', null)

const { data: tracks, error } = await q
if (error) throw error
if (!tracks.length) {
    console.log(all ? 'No tracks' : 'No new tracks that were never checked (use pnpm embeds:all to re-check everything)')
    process.exit(0)
}

let bad = 0
let changed = 0

for (let i = 0; i < tracks.length; i += 50) {
    const batch = tracks.slice(i, i + 50)

    const api = new URL('https://www.googleapis.com/youtube/v3/videos')
    api.search = new URLSearchParams({
        part: 'status',
        id: batch.map((t) => t.provider_track_id).join(','),
        key: ytKey,
    }).toString()

    const res = await fetch(api)
    if (!res.ok) throw new Error(`YouTube API ${res.status}: ${await res.text()}`)
    const status = new Map((await res.json()).items.map((it) => [it.id, it.status]))

    for (const t of batch) {
        const st = status.get(t.provider_track_id) // missing from the response = deleted or private
        const embeddable = st?.embeddable === true
        const availability = st && st.privacyStatus !== 'private' ? 'available' : 'unavailable'
        const ok = embeddable && availability === 'available'

        const { error: e } = await sb
            .from('music_tracks')
            .update({ embeddable, availability, last_checked_at: new Date().toISOString() })
            .eq('id', t.id)
        if (e) throw e

        if (!ok) bad++
        if (!ok || embeddable !== t.embeddable || availability !== t.availability) {
            changed++
            console.log(`${ok ? 'OK ' : 'BAD'} ${t.title} (${t.provider_track_id}) embeddable=${embeddable} availability=${availability}`)
        }
    }
}

console.log(`Checked ${tracks.length} tracks | unusable ${bad} | changed ${changed}`)
