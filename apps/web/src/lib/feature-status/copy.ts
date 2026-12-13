import type { Locale } from '@/lib/i18n'
import type { NotLive, SiteSwitch } from './catalog'

const C = {
    th: {
        soonTitle: 'เร็วๆ นี้', soonBody: 'ฟีเจอร์นี้กำลังพัฒนา ยังไม่เปิดให้ใช้งาน',
        offTitle: 'ปิดปรับปรุงชั่วคราว', offBody: 'เรากำลังแก้ไขบางอย่าง จะกลับมาใช้ได้เร็วๆ นี้',
        soonShort: 'เร็วๆ นี้', offShort: 'ปิดชั่วคราว', home: 'กลับหน้าแรก',
        error: 'ฟีเจอร์นี้ปิดปรับปรุงชั่วคราว ลองใหม่ภายหลัง',
    },
    en: {
        soonTitle: 'Coming soon', soonBody: 'This feature is still in the works and is not available yet.',
        offTitle: 'Temporarily unavailable', offBody: 'We are fixing something. It will be back soon.',
        soonShort: 'Coming soon', offShort: 'Paused', home: 'Back to home',
        error: 'This feature is temporarily unavailable. Please try again later.',
    },
} satisfies Record<Locale, Record<string, string>>

export const statusCopy = (l: Locale) => C[l]
export const shortLabel = (l: Locale, s: NotLive) => (s === 'off' ? C[l].offShort : C[l].soonShort)

export const SWITCH_NAMES: Record<SiteSwitch, Record<Locale, string>> = {
    'auth.signup': { th: 'สมัครสมาชิก', en: 'Sign-up' },
    'article.write': { th: 'เขียนบทความ', en: 'Writing' },
    'article.publish': { th: 'เผยแพร่บทความ', en: 'Publishing' },
    'engage.like': { th: 'ไลก์', en: 'Likes' },
    'engage.save': { th: 'บันทึกบทความ', en: 'Saves' },
    'engage.follow': { th: 'ติดตาม', en: 'Follow' },
    'report.submit': { th: 'รายงานเนื้อหา', en: 'Reports' },
    'music.suggest': { th: 'เสนอเพลง', en: 'Song suggestions' },
    'share.link': { th: 'ลิงก์แชร์', en: 'Share links' },
}
