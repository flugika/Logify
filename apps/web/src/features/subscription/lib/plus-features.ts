import type { FeatureKey } from '@/lib/entitlements/catalog'
import type { IconName } from '../components/PlusIcons'

/** ค่าของฟีเจอร์ในแพ็กเกจหนึ่ง (อ่านจาก plan_features) */
export type Cell = { enabled: boolean; value: number | null }
export type PlanMatrix = Partial<Record<FeatureKey, { free: Cell; plus: Cell }>>

export type GroupId = 'write' | 'identity' | 'insight' | 'share'

/** จัดฟีเจอร์เป็นกลุ่มที่คนเข้าใจง่าย + ไอคอนประจำกลุ่ม/ประจำฟีเจอร์ (Record บังคับให้ครบทุก key ถ้าเพิ่มฟีเจอร์ใหม่ใน catalog TypeScript จะเตือน) */
export const FEATURE_GROUPS: { id: GroupId; icon: IconName; keys: FeatureKey[] }[] = [
  { id: 'write', icon: 'pen', keys: ['article.schedule', 'article.series', 'collection.max_count', 'workspace.max_count'] },
  { id: 'identity', icon: 'palette', keys: ['profile.customize', 'typography.premium'] },
  { id: 'insight', icon: 'chart', keys: ['analytics.access'] },
  { id: 'share', icon: 'share', keys: ['share.custom_bg', 'share.noncontiguous', 'share.layouts', 'share.hd', 'share.presets'] },
]

export const FEATURE_ICON: Record<FeatureKey, IconName> = {
  'article.schedule': 'calendar',
  'article.series': 'layers',
  'collection.max_count': 'folder',
  'workspace.max_count': 'workspace',
  'profile.customize': 'palette',
  'typography.premium': 'type',
  'analytics.access': 'chart',
  'share.custom_bg': 'image',
  'share.noncontiguous': 'ranges',
  'share.layouts': 'grid',
  'share.hd': 'sparkles',
  'share.presets': 'bookmarkPlus',
    'notify.digest_stats': 'chart',
}

/** สามฟีเจอร์เด่นที่โชว์เป็นชิปใต้พาดหัว */
export const HIGHLIGHTS: FeatureKey[] = ['article.schedule', 'analytics.access', 'share.layouts']
