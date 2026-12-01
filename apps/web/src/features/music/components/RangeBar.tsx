'use client'
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'

export const mmss = (ms: number) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// "m:ss" / "ss" / "m:ss.s" → ms (ไม่ถูกต้อง = null)
export const parseTime = (s: string) => {
  const m = s.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/)
  return m ? Math.round(((m[1] ? Number(m[1]) : 0) * 60 + Number(m[2])) * 1000) : null
}

/** ช่องพิมพ์เวลา: พิมพ์อิสระ แล้วยืนยันตอน Enter / ออกจากช่อง */
export function TimeField({ ms, onCommit, label }: { ms: number; onCommit: (ms: number) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null) { const v = parseTime(draft); if (v !== null) onCommit(v) }
    setDraft(null)
  }
  return (
    <input
      inputMode="text" autoComplete="off" spellCheck={false} enterKeyHint="done" aria-label={label}
      value={draft ?? mmss(ms)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
        else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() }
      }}
      className="h-8 w-[4.5rem] rounded-lg border border-text/20 bg-bg px-2 text-center text-sm tabular-nums outline-none transition-colors focus:border-primary focus-visible:ring-2 focus-visible:ring-primary"
    />
  )
}

/** คลื่นเสียงจำลองแบบคงที่ จากชื่อ seed (ไม่ใช่คลื่นเสียงจริงของเพลง แค่ให้เห็นเป็น "เสียง") */
function makeBars(seed: string, n: number) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  h = h || 1
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000 }
  const out: number[] = []
  let v = 0.5
  for (let i = 0; i < n; i++) {
    v = v * 0.5 + rnd() * 0.5
    const env = 0.6 + 0.4 * Math.sin((i / n) * Math.PI * 3.2 + 1)
    out.push(Math.max(0.16, Math.min(1, v * 1.35 * env)))
  }
  return out
}

type Mode = 'start' | 'end' | 'move'

