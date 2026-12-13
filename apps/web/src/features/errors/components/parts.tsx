'use client'
import { useEffect, useRef, useState } from 'react'

/* UI เล็กๆ ของแท็บ Errors: ไอคอนเสริม (ที่ parts.tsx ของ reports ยังไม่มี), กราฟ 14 วัน, ปุ่มคัดลอก */

const ICON = {
  bug: 'M9 9h6v7a3 3 0 0 1-6 0V9zM9 9a3 3 0 0 1 6 0M4 13h3m10 0h3M5 7l3 2m11-2l-3 2M5 19l3-2m11 2l-3-2',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  ban: 'M5.6 5.6l12.8 12.8M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
} as const
export type EiKey = keyof typeof ICON

export const Ei = ({ n, size = 14, className = '' }: { n: EiKey; size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}><path d={ICON[n]} /></svg>
)

/**
 * กราฟแท่ง 14 วัน (เก่า -> ใหม่) · วันที่ไม่มีเหตุการณ์เป็นจุดเล็ก วันนี้เข้มสุด
 * ความสูงเทียบกับวันที่แย่สุดของกลุ่มนั้นเอง จึงเห็น "รูปทรง" ว่ากำลังพุ่งหรือซาลง ไม่ใช่ปริมาณสัมบูรณ์
 */
export function Spark({ data, label, open = true, width = 56, height = 20 }: {
  data: number[]; label: string; open?: boolean; width?: number; height?: number
}) {
  const n = data.length || 14
  const max = Math.max(1, ...data)
  const gap = 1
  const bw = (width - gap * (n - 1)) / n
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label={label}
      className={`shrink-0 ${open ? 'text-danger-text' : 'text-text/45'}`}>
      <title>{label}</title>
      {data.map((v, i) => {
        const h = v <= 0 ? 1.5 : Math.max(3, (v / max) * (height - 2))
        return (
          <rect key={i} x={i * (bw + gap)} y={height - h} width={bw} height={h} rx={Math.min(1, bw / 2)}
            fill="currentColor" opacity={v <= 0 ? 0.28 : i === n - 1 ? 1 : 0.7} />
        )
      })}
    </svg>
  )
}

/** ปุ่มคัดลอก: เปลี่ยนข้อความบนปุ่มเองและประกาศผ่าน aria-live */
export function CopyButton({ text, label, doneLabel, failLabel }: {
  text: string; label: string; doneLabel: string; failLabel: string
}) {
  const [st, setSt] = useState<'idle' | 'ok' | 'fail'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setSt('ok')
    } catch {
      setSt('fail')
    }
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setSt('idle'), 1800)
  }
  return (
    <button type="button" onClick={copy}
      className="inline-flex min-h-[2rem] items-center gap-1.5 rounded-full px-2.5 text-xs text-text/70 transition hover:bg-text/10 hover:text-text active:scale-95">
      <Ei n={st === 'ok' ? 'check' : 'copy'} size={13} />
      <span aria-live="polite">{st === 'ok' ? doneLabel : st === 'fail' ? failLabel : label}</span>
    </button>
  )
}
