import type { Locale } from '@/lib/i18n'
import type { T } from '@/lib/i18n/t'

export type Role = 'guest' | 'user' | 'moderator' | 'admin'
/** สีประจำรายการในเมนูกลุ่ม (อิง token --c-* ใน globals.css) */
export type Tone = 'accent' | 'teal' | 'indigo' | 'wine' | 'olive' | 'plum'
export type GroupId = 'manage'

type NavItem = {
    id: string
    where: 'bar' | 'menu'
    show?: Role[]                       // ไม่ใส่ = ทุกคนเห็น
    primary?: boolean                   // ปุ่มเด่น สีเต็ม
    /** ใส่ group = ไม่โชว์บนแถบตรงๆ แต่ไปอยู่ใน dropdown ของกลุ่มนั้น (ตัวกลุ่มโผล่ตรงตำแหน่งของรายการแรก) */
    group?: GroupId
    icon?: 'flag' | 'chat' | 'music' | 'users'
    tone?: Tone
    /** คำอธิบายบรรทัดเดียวใต้ชื่อใน dropdown */
    desc?: (l: Locale) => string
    href: (l: Locale, role: Role) => string
    label: (t: T) => string
}

const STAFF: Role[] = ['moderator', 'admin']
const th = (l: Locale) => l === 'th'

/** ชื่อกลุ่ม: ถ้ามีหน้าใหม่ในกลุ่มเดียวกัน แค่เพิ่มรายการใน NAV พร้อม group: 'manage' */
const GROUPS: Record<GroupId, (l: Locale) => string> = {
    manage: (l) => (th(l) ? 'จัดการ' : 'Manage'),
}

export const NAV: NavItem[] = [
    {
        id: 'music', where: 'bar',
        href: (l, r) => (STAFF.includes(r) ? `/${l}/admin/music` : `/${l}/music`),
        label: (t) => t.music.title
    },
    // เฉพาะทีมงาน: รวมอยู่ใน dropdown "จัดการ"
    {
        id: 'reports', where: 'bar', show: STAFF, group: 'manage', icon: 'flag', tone: 'wine',
        desc: (l) => (th(l) ? 'ตรวจบทความที่ถูกรีพอร์ต' : 'Review reported articles'),
        href: (l) => `/${l}/admin/reports`,
        label: (t) => t.reportsAdmin.nav
    },
    {
        id: 'support', where: 'bar', show: STAFF, group: 'manage', icon: 'chat', tone: 'indigo',
        desc: (l) => (th(l) ? 'อ่านและตอบข้อความจากผู้ใช้' : 'Read and answer user messages'),
        href: (l) => `/${l}/admin/support`,
        label: (t) => t.supportAdmin.nav
    },
    // admin เท่านั้น: เปิด/ปิดฟีเจอร์ (feature_status)
    {
        id: 'features', where: 'bar', show: ['admin'], group: 'manage', icon: 'flag', tone: 'teal',
        desc: (l) => (th(l) ? 'เปิด/ปิดฟีเจอร์ของเว็บและ Plus' : 'Turn site and Plus features on or off'),
        href: (l) => `/${l}/admin/features`,
        label: () => 'Features'
    },
    {
        id: 'write', where: 'bar', primary: true,
        href: (l) => `/${l}/write`, label: (t) => t.write
    },
    // ตัวอย่างหน้าใหม่ในกลุ่มเดียวกัน (admin เท่านั้น):
    // { id: 'users', where: 'bar', show: ['admin'], group: 'manage', icon: 'users', tone: 'teal',
    //   desc: (l) => (th(l) ? 'จัดการบัญชีผู้ใช้' : 'Manage accounts'),
    //   href: (l) => `/${l}/admin/users`, label: (t) => t.admin.users },
]

export type BarItem = {
    id: string
    href: string
    label: string
    primary: boolean
    group?: GroupId
    groupLabel?: string
    icon?: string
    tone?: Tone
    desc?: string
}

export function navFor(role: Role, locale: Locale, t: T, where: 'bar' | 'menu'): BarItem[] {
    return NAV.filter((i) => i.where === where && (!i.show || i.show.includes(role)))
        .map((i) => ({
            id: i.id, href: i.href(locale, role), label: i.label(t), primary: !!i.primary,
            group: i.group, groupLabel: i.group ? GROUPS[i.group](locale) : undefined,
            icon: i.icon, tone: i.tone, desc: i.desc?.(locale),
        }))
}

/** ข้อความเล็กๆ ของ dropdown (ถ้าอยากย้ายไป i18n ภายหลัง แก้ที่นี่ที่เดียว) */
export function navStrings(locale: Locale) {
    return th(locale)
        ? { waiting: 'รอตรวจ', clear: 'ไม่มีงานค้าง' }
        : { waiting: 'waiting', clear: 'All clear' }
}
