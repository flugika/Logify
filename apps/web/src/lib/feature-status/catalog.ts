// บริสุทธิ์ (ห้าม import server-only): ใช้ได้ทั้ง middleware, server, client
export const SITE_SWITCHES = [
    'auth.signup', 'article.write', 'article.publish',
    'engage.like', 'engage.save', 'engage.follow',
    'report.submit', 'music.suggest', 'share.link',
] as const
export type SiteSwitch = (typeof SITE_SWITCHES)[number]

export const STATUSES = ['live', 'coming_soon', 'off'] as const
export type Status = (typeof STATUSES)[number]
export type NotLive = Exclude<Status, 'live'>
export type StatusMap = Record<string, NotLive>

export const isSiteSwitch = (k: string): k is SiteSwitch => (SITE_SWITCHES as readonly string[]).includes(k)

/** 'feature_disabled:<key>' (จาก trg_feature_guard) -> key */
export function disabledKeyFromDbError(message?: string): string | null {
    return message?.match(/feature_disabled:([a-z0-9_.]+)/)?.[1] ?? null
}
