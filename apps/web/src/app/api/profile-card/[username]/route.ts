import type { NextRequest } from 'next/server'
import { renderShareCard, isCardKind } from '@/features/profile/lib/share-card'
import { rateHit } from '@/features/articles/lib/share/share-actor'
import type { Locale } from '@/lib/i18n'

// อยู่ใต้ api/ ซึ่ง middleware ข้ามอยู่แล้ว จึงไม่โดน locale redirect
export async function GET(req: NextRequest, { params }: { params: Promise<{ username: string }> }) {
    const { username } = await params
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return new Response('Not found', { status: 404 })

    const sp = req.nextUrl.searchParams
    const k = sp.get('kind')
    const kind = isCardKind(k) ? k : 'square'
    const locale: Locale = sp.get('locale') === 'en' ? 'en' : 'th'

    // กัน spam: satori กิน CPU และ query แปลกๆ (?n=random) ข้าม CDN cache ได้
    const wait = await rateHit(sp.get('dl') === '1' ? 'download' : kind === 'og' ? 'og' : 'preview')
    if (wait) return new Response('rate_limited', { status: 429, headers: { 'Retry-After': String(wait), 'Cache-Control': 'no-store' } })

    const img = await renderShareCard(username, locale, kind)
    if (!img) return new Response('Not found', { status: 404 })

    if (sp.get('dl') === '1') {
        const h = new Headers(img.headers)
        h.set('Content-Disposition', `attachment; filename="logify-${username}-${kind}.png"`)
        return new Response(img.body, { headers: h })
    }
    return img
}