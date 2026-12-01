// วางที่ src/lib/i18n/engagement/engagement.ts
import type { Locale } from '@/lib/i18n'

// ข้อความของ like / save / follow และปุ่มลบบทความ
// "ติดตาม / กำลังติดตาม" ใช้ของเดิมจาก getT (t.follow, t.followed) ไม่ซ้ำที่นี่
export const engagementDict = {
    th: {
        // ลบบทความ
        del: 'ลบบทความ',
        confirm: 'กดอีกครั้งเพื่อลบ',
        deleting: 'กำลังลบ…',
        failed: 'ลบไม่สำเร็จ ลองใหม่อีกครั้ง',
        // ใช้ร่วมกัน
        actFailed: 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง',
        slow: 'กดเร็วไปหน่อย รอสักครู่แล้วลองใหม่',
        goneArticle: 'ไม่พบบทความนี้แล้ว',
        goneWriter: 'ไม่พบนักเขียนคนนี้',
        // follow
        followingNow: (name: string) => `ติดตาม ${name} แล้ว`,
        unfollowedNow: (name: string) => `เลิกติดตาม ${name} แล้ว`,
        followAria: (name: string) => `ติดตาม ${name}`,
        unfollowAria: (name: string) => `เลิกติดตาม ${name}`,
        saved: 'บันทึกไว้แล้ว', unsaved: 'เอาออกจากที่บันทึกแล้ว',
    },
    en: {
        del: 'Delete article',
        confirm: 'Tap again to delete',
        deleting: 'Deleting…',
        failed: 'Could not delete. Try again.',
        actFailed: 'Something went wrong. Try again.',
        slow: 'Too fast. Wait a moment and try again.',
        goneArticle: 'This article is no longer available.',
        goneWriter: 'This writer is no longer available.',
        followingNow: (name: string) => `Following ${name}`,
        unfollowedNow: (name: string) => `Unfollowed ${name}`,
        followAria: (name: string) => `Follow ${name}`,
        unfollowAria: (name: string) => `Unfollow ${name}`,
        saved: 'Saved', unsaved: 'Removed from saved',
    },
} as const

export type EngagementT = (typeof engagementDict)[Locale]
export const getEngagementDict = (l: Locale): EngagementT => engagementDict[l]