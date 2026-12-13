// apps/web/src/lib/entitlements/entitlements.ts
// ข้อความ (th/en) ของระบบสิทธิ์ แยกไฟล์ไว้เพื่อไม่ต้องแตะ dictionary เดิม ย้ายเข้า lib/i18n ทีหลังได้
import type { Locale } from '@/lib/i18n'
import type { FeatureKey } from '../../entitlements/catalog'

type FeatureText = { name: string; blurb: string }

const FEATURE_TEXT: Record<FeatureKey, Record<Locale, FeatureText>> = {
    'article.schedule': {
        th: { name: 'ตั้งเวลาเผยแพร่', blurb: 'กำหนดวันและเวลาให้บทความเผยแพร่เอง' },
        en: { name: 'Scheduled publishing', blurb: 'Pick a date and time for an article to go live on its own.' },
    },
    'article.series': {
        th: { name: 'ซีรีส์', blurb: 'จัดบทความหลายตอนให้อยู่ในซีรีส์เดียวกัน' },
        en: { name: 'Series', blurb: 'Group multi-part writing into a single series.' },
    },
    'collection.max_count': {
        th: { name: 'คอลเลกชัน', blurb: 'รวบรวมบทความเป็นชุดตามธีมที่คุณเลือก' },
        en: { name: 'Collections', blurb: 'Curate articles into themed sets.' },
    },
    'workspace.max_count': {
        th: { name: 'เวิร์กสเปซ', blurb: 'แยกพื้นที่ทำงานสำหรับโน้ตและงานที่ต้องทำ' },
        en: { name: 'Workspaces', blurb: 'Keep notes and to-dos in separate spaces.' },
    },
    'profile.customize': {
        th: { name: 'ปรับแต่งโปรไฟล์', blurb: 'ปรับสี เลย์เอาต์ และธีมของหน้าโปรไฟล์' },
        en: { name: 'Profile customization', blurb: 'Tune the colors, layout and theme of your profile.' },
    },
    'typography.premium': {
        th: { name: 'ฟอนต์พิเศษ', blurb: 'ชุดฟอนต์และการจับคู่ตัวอักษรเพิ่มเติม' },
        en: { name: 'Premium typography', blurb: 'Extra typefaces and font pairings.' },
    },
    'analytics.access': {
        th: { name: 'สถิติการอ่าน', blurb: 'ดูว่าบทความของคุณถูกอ่านอย่างไร' },
        en: { name: 'Reading analytics', blurb: 'See how your articles are being read.' },
    },
    'share.custom_bg': {
        th: { name: 'พื้นหลังการ์ดแชร์แบบกำหนดเอง', blurb: 'เลือกสี พาเลตต์ และจัดองค์ประกอบพื้นหลังของการ์ดแชร์เอง' },
        en: { name: 'Custom share-card backgrounds', blurb: 'Pick colors and palettes, and arrange the background of your share cards.' },
    },
    'share.noncontiguous': {
        th: { name: 'เลือกหลายช่วงในการ์ดแชร์', blurb: 'เลือกบรรทัดที่ไม่ติดกันมาไว้ในการ์ดใบเดียว' },
        en: { name: 'Multi-range share cards', blurb: 'Put lines that are not next to each other on one card.' },
    },
    'share.layouts': {
        th: { name: 'เลย์เอาต์การ์ดพิเศษ', blurb: 'Paper, Chat และ Polaroid' },
        en: { name: 'Premium card layouts', blurb: 'Paper, Chat and Polaroid.' },
    },
    'share.hd': {
        th: { name: 'ดาวน์โหลดการ์ด 2×', blurb: 'ไฟล์ความละเอียดสองเท่า คมสำหรับพิมพ์หรือขึ้นจอใหญ่' },
        en: { name: '2× card downloads', blurb: 'Double-resolution files, sharp for print or big screens.' },
    },
    'share.presets': {
        th: { name: 'สไตล์การ์ดของฉัน', blurb: 'บันทึกสไตล์การ์ดแชร์ที่ชอบไว้ใช้ซ้ำ' },
        en: { name: 'Saved card styles', blurb: 'Save a share-card look and reuse it.' },
    },
    'notify.digest_stats': {
        th: { name: 'สรุปยอดอ่านทางแจ้งเตือน', blurb: 'รับสรุปยอดวิวและคนอ่านจบของบทความเป็นการแจ้งเตือน' },
        en: { name: 'Reader stats digest', blurb: 'Get a summary of views and finished reads as a notification.' },
    },
}

const UI = {
    th: {
        lockedTitle: 'ฟีเจอร์นี้อยู่ใน Creator Plus',
        ctaUpgrade: 'ดูแพ็กเกจ',
        ctaSoon: 'เร็วๆ นี้',
        required: 'ฟีเจอร์นี้ต้องใช้ Creator Plus',
        limitReached: 'ถึงขีดจำกัดของแพ็กเกจปัจจุบันแล้ว',
        planTitle: 'แพ็กเกจของฉัน',
        currentPlan: 'แพ็กเกจปัจจุบัน',
        included: 'ใช้ได้',
        locked: 'ต้องใช้ Plus',
        unlimited: 'ไม่จำกัด',
        upTo: 'สูงสุด',
        none: 'ไม่มี',
    },
    en: {
        lockedTitle: 'This feature is part of Creator Plus',
        ctaUpgrade: 'See plans',
        ctaSoon: 'Coming soon',
        required: 'This feature requires Creator Plus',
        limitReached: 'You have reached the limit of your current plan',
        planTitle: 'My plan',
        currentPlan: 'Current plan',
        included: 'Included',
        locked: 'Plus only',
        unlimited: 'Unlimited',
        upTo: 'Up to',
        none: 'None',
    },
} satisfies Record<Locale, Record<string, string>>

export const uiCopy = (l: Locale) => UI[l]
export const featureCopy = (l: Locale, k: FeatureKey) => FEATURE_TEXT[k][l]

const PLAN_NAMES: Record<string, string> = { free: 'Free', creator_plus: 'Creator Plus', guest: 'Guest' }
export const planLabel = (key: string) => PLAN_NAMES[key] ?? key