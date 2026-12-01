'use client'
import { useState } from 'react'
import { Tip } from './Tip'

/**
 * ปุ่มรีเฟรชใช้ซ้ำได้ทุกที่ · หมุนตอน hover, หมุนต่อเนื่องตอนโหลด, ขึ้น ✓ ตอนเสร็จ
 *   <RefreshButton onRefresh={fn} label busyLabel doneLabel />
 */
export function RefreshButton({ onRefresh, label, busyLabel, doneLabel, busy: ext = false, className = '' }: {
  onRefresh: () => unknown | Promise<unknown>
  label: string; busyLabel: string; doneLabel: string
  busy?: boolean; className?: string
}) {
  const [own, setOwn] = useState(false)
  const [done, setDone] = useState(false)
  const busy = own || ext

  async function go() {
    if (busy) return
    setOwn(true); setDone(false)
    try { await onRefresh(); setDone(true); setTimeout(() => setDone(false), 1600) }
    finally { setOwn(false) }
  }

  return (
    <>
      <Tip label={label}>
        <button
          type="button" onClick={go} disabled={busy} aria-label={label}
          className={`group/r grid h-9 w-9 place-items-center rounded-xl text-text/70 transition-[transform,background-color,color] duration-200 hover:bg-text/[.09] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-90 disabled:cursor-wait motion-reduce:transition-none motion-reduce:active:scale-100 ${className}`}
        >
          {done ? (
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="rgb(16 185 129)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="nf-check"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden
              className={`transition-transform duration-500 ease-out group-hover/r:rotate-180 motion-reduce:transition-none ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`}>
              <path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" />
            </svg>
          )}
        </button>
      </Tip>
      <span role="status" aria-live="polite" className="sr-only">{busy ? busyLabel : done ? doneLabel : ''}</span>
    </>
  )
}
