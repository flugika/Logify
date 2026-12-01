const ID = /^[\w-]{11}$/

export function parseYouTubeId(input: string): string | null {
  try {
    const u = new URL(input.trim())
    if (u.hostname === 'youtu.be') return ID.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null
    if (u.hostname.endsWith('youtube.com')) {
      const v = u.searchParams.get('v') ?? u.pathname.split('/').pop() ?? ''
      return ID.test(v) ? v : null
    }
  } catch {}
  return null
}

export function embedUrl(id: string, startMs: number, endMs: number, autoplay: boolean) {
  const q = new URLSearchParams({
    start: String(Math.floor(startMs / 1000)), end: String(Math.ceil(endMs / 1000)),
    autoplay: autoplay ? '1' : '0', playsinline: '1', rel: '0', modestbranding: '1',
  })
  return `https://www.youtube.com/embed/${id}?${q}`
}
