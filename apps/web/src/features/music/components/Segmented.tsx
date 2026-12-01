'use client'
// วางที่ src/features/music/components/Segmented.tsx
// แท็บแบบ WAI-ARIA (ย้ายมาจาก MusicAdmin.tsx): roving tabindex + ลูกศรซ้าย/ขวา + Home/End + aria-controls
// ผู้ใช้ต้องมี element ที่ id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${value}`} เอง
import { useRef, type KeyboardEvent, type ReactNode } from 'react'

export function Segmented<V extends string>({ id, label, value, onChange, items, className = '' }: {
  id: string; label: string; value: V; onChange: (v: V) => void
  items: { v: V; label: ReactNode }[]; className?: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent, i: number) => {
    const n = items.length
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (to < 0) return
    e.preventDefault()
    refs.current[to]?.focus()
    onChange(items[to].v)
  }
  return (
    <div role="tablist" aria-label={label}
      className={`grid gap-0.5 rounded-full bg-text/10 p-0.5 text-sm ${className}`}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      {items.map((it, i) => {
        const on = value === it.v
        return (
          <button key={it.v} ref={(el) => { refs.current[i] = el }} type="button" role="tab" id={`${id}-tab-${it.v}`}
            aria-selected={on} aria-controls={`${id}-panel`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(it.v)} onKeyDown={(e) => onKey(e, i)}
            className={`min-h-[2.75rem] whitespace-nowrap rounded-full px-3 py-2 transition-colors active:scale-95 focus-visible:rounded-full sm:min-h-0 ${on ? 'bg-primary font-medium text-primary-fg shadow-sm hover:bg-[rgb(var(--primary-hover))] hover:shadow-md' : 'text-text/70 hover:bg-text/10 hover:text-text'}`}>
            {it.label}
          </button>
        )
      })}
    </div>
  )
}
