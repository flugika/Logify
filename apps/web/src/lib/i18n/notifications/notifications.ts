import type { Locale } from '@/lib/i18n'
import type { NotifItem, NotifType, StaffKind } from '@/features/notifications/lib/registry'

export const notificationsDict = {
    th: {
        title: 'การแจ้งเตือน',
        bell: 'การแจ้งเตือน',
        unreadN: (n: number) => `ยังไม่อ่าน ${n}`,
        tabAll: 'ทั้งหมด',
        tabUnread: 'ยังไม่อ่าน',
        markAll: 'อ่านทั้งหมด',
        viewAll: 'ดูทั้งหมด',
        refresh: 'รีเฟรช',
        refreshing: 'กำลังอัปเดต…',
        refreshed: 'อัปเดตแล้ว',
        loadMore: 'โหลดเพิ่ม',
        emptyAll: 'ยังไม่มีการแจ้งเตือน เมื่อมีคนถูกใจหรือติดตามคุณ จะขึ้นที่นี่',
        emptyUnread: 'อ่านครบแล้ว',
        someone: 'ผู้ใช้',
        now: 'เมื่อครู่',
        push: {
            title: 'แจ้งเตือนบนอุปกรณ์นี้',
            on: 'เปิดอยู่',
            off: 'ปิดอยู่',
            enable: 'เปิดการแจ้งเตือน',
            disable: 'ปิดการแจ้งเตือน',
            denied: 'เบราว์เซอร์บล็อกการแจ้งเตือนไว้ เปิดได้ที่การตั้งค่าของเว็บไซต์',
            unsupported: 'เบราว์เซอร์นี้ยังไม่รองรับ',
            ios: 'บน iPhone ต้องเพิ่ม Logify ไว้ที่หน้าจอโฮม (แชร์ → เพิ่มไปยังหน้าจอโฮม) ก่อนจึงจะเปิดได้',
        },
        prefs: { title: 'เลือกประเภทที่อยากรับ', inApp: 'ในแอป', push: 'Push' },
        staff: {
            title: 'คิวงาน',
            none: 'ไม่มีงานค้าง',
            pushTitle: 'Logify ทีมงาน',
            pushBody: (label: string, n: number, add: number) => `${label}: ${n} รายการ (เพิ่ม ${add})`,
            kinds: {
                music_pending: 'เพลงรอตรวจ',
                reports_open: 'รายงานใหม่',
                support_new: 'คำขอใหม่',
                articles_review: 'บทความรอตรวจ',
                payments_attention: 'ชำระเงินมีปัญหา',
                music_unavailable: 'เพลงเล่นไม่ได้',
                errors_new: 'Error กลุ่มใหม่',
            },
        },
        types: {
            like: 'มีคนถูกใจบทความ',
            follow: 'มีคนติดตาม',
            music_approved: 'เพลงที่เสนอผ่าน',
            music_rejected: 'เพลงที่เสนอไม่ผ่าน',
            report_resolved: 'ผลการตรวจรายงาน',
            article_hidden: 'บทความถูกซ่อน',
            support_update: 'ความคืบหน้าคำขอ',
            sub_activated: 'เปิดใช้แพ็กเกจ',
            sub_past_due: 'ชำระเงินไม่สำเร็จ',
        },
        ticket: {
            acknowledged: 'ทีมงานรับเรื่องแล้ว',
            in_progress: 'กำลังดำเนินการ',
            resolved: 'แก้ไขแล้ว',
            wontfix: 'ปิดเรื่อง',
        },
        line: {
            like: (who: string, title: string) => `${who} ถูกใจ ${title}`,
            follow: (who: string) => `${who} เริ่มติดตามคุณ`,
            music_approved: (title: string) => `เพลง ${title} ที่คุณเสนอผ่านการอนุมัติแล้ว`,
            music_rejected: (title: string) => `เพลง ${title} ที่คุณเสนอไม่ผ่านการพิจารณา`,
            report_resolved: 'ทีมงานตรวจรายงานของคุณแล้ว',
            article_hidden: (title: string) => `ทีมงานซ่อนบทความ ${title}`,
            support_update: (ref: string, status: string) => `คำขอ ${ref}: ${status}`,
            sub_activated: 'แพ็กเกจของคุณเปิดใช้งานแล้ว',
            sub_past_due: 'ชำระเงินไม่สำเร็จ โปรดตรวจสอบวิธีชำระเงิน',
            andOthers: (who: string, n: number) => `${who} และอีก ${n} คน`,
        },
    },
    en: {
        title: 'Notifications',
        bell: 'Notifications',
        unreadN: (n: number) => `${n} unread`,
        tabAll: 'All',
        tabUnread: 'Unread',
        markAll: 'Mark all as read',
        viewAll: 'View all',
        refresh: 'Refresh',
        refreshing: 'Updating…',
        refreshed: 'Updated',
        loadMore: 'Load more',
        emptyAll: 'Nothing yet. Likes and new followers will show up here.',
        emptyUnread: 'You’re all caught up',
        someone: 'Someone',
        now: 'Just now',
        push: {
            title: 'Notifications on this device',
            on: 'On',
            off: 'Off',
            enable: 'Turn on notifications',
            disable: 'Turn off notifications',
            denied: 'Your browser is blocking notifications. Allow them in the site settings.',
            unsupported: 'This browser doesn’t support push notifications',
            ios: 'On iPhone, add Logify to your Home Screen first (Share → Add to Home Screen).',
        },
        prefs: { title: 'Choose what you receive', inApp: 'In app', push: 'Push' },
        staff: {
            title: 'Work queue',
            none: 'Nothing waiting',
            pushTitle: 'Logify team',
            pushBody: (label: string, n: number, add: number) => `${label}: ${n} (+${add})`,
            kinds: {
                music_pending: 'Music to review',
                reports_open: 'New reports',
                support_new: 'New requests',
                articles_review: 'Articles to review',
                payments_attention: 'Payment issues',
                music_unavailable: 'Unplayable tracks',
                errors_new: 'New error groups',
            },
        },
        types: {
            like: 'Likes on your articles',
            follow: 'New followers',
            music_approved: 'Music suggestion approved',
            music_rejected: 'Music suggestion declined',
            report_resolved: 'Report reviewed',
            article_hidden: 'Article hidden',
            support_update: 'Support request updates',
            sub_activated: 'Plan activated',
            sub_past_due: 'Payment failed',
        },
        ticket: {
            acknowledged: 'Team received it',
            in_progress: 'In progress',
            resolved: 'Resolved',
            wontfix: 'Closed',
        },
        line: {
            like: (who: string, title: string) => `${who} liked ${title}`,
            follow: (who: string) => `${who} started following you`,
            music_approved: (title: string) => `Your music suggestion ${title} was approved`,
            music_rejected: (title: string) => `Your music suggestion ${title} wasn’t approved`,
            report_resolved: 'The team reviewed your report',
            article_hidden: (title: string) => `${title} was hidden by the team`,
            support_update: (ref: string, status: string) => `Request ${ref}: ${status}`,
            sub_activated: 'Your plan is now active',
            sub_past_due: 'Payment failed. Check your payment method.',
            andOthers: (who: string, n: number) => `${who} and ${n} other${n > 1 ? 's' : ''}`,
        },
    },
} as const

