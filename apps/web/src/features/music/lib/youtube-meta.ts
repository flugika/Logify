import 'server-only'

export type YtMeta = {
  video_id: string
  title: string
  artist: string | null
  thumb_url: string
  duration_sec: number | null
  embeddable: boolean | null // null = ไม่ทราบ (ไม่มี API key)
}

const TIMEOUT_MS = 5000

// PT1H2M3S -> วินาที
function isoToSec(iso: string): number | null {
  const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso)
  if (!m) return null
  return (+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0)
}

async function requestMeta(id: string): Promise<YtMeta | null> {
  const key = process.env.YOUTUBE_API_KEY
  if (key) {
    const u = new URL('https://www.googleapis.com/youtube/v3/videos')
    u.search = new URLSearchParams({ part: 'snippet,contentDetails,status', id, key }).toString()
    const r = await fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) }) // security-audit-ignore: fixed host
    if (!r.ok) return null
    const item = (await r.json()).items?.[0]
    if (!item) return null
    const th = item.snippet.thumbnails ?? {}
    return {
      video_id: id,
      title: String(item.snippet.title).slice(0, 200),
      artist: item.snippet.channelTitle ? String(item.snippet.channelTitle).replace(/ - Topic$/, '').slice(0, 120) : null,
      thumb_url: (th.medium ?? th.high ?? th.default)?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      duration_sec: isoToSec(item.contentDetails?.duration ?? ''),
      embeddable: item.status?.embeddable ?? null,
    }
  }

  const r = await fetch( // security-audit-ignore: fixed host, id is URL-encoded
    `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`,
    { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) },
  )
  if (!r.ok) return null // 401/404 = วิดีโอส่วนตัว/ไม่มีอยู่/ห้ามฝัง
  const j = await r.json()
  return {
    video_id: id,
    title: String(j.title).slice(0, 200),
    artist: j.author_name ? String(j.author_name).slice(0, 120) : null,
    thumb_url: j.thumbnail_url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    duration_sec: null,
    embeddable: null,
  }
}

/** ดึง metadata ฝั่ง server เท่านั้น ห้ามเชื่อค่าจาก client
 *  - มี YOUTUBE_API_KEY: ได้ duration + embeddable ครบ (แนะนำ)
 *  - ไม่มี: ถอยไปใช้ oEmbed (ได้แค่ชื่อ/ช่อง/รูป)
 *  - timeout / เครือข่ายล่ม / ตอบกลับผิดรูป: คืน null */
export async function fetchYouTubeMeta(id: string): Promise<YtMeta | null> {
  try {
    return await requestMeta(id)
  } catch (e) {
    // ไม่ log error ทั้งก้อน กัน URL ที่มี API key หลุดลง log
    console.error('[youtube-meta]', e instanceof Error ? e.name : 'unknown')
    return null
  }
}