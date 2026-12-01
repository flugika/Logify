import type { ReactNode } from 'react'

/** ไอคอนเส้น 1.8 ชุดเดียวของระบบ Plus (ไม่มี hook ใช้ได้ทั้ง server/client) */
const PATHS = {
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" />,
  check: <path d="m5 12.5 4.5 4.5L19 7" />,
  minus: <path d="M6 12h12" />,
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></>,
  shield: <><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></>,
  repeat: <><path d="M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4" /><path d="M5 3v4h4M19 21v-4h-4" /></>,
  card: <><rect x="2.5" y="5" width="19" height="14" rx="3" /><path d="M2.5 10h19M6.5 15h4" /></>,
  qr: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><path d="M14 14h2.5v2.5H14zM19 14h1.5M14 19.5h6.5M18.5 17v2.5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  alert: <><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 10v4.5M12 17.5h.01" /></>,
  pen: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7.5" r="1" /><circle cx="15" cy="7.5" r="1" /></>,
  chart: <path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />,
  share: <><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4" /></>,
  calendar: <><rect x="3" y="4.5" width="18" height="16" rx="3" /><path d="M3 9.5h18M8 3v3M16 3v3" /><circle cx="16" cy="15.5" r="2.6" /><path d="M16 14.3v1.3l.9.5" /></>,
  layers: <><path d="M12 3 3 8l9 5 9-5-9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />,
  workspace: <><rect x="3" y="3.5" width="18" height="17" rx="3" /><path d="M3 9h18M9 9v11.5" /></>,
  type: <><path d="M3 19 9 5l6 14M5.5 14h7" /><path d="m14.5 19 3-7 3 7M15.7 17h3.6" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-8 9" /></>,
  ranges: <><rect x="3" y="4" width="18" height="4" rx="2" /><rect x="3" y="16" width="18" height="4" rx="2" /><path d="M8 12h8" strokeDasharray="1 3" /></>,
  grid: <><rect x="3" y="3.5" width="8" height="8" rx="2" /><rect x="13" y="3.5" width="8" height="5" rx="2" /><rect x="13" y="11" width="8" height="9.5" rx="2" /><rect x="3" y="14" width="8" height="6.5" rx="2" /></>,
  sparkles: <><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" /></>,
  bookmarkPlus: <><path d="M6 4h12v17l-6-4-6 4V4Z" /><path d="M12 8v4M10 10h4" /></>,
} as const satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export function PlusIcon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {PATHS[name]}
    </svg>
  )
}