export type NotificationsT = (typeof notificationsDict)[Locale]
export const getNotificationsDict = (l: Locale): NotificationsT => notificationsDict[l]


/** ข้อความหนึ่งบรรทัดของแต่ละ noti (ใช้ทั้งใน UI และ push) */
export function describe(l: Locale, n: Pick<NotifItem, 'type' | 'count' | 'payload'> & { actorName?: string | null }): string {
    const c = getNotificationsDict(l)
    const L = c.line
    const others = Math.max(0, n.count - 1)
    const who0 = n.actorName || c.someone
    const who = others > 0 ? L.andOthers(who0, others) : who0
    const title = n.payload.title ? `“${n.payload.title}”` : ''
    switch (n.type) {
        case 'like': return L.like(who, title)
        case 'follow': return L.follow(who)
        case 'music_approved': return L.music_approved(title)
        case 'music_rejected': return L.music_rejected(title)
        case 'report_resolved': return L.report_resolved
        case 'article_hidden': return L.article_hidden(title)
        case 'support_update': return L.support_update(n.payload.ref ?? '', (c.ticket as Record<string, string>)[n.payload.status ?? ''] ?? '')
        case 'sub_activated': return L.sub_activated
        case 'sub_past_due': return L.sub_past_due
    }
}

export type { NotifType, StaffKind }
