'use client'
import type { ReactNode } from 'react'
import type { ErrorKind } from '@/features/errors/types'
import type { Tone } from '../lib/format'

/* หน้าต่างและแท็กของ monitor (สไตล์อยู่ใน monitor.css: .mon-win / .mon-tag / .mon-live) */

export function TermWindow({ title, right, children, className = '' }: {
  title: string; right?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <section className={`mon-win ${className}`}>
      <header className="mon-bar">
        <span className="mon-dots" aria-hidden><i /><i /><i /></span>
        <h3 className="mon-title">{title}</h3>
        {right && <div className="mon-right">{right}</div>}
      </header>
      {children}
    </section>
  )
}

export const Tag = ({ tone = 'mute', children, title }: { tone?: Tone | 'mag'; children: ReactNode; title?: string }) => (
  <span className="mon-tag" data-tone={tone} title={title}>{children}</span>
)

export const LiveDot = ({ on }: { on: boolean }) => <span className="mon-live" data-on={on || undefined} aria-hidden />

const KIND: Record<ErrorKind, { tag: string; tone: Tone | 'mag' }> = {
  server: { tag: 'SRV', tone: 'err' },
  api: { tag: 'API', tone: 'warn' },
  action: { tag: 'ACT', tone: 'mag' },
  client: { tag: 'CLI', tone: 'info' },
}
export const KindTag = ({ kind, title }: { kind: ErrorKind; title?: string }) => <Tag tone={KIND[kind].tone} title={title}>{KIND[kind].tag}</Tag>

/** ตัวสลับมุมมองแบบ terminal: `$ logs` (ปุ่มสลับ aria-pressed, ลูกศรซ้ายขวาเลื่อนได้) */
export function TermTabs<V extends string>({ id, label, value, onChange, items }: {
  id: string; label: string; value: V; onChange: (v: V) => void
  items: { v: V; label: string; title?: string; badge?: ReactNode }[]
}) {
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = items.length
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : -1
    if (to < 0) return
    e.preventDefault()
    onChange(items[to].v)
    document.getElementById(`${id}-${items[to].v}`)?.focus()
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {items.map((it, i) => (
        <button key={it.v} id={`${id}-${it.v}`} type="button" aria-pressed={value === it.v} title={it.title}
          onClick={() => onChange(it.v)} onKeyDown={(e) => onKey(e, i)} className="ad-chip font-mono">
          <span aria-hidden className="text-[rgb(var(--c-teal))]">$</span>{it.label}{it.badge}
        </button>
      ))}
    </div>
  )
}
