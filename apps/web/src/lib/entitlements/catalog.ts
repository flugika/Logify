// apps/web/src/lib/entitlements/catalog.ts
// ไฟล์นี้ต้อง "บริสุทธิ์" (ห้าม import server-only) เพราะ middleware และ client component ใช้ type จากที่นี่

/**
 * แค็ตตาล็อก feature ฝั่งโค้ด ต้องตรงกับตาราง public.features
 * DB คือแหล่งความจริงว่า plan ไหนได้อะไร โค้ดมีไว้ให้ TypeScript กันพิมพ์ key ผิด
 * ห้ามเช็กชื่อ plan ตรงๆ (plan === 'creator_plus') ให้ถาม feature key เสมอ
 */
export const FEATURES = {
    'article.schedule': 'boolean',
    'article.series': 'boolean',
    'collection.max_count': 'limit',
    'workspace.max_count': 'limit',
    'profile.customize': 'boolean',
    'typography.premium': 'boolean',
    'analytics.access': 'boolean',
    'share.custom_bg': 'boolean',
    'share.noncontiguous': 'boolean',
    'share.layouts': 'boolean',
    'share.hd': 'boolean',
    'share.presets': 'boolean',
    'notify.digest_stats': 'boolean',
} as const

export type FeatureKey = keyof typeof FEATURES
export type LimitKey = {
    [K in FeatureKey]: (typeof FEATURES)[K] extends 'limit' ? K : never
}[FeatureKey]

export const isFeatureKey = (k: string): k is FeatureKey =>
    Object.prototype.hasOwnProperty.call(FEATURES, k)