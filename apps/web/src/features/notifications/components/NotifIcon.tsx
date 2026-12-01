import type { IconName, Tone } from '../lib/registry'

const P: Record<IconName, string> = {
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7.5 8c.9-3.6 3.9-5.4 7.5-5.4s6.6 1.8 7.5 5.4',
  music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3Zm10-2a3 3 0 1 1-3-3 3 3 0 0 1 3 3Z',
  flag: 'M5 21V4m0 0h11l-1.5 4L16 12H5',
  'eye-off': 'M3 3l18 18M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4.5 9.5 6a15 15 0 0 1-2.6 3.1M6.1 6.9C4 8.4 2.6 10.6 2.5 12c1 1.5 4.5 6 9.5 6a9.6 9.6 0 0 0 3.2-.6',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  star: 'm12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z',
  card: 'M3 6h18v12H3V6Zm0 4h18',
  queue: 'M4 6h16M4 12h16M4 18h10',
}

/* ชิปไอคอนทึบ + gradient + เรืองแสงเบา ๆ อ่านชัดทั้งธีมมืดและสว่าง (เขียน class เต็มให้ Tailwind เก็บ) */
export const TONE_CLS: Record<Tone, string> = {
  accent:  'bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-[0_8px_18px_-8px_rgb(139_92_246/.9)]',
  info:    'bg-gradient-to-br from-sky-400 to-blue-600 shadow-[0_8px_18px_-8px_rgb(14_165_233/.9)]',
  success: 'bg-gradient-to-br from-emerald-400 to-teal-600 shadow-[0_8px_18px_-8px_rgb(16_185_129/.9)]',
  warning: 'bg-gradient-to-br from-amber-400 to-orange-600 shadow-[0_8px_18px_-8px_rgb(245_158_11/.9)]',
  danger:  'bg-gradient-to-br from-rose-500 to-pink-600 shadow-[0_8px_18px_-8px_rgb(244_63_94/.9)]',
}

/** radius ตามกฎ outer = inner + gap: รายการ 20px − padding 8px = ชิป 12px (ส่งค่าอื่นมาได้ถ้าวางในกรอบอื่น) */
export function NotifIcon({ name, tone = 'accent', size = 36, radius = 12 }: { name: IconName; tone?: Tone; size?: number; radius?: number }) {
  return (
    <span aria-hidden className={`relative grid shrink-0 place-items-center text-white ring-1 ring-white/25 ${TONE_CLS[tone]}`} style={{ width: size, height: size, borderRadius: radius }}>
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-b from-white/30 to-transparent" />
      <svg viewBox="0 0 24 24" width={size * 0.52} height={size * 0.52} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="relative">
        <path d={P[name]} />
      </svg>
    </span>
  )
}
