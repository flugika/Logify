'use client'
import { useEffect, useState } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'

const GOALS = [0, 300, 500, 1000, 2000]
const KEY = 'logify:word-goal'

/** ตัวนับคำ + เป้าหมายคำ: กดเพื่อสลับเป้า (ปิด/300/500/1000/2000) จำค่าไว้ในเครื่อง */
export function WritingGoal({ words, locale, labels }: { words: number; locale: string; labels: { unit: string; tip: string } }) {
  const [goal, setGoal] = useState(0)
  useEffect(() => {
    try { const v = Number(localStorage.getItem(KEY)); if (GOALS.includes(v)) setGoal(v) } catch { /* ignore */ }
  }, [])
  const cycle = () => {
    const next = GOALS[(GOALS.indexOf(goal) + 1) % GOALS.length]
    setGoal(next)
    try { localStorage.setItem(KEY, String(next)) } catch { /* ignore */ }
  }
  const fmt = (n: number) => n.toLocaleString(locale === 'th' ? 'th-TH' : 'en-US')
  const p = goal ? Math.min(1, words / goal) : 0
  const done = goal > 0 && words >= goal
  const r = 7, circ = 2 * Math.PI * r
  const label = goal ? `${fmt(words)}/${fmt(goal)} ${labels.unit}` : `${fmt(words)} ${labels.unit}`
  return (
    <Tooltip content={labels.tip} side="top" className="hidden shrink-0 sm:inline-flex">
      <button type="button" onClick={cycle} aria-label={label}
        className="inline-flex touch-manipulation items-center gap-1.5 rounded-full px-2 py-1 text-xs tabular-nums text-text/70 transition-colors hover:bg-text/10 hover:text-text">
        {goal > 0 && (
          <svg viewBox="0 0 20 20" width="18" height="18" className="-rotate-90" aria-hidden="true">
            <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeOpacity=".18" strokeWidth="2.5" />
            <circle cx="10" cy="10" r={r} fill="none" strokeWidth="2.5" strokeLinecap="round"
              stroke={done ? 'rgb(var(--c-moss))' : 'rgb(var(--c-accent))'} strokeDasharray={circ} strokeDashoffset={circ * (1 - p)}
              className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none" />
          </svg>
        )}
        <span className={done ? 'font-semibold c-moss' : ''}>{label}{done ? ' ✓' : ''}</span>
      </button>
    </Tooltip>
  )
}