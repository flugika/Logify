import type { Locale } from '@/lib/i18n'

/** ข้อความหน้าสถิติบทความ (ผู้เขียน) */
const DICT = {
    th: {
        open: 'สถิติบทความ', title: 'สถิติบทความ', close: 'ปิด', loading: 'กำลังโหลด…', error: 'โหลดสถิติไม่สำเร็จ',
        tabViews: 'การเข้าชม', tabShares: 'การแชร์',
        viewsLabel: 'ครั้งที่มีคนเปิดอ่าน', visitors: 'ผู้อ่านไม่ซ้ำ', finished: 'อ่านจบ', finishRate: 'อัตราอ่านจบ',
        avgTime: 'เวลาอ่านเฉลี่ย', sec: 'วิ', min: 'นาที', peak: 'วันที่คึกคักที่สุด',
        vsPrev: (p: number) => `${p > 0 ? '+' : ''}${p}% จากสัปดาห์ก่อน`,
        chartViews: '14 วันล่าสุด', today: 'วันนี้',
        noteViews: 'นับ 1 คนต่อวัน เปิดซ้ำวันเดียวกันไม่นับเพิ่ม และไม่นับตัวคุณเอง · "อ่านจบ" = เลื่อนถึงท้ายเรื่องและอ่านนานพอ',
        emptyViews: 'ยังไม่มีผู้อ่านที่นับได้ ระบบนับเมื่อมีคนอยู่หน้านี้ราว 5–15 วินาที',
        link: 'คัดลอกลิงก์', card_share: 'แชร์รูปการ์ด', download: 'ดาวน์โหลดการ์ด',
        events: 'ครั้ง', people: 'คน', total: 'รวม', chartShares: '14 วันล่าสุด',
        note: 'นับ 1 คนต่อ 1 การกระทำต่อวัน — กดซ้ำไม่นับเพิ่ม', empty: 'ยังไม่มีใครแชร์บทความนี้',
    },
    en: {
        open: 'Story stats', title: 'Story stats', close: 'Close', loading: 'Loading…', error: "Couldn't load stats",
        tabViews: 'Views', tabShares: 'Shares',
        viewsLabel: 'visits to this story', visitors: 'Unique readers', finished: 'Finished', finishRate: 'Finish rate',
        avgTime: 'Avg. read time', sec: 's', min: 'min', peak: 'Busiest day',
        vsPrev: (p: number) => `${p > 0 ? '+' : ''}${p}% vs. last week`,
        chartViews: 'Last 14 days', today: 'Today',
        noteViews: 'One person counts once per day; repeats and your own visits are ignored. "Finished" = reached the end and read long enough',
        emptyViews: 'No counted readers yet. A visit counts after someone stays 5–15 seconds',
        link: 'Link copies', card_share: 'Card shares', download: 'Card downloads',
        events: 'times', people: 'people', total: 'Total', chartShares: 'Last 14 days',
        note: 'One person counts once per action per day — repeats are ignored', empty: 'Nobody has shared this story yet',
    },
} as const

export type ShareStatsT = (typeof DICT)['th']
export const getShareStatsT = (locale: Locale | string): ShareStatsT => (locale === 'th' ? DICT.th : DICT.en) as ShareStatsT