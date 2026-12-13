import { safeSlice } from "@/lib/safe-cut"

export type SocialKind = 'website' | 'facebook' | 'instagram' | 'x'

// segment แรกของ path ที่ "ไม่ใช่" ชื่อโปรไฟล์ (เช่น /p/xxx, /intent/follow)
const NON_PROFILE: Record<Exclude<SocialKind, 'website'>, string[]> = {
    instagram: ['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'tv'],
    x: ['i', 'intent', 'share', 'home', 'search', 'hashtag', 'explore'],
    facebook: ['profile.php', 'people', 'pages', 'groups', 'sharer', 'sharer.php', 'share', 'watch', 'events', 'p', 'story.php', 'permalink.php'],
}

const decode = (s: string) => {
    try {
        return decodeURIComponent(s)
    } catch {
        return s
    }
}

const truncate = (s: string, max = 40) => (s.length > max ? `${safeSlice(s, max - 1)}…` : s)

/**
 * แปลงลิงก์โซเชียลเป็นข้อความอ่านง่าย
 *  instagram.com/chukitana/  → @chukitana
 *  x.com/chukitana?s=20      → @chukitana
 *  https://www.mysite.com/   → mysite.com
 * ถ้าดึงชื่อโปรไฟล์ไม่ได้ (เช่น ลิงก์โพสต์) จะแสดงชื่อโดเมนแทน
 */
export function socialHandle(kind: SocialKind, raw: string): string {
    let url: URL
    try {
        url = new URL(raw)
    } catch {
        return truncate(raw.replace(/^https?:\/\//i, '').replace(/\/+$/, ''))
    }

    const host = url.hostname.replace(/^www\./i, '')

    if (kind === 'website') {
        const path = decode(url.pathname).replace(/\/+$/, '')
        return truncate(path ? host + path : host)
    }

    const first = url.pathname.split('/').filter(Boolean).map(decode)[0]
    if (first && !NON_PROFILE[kind].includes(first.toLowerCase())) {
        return truncate(`@${first.replace(/^@/, '')}`)
    }
    return host
}