export function RangeBar({
  total, start, end, onChange, minLen = 3000, maxLen = 120000, step = 500, seed = 'logify',
  playhead = null, labels, tips, count = 56, className = '',
}: {
  total: number; start: number; end: number; onChange: (s: number, e: number) => void
  minLen?: number; maxLen?: number; step?: number; seed?: string; playhead?: number | null
  labels: { start: string; end: string; move: string }
  /** ข้อความ tooltip ของที่จับซ้าย/ขวา (จาก i18n) ไม่ส่ง = ไม่มี tooltip */
  tips?: { start: string; end: string }; count?: number; className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ mode: Mode; x: number; s: number; e: number } | null>(null)
  const [dragging, setDragging] = useState<Mode | null>(null)
  const bars = useMemo(() => makeBars(seed, count), [seed, count])
  const T = Math.max(1, total)

  const snap = (v: number) => Math.round(v / step) * step
  const clampRange = (mode: Mode, s0: number, e0: number, delta: number): [number, number] => {
    if (mode === 'start') {
      let s = snap(s0 + delta)
      s = Math.min(s, e0 - minLen)
      s = Math.max(s, 0, e0 - maxLen)
      return [s, e0]
    }
    if (mode === 'end') {
      let e = snap(e0 + delta)
      e = Math.max(e, s0 + minLen)
      e = Math.min(e, T, s0 + maxLen)
      return [s0, e]
    }
    const len = e0 - s0
    const s = Math.max(0, Math.min(snap(s0 + delta), T - len))
    return [s, s + len]
  }

  const begin = (mode: Mode) => (ev: PointerEvent<HTMLElement>) => {
    ev.stopPropagation(); ev.preventDefault()
    ev.currentTarget.setPointerCapture(ev.pointerId)
    drag.current = { mode, x: ev.clientX, s: start, e: end }
    setDragging(mode)
  }
  const move = (ev: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d || !ref.current) return
    const w = ref.current.getBoundingClientRect().width || 1
    const [s, e] = clampRange(d.mode, d.s, d.e, ((ev.clientX - d.x) / w) * T)
    if (s !== start || e !== end) onChange(s, e)
  }
  const up = (ev: PointerEvent<HTMLElement>) => {
    drag.current = null; setDragging(null)
    try { ev.currentTarget.releasePointerCapture(ev.pointerId) } catch { /* ignore */ }
  }
  const handlers = (mode: Mode) => ({ onPointerDown: begin(mode), onPointerMove: move, onPointerUp: up, onPointerCancel: up })

  // กดตรงไหนบนราง = ย้ายช่วงมาตรงนั้น แล้วลากต่อได้เลย
  const trackDown = (ev: PointerEvent<HTMLDivElement>) => {
    if (!ref.current) return
    const r = ref.current.getBoundingClientRect()
    const ms = ((ev.clientX - r.left) / r.width) * T
    const len = end - start
    const s = Math.max(0, Math.min(snap(ms - len / 2), T - len))
    onChange(s, s + len)
    ev.preventDefault()
    ev.currentTarget.setPointerCapture(ev.pointerId)
    drag.current = { mode: 'move', x: ev.clientX, s, e: s + len }
    setDragging('move')
  }

  const key = (mode: Mode) => (e: KeyboardEvent<HTMLElement>) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
    if (!dir) return
    e.preventDefault()
    const [s, en] = clampRange(mode, start, end, dir * step * (e.shiftKey ? 10 : 1))
    onChange(s, en)
  }

  const pct = (v: number) => `${(v / T) * 100}%`
  const len = end - start
  const badLen = len < minLen || len > maxLen

  const grip = (mode: 'start' | 'end') => {
    const el = (
      <span
        role="slider" tabIndex={0}
        aria-label={mode === 'start' ? labels.start : labels.end}
        aria-valuemin={mode === 'start' ? 0 : minLen} aria-valuemax={T}
        aria-valuenow={mode === 'start' ? start : end} aria-valuetext={mmss(mode === 'start' ? start : end)}
        onKeyDown={key(mode)}
        {...handlers(mode)}
        className={`grid h-12 w-6 cursor-ew-resize touch-none place-items-center rounded-full bg-primary text-primary-fg shadow-[0_6px_16px_-4px_rgb(var(--text)/.6)] outline-none transition-transform focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[rgb(var(--accent-text))] ${dragging === mode ? 'scale-110' : 'hover:scale-105'}`}
      >
        <span aria-hidden="true" className="flex gap-[3px]"><i className="h-4 w-[2px] rounded bg-current opacity-70" /><i className="h-4 w-[2px] rounded bg-current opacity-70" /></span>
      </span>
    )
    const pos = `!absolute top-1/2 z-10 -translate-y-1/2 ${mode === 'start' ? '-left-3' : '-right-3'}`
    return tips
      ? <Tooltip content={mode === 'start' ? tips.start : tips.end} side="top" delay={400} disabled={dragging !== null} className={pos}>{el}</Tooltip>
      : <span className={pos}>{el}</span>
  }

  return (
    <div className={`px-3 ${className}`}>
      <div
        ref={ref} onPointerDown={trackDown} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        className="relative h-[5.5rem] cursor-pointer touch-none select-none rounded-2xl bg-text/[0.05] ring-1 ring-text/10"
      >
        {/* คลื่นเสียง */}
        <div aria-hidden="true" className="absolute inset-x-0 inset-y-3.5 flex items-center gap-[2px] px-1">
          {bars.map((h, i) => {
            const x = ((i + 0.5) / bars.length) * T
            const inside = x >= start && x <= end
            const played = inside && playhead !== null && x <= playhead
            return (
              <span key={i} className="flex-1 rounded-full transition-colors duration-150"
                style={{
                  height: `${h * 100}%`,
                  background: played ? 'rgb(var(--c-accent))' : inside ? 'rgb(var(--primary))' : 'rgb(var(--text) / .2)',
                }} />
            )
          })}
        </div>

        {/* ช่วงที่เลือก */}
        <div
          role="group" aria-label={labels.move} {...handlers('move')}
          className={`absolute inset-y-0 rounded-2xl bg-primary/[0.09] ring-2 ring-primary ${dragging === 'move' ? 'cursor-grabbing' : 'cursor-grab'}`}
          style={{ left: pct(start), width: pct(len) }}
        >
          <span
            className={`pointer-events-none absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums shadow ${badLen ? 'bg-[rgb(var(--danger))] text-[rgb(var(--danger-fg))]' : 'bg-primary text-primary-fg'}`}
          >{mmss(start)} – {mmss(end)} · {(len / 1000).toFixed(len % 1000 ? 1 : 0)}s</span>
          {grip('start')}
          {grip('end')}
        </div>

        {/* หัวอ่าน */}
        {playhead !== null && playhead >= 0 && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-2 w-0.5 -translate-x-1/2 rounded bg-[rgb(var(--c-accent))] shadow-[0_0_10px_rgb(var(--c-accent))]" style={{ left: pct(Math.min(playhead, T)) }} />
        )}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-xs tabular-nums text-text/70"><span>0:00</span><span>{mmss(T)}</span></div>
    </div>
  )
}