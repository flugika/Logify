import type { Locale } from '@/lib/i18n'

export const legalDict = {
    th: {
        title: 'ข้อกำหนดและความเป็นส่วนตัว',
        tabs: 'เอกสาร',
        terms: 'ข้อกำหนดการใช้งาน', privacy: 'ความเป็นส่วนตัว',
        gateHint: 'เลื่อนอ่านให้จบทั้งสองหัวข้อก่อนกดยอมรับ',
        progress: (n: number) => `อ่านแล้ว ${n} จาก 2 หัวข้อ`,
        allRead: 'อ่านครบทั้งสองหัวข้อแล้ว',
        accept: 'ยอมรับ', cancel: 'ยังไม่ยอมรับ', close: 'ปิด',
        version: (v: string) => `เวอร์ชัน ${v}`,
        // ข้อความเช็กบ็อกซ์: pre + [ข้อกำหนด] + mid + [ความเป็นส่วนตัว] + post
        pre: 'ฉันยอมรับ', mid: ' และ ', post: '',
        termsLink: 'ข้อกำหนดการใช้งาน', privacyLink: 'นโยบายความเป็นส่วนตัว',
    },
    en: {
        title: 'Terms and privacy',
        tabs: 'Documents',
        terms: 'Terms of use', privacy: 'Privacy',
        gateHint: 'Scroll through both documents to the end before accepting',
        progress: (n: number) => `${n} of 2 documents read`,
        allRead: 'Both documents read',
        accept: 'Accept', cancel: 'Not yet', close: 'Close',
        version: (v: string) => `Version ${v}`,
        pre: 'I accept the ', mid: ' and ', post: '',
        termsLink: 'Terms of Use', privacyLink: 'Privacy Policy',
    },
} as const

export type LegalT = (typeof legalDict)[Locale]
export const getLegalDict = (l: Locale): LegalT => legalDict[l]