import type { ReactNode } from 'react'

const paths = {
    share: <><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4" /></>,
    heart: <path d="M12 20.5s-8-4.9-9.6-10A5.4 5.4 0 0 1 12 6.2a5.4 5.4 0 0 1 9.6 4.3c-1.6 5.1-9.6 10-9.6 10z" />,
    bookmark: <path d="M6.5 3.5h11v17.5L12 17l-5.5 4z" />,
    flag: <path d="M5 21V4M5 4h12l-2.5 4L17 12H5" />,
    play: <path d="M8 5l11 7-11 7z" />,
    music: <><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></>,
    back: <path d="M15 5l-7 7 7 7" />,
    close: <path d="M6 6l12 12M18 6L6 18" />,
    // เพิ่มใหม่ (auth + toast)
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>,
    eyeOff: <><path d="M3 3l18 18" /><path d="M6.5 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.7 0 3.2-.4 4.5-1M10 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    alert: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5v.01" /></>,
    info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>,
    // เพิ่มใหม่ (แชร์การ์ด)
    download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof paths

export function Icon({ name, filled = false, size = 20 }: { name: IconName; filled?: boolean; size?: number }) {
    return (
        <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
    )
}
