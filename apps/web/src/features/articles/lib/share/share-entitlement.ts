import { getCapabilities } from '@/lib/entitlements'

/**
 * ฟีเจอร์ Plus ของการแชร์บทความ — feature key อยู่ใน lib/entitlements/catalog.ts และตาราง public.features
 *   share.custom_bg · share.noncontiguous · share.layouts · share.hd · share.presets
 * ตั้ง SHARE_PLUS_OPEN=1 ใน env เพื่อเปิดให้ทุกคนใช้ตอนทดสอบ
 */
export type ShareFeature = 'share.custom_bg' | 'share.noncontiguous' | 'share.layouts' | 'share.hd' | 'share.presets'
export type ShareEntitlements = { customBg: boolean; multi: boolean; layouts: boolean; hd: boolean; presets: boolean }

const OPEN = () => process.env.NODE_ENV !== 'production' && (process.env.SHARE_PLUS_OPEN === '1' || process.env.SHARE_CUSTOM_BG_OPEN === '1')

export const NO_PLUS: ShareEntitlements = { customBg: false, multi: false, layouts: false, hd: false, presets: false }

/** สิทธิ์จริงจาก lib/entitlements (my_entitlements ใน DB; React.cache = หนึ่ง round trip ต่อ request; ล้มเหลว = ไม่ได้สิทธิ์) */
export async function getShareEntitlements(): Promise<ShareEntitlements> {
    if (OPEN()) return { customBg: true, multi: true, layouts: true, hd: true, presets: true }
    const c = await getCapabilities(['share.custom_bg', 'share.noncontiguous', 'share.layouts', 'share.hd', 'share.presets'] as const)
    return { customBg: c['share.custom_bg'], multi: c['share.noncontiguous'], layouts: c['share.layouts'], hd: c['share.hd'], presets: c['share.presets'] }
}

export async function canUseCustomBg(): Promise<boolean> {
    return (await getShareEntitlements()).customBg
}
