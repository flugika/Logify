'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ReadingActionResult } from '../types'
import type { ReadingT } from '@/lib/i18n/reading/reading'
import { setPersonalization, resetReadingProfile } from '../lib/actions'

export function ReadingControls({ initialOn, c }: { initialOn: boolean; c: ReadingT['controls'] }) {
  const router = useRouter()
  const [on, setOn] = useState(initialOn)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const errText = (r: Extract<ReadingActionResult, { ok: false }>) =>
    r.code === 'login' ? c.errLogin : r.code === 'rate_limited' ? c.errRate : c.errGeneric

  async function run(fn: () => Promise<ReadingActionResult>, onOk: () => void, onFail?: () => void) {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await fn()
      if (r.ok) { onOk(); router.refresh() } else { onFail?.(); setMsg(errText(r)) }
    } catch {
      onFail?.()
      setMsg(c.errGeneric)
    } finally {
      setBusy(false)
    }
  }

  const toggle = () => {
    const next = !on
    setOn(next) // optimistic แล้วย้อนกลับถ้าพลาด
    void run(() => setPersonalization(next), () => {}, () => setOn(!next))
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={c.toggleLabel}
          disabled={busy}
          onClick={toggle}
          className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 motion-reduce:transition-none ${on ? 'bg-primary' : 'bg-text/25'}`}
        >
          <span aria-hidden className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-5' : ''}`} />
        </button>
        <div className="min-w-0">
          <p className="font-medium">{c.toggleLabel}</p>
          <p className="mt-1 text-sm text-text/75">{c.toggleHelp}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-text/10 pt-5">
        <div className="min-w-0">
          <p className="font-medium">{c.reset}</p>
          <p className="mt-1 text-sm text-text/75">{c.resetHelp}</p>
        </div>
        {confirming ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy}
              className="btn btn-primary"
              onClick={() => void run(resetReadingProfile, () => { setConfirming(false); setMsg(c.done) })}
            >
              {c.confirm}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>{c.cancel}</button>
          </div>
        ) : (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setMsg(null); setConfirming(true) }}>
            {c.reset}
          </button>
        )}
      </div>

      <p aria-live="polite" className="min-h-5 text-sm text-text/80">{msg}</p>
    </div>
  )
}
