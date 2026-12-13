// apps/web/src/lib/i18n/feature-status/admin.ts
// ข้อความ (th/en) ของหน้า Admin > Feature status ใช้กับ FeaturesAdmin.tsx
// ชื่อฟีเจอร์แต่ละตัวมาจาก lib/feature-status/copy.ts (SWITCH_NAMES) และ billing/entitlements.ts (featureCopy) ไม่ซ้ำที่นี่
import type { Locale } from '@/lib/i18n'

const D = {
    th: {
        title: 'สถานะฟีเจอร์', sub: 'เปิด–ปิดฟีเจอร์ได้ทันทีโดยไม่ต้อง deploy · ทุกการเปลี่ยนแปลงถูกบันทึกไว้ในประวัติทีมงาน',
        plus: 'Creator Plus', site: 'ฟีเจอร์ของเว็บ', reason: 'หมายเหตุ (ทีมงาน)', until: 'เปิดเองเมื่อ', save: 'บันทึก', saved: 'บันทึกแล้ว', err: 'ไม่สำเร็จ',
        saving: 'กำลังบันทึก', unsaved: 'ยังไม่บันทึก', all: 'ทั้งหมด', features: 'ฟีเจอร์', filterHint: 'กดเพื่อกรอง กดซ้ำเพื่อล้าง',
        liveDesc: 'ใช้งานปกติ', soonDesc: 'ยังไม่เปิดตัว', offDesc: 'ปิดชั่วคราว',
        addNote: 'เพิ่มหมายเหตุ', search: 'ค้นหาชื่อหรือ key', noResults: 'ไม่พบฟีเจอร์ที่ตรงกัน',
    },
    en: {
        title: 'Feature status', sub: 'Switch features on or off instantly, no deploy needed · every change is kept in the staff log',
        plus: 'Creator Plus', site: 'Site features', reason: 'Note (staff only)', until: 'Resume at', save: 'Save', saved: 'Saved', err: 'Failed',
        saving: 'Saving', unsaved: 'Unsaved', all: 'All', features: 'features', filterHint: 'Click to filter, click again to clear',
        liveDesc: 'normal', soonDesc: 'not shipped', offDesc: 'paused',
        addNote: 'Add note', search: 'Search name or key', noResults: 'No matching features',
    },
} satisfies Record<Locale, Record<string, string>>

export const getFeaturesAdminDict = (l: Locale) => D[l]
export type FeaturesAdminDict = ReturnType<typeof getFeaturesAdminDict>