'use client'
/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps */
import { useEffect, useRef, useState } from 'react'
import { loadYT } from '@/features/music/lib/yt-api'
import { useVolume } from '@/components/preferences/use-volume'
import { RangeBar } from './RangeBar'
import { HOOK_MAX_MS, HOOK_MIN_MS } from '../lib/hook-limits'

export const fmt = (ms: number) => {
  const s = Math.max(0, ms) / 1000
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
}

export type HookLabels = {
  start: string; end: string; setNow: string; playHook: string; len: string; lenWarn: string
}

const TAIL_MS = 3000
/** ช่วงห่างขั้นต่ำระหว่างการ seek ตอนลากแถบ (ms) */
const SEEK_GAP = 120

/* ---------- YouTube preview ---------- */
export function Preview({ videoId, onPlayer, onState, startSec = 0, autoplay = false }: {
  videoId: string; onPlayer: (p: any) => void
  /** รหัสสถานะของ YouTube (-1 ยังไม่เริ่ม, 0 จบ, 1 เล่น, 2 หยุด, 3 บัฟเฟอร์, 5 cued) */
  onState?: (code: number) => void
  /** ใช้ตอนสร้างเพลเยอร์เท่านั้น: เริ่มที่วินาทีนี้ และเล่นเลยถ้า autoplay */
  startSec?: number; autoplay?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const stateRef = useRef(onState)
  stateRef.current = onState

  // ความดังกลางของทั้งเว็บ (ชุดเดียวกับ VolumeControl / เพลเยอร์บทความ)
  const { vol, muted, setVol, toggleMute } = useVolume()
  const pRef = useRef<any>(null)
  const volRef = useRef({ vol, muted })
  volRef.current = { vol, muted }
  const sync = useRef({ setVol, toggleMute })
  sync.current = { setVol, toggleMute }
  // ค่าที่เราตั้งให้เพลเยอร์ล่าสุด: ถ้าเพลเยอร์ต่างจากนี้ = ผู้ใช้ปรับด้วยตัวควบคุมของ YouTube เอง
  const applied = useRef({ vol, muted })
  const applyVol = () => {
    const p = pRef.current
    if (!p) return
    const { vol: v, muted: m } = volRef.current
    try { p.setVolume(v); if (m) p.mute(); else p.unMute(); applied.current = { vol: v, muted: m } } catch { /* ยังไม่พร้อม */ }
  }
  useEffect(applyVol, [vol, muted])

  // ปรับความดังในตัว iframe ของ YouTube → ส่งกลับเป็นความดังกลางของทั้งเว็บ (IFrame API ไม่มีอีเวนต์ จึงโพล)
  useEffect(() => {
    const id = setInterval(() => {
      const p = pRef.current
      if (!p || typeof p.getVolume !== 'function') return
      try {
        const v = Math.round(p.getVolume())
        const m = !!p.isMuted()
        const a = applied.current
        if (v !== a.vol) {
          applied.current = { vol: v, muted: v === 0 }
          sync.current.setVol(v)
        } else if (m !== a.muted) {
          applied.current = { vol: a.vol, muted: m }
          sync.current.toggleMute()
        }
      } catch { /* เพลเยอร์กำลังถูกทำลาย */ }
    }, 250)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    let dead = false, p: any
    loadYT().then((YT) => {
      if (dead || !host.current) return
      const el = document.createElement('div')
      host.current.appendChild(el)
      p = new YT.Player(el, {
        width: '100%', height: '100%', videoId,
        playerVars: { playsinline: 1, rel: 0, origin: window.location.origin, start: Math.max(0, Math.floor(startSec)), autoplay: autoplay ? 1 : 0 },
        events: {
          onReady: () => { pRef.current = p; applyVol(); onPlayer(p) },
          onStateChange: (e: { data: number }) => stateRef.current?.(e.data),
        },
      })
    })
    return () => { dead = true; pRef.current = null; try { p?.destroy() } catch { } onPlayer(null) }
  }, [videoId])
  return <div ref={host} className="aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-lg ring-1 ring-text/10 [&_iframe]:h-full [&_iframe]:w-full" />
}

const NUDGES = [-1000, -100, 100, 1000]

/* ---------- ตัวตั้งค่าฮุค: ดูวิดีโอ + ลากช่วงบนคลื่น + ปรับละเอียด ----------
   พฤติกรรมการเล่น (ทั้งปุ่มของเราและปุ่ม play ของ YouTube):
   - เริ่มเล่นจากสถานะยังไม่เริ่ม/จบ/cued แล้วเวลาอยู่นอกช่วงฮุค → กระโดดไปต้นฮุคก่อน
   - เล่นถึงท้ายฮุคตามปกติ → หยุดเอง แล้วกลับไปรอที่ต้นฮุค (กด play ซ้ำ = เริ่มฮุคใหม่)
   - ลากแถบเวลาของ YouTube ข้ามไปที่อื่นเอง = ไม่ถูกบังคับ (ยังใช้หาจุดตัดได้)
   - ลากช่วงบนคลื่น: ลากหัว/ทั้งแถบ → seek ไปต้นฮุคใหม่, ลากท้าย → seek ไป (ท้าย - 3s)
     แล้วเล่นต่อ (ถ้าเล่นอยู่ก็เล่นต่อ ถ้าหยุดอยู่ก็เริ่มเล่น) โดย throttle การ seek */
export function HookEditor({ videoId, durationMs, start, end, onChange, labels, tailLabel, decoNote, autoplay = false }: {
  videoId: string; durationMs: number; start: number; end: number
  onChange: (s: number, e: number) => void; labels: HookLabels
  /** ปุ่มฟังท้ายฮุคไว้เช็กรอยตัด (ไม่ส่ง = ไม่แสดงปุ่ม) */
  tailLabel?: string
  /** หมายเหตุว่าคลื่นเป็นลายตกแต่ง (ไม่ส่ง = ไม่แสดง) */
  decoNote?: string
  /** เปิดมาแล้วเล่นฮุคทันทีเมื่อเพลเยอร์พร้อม */
  autoplay?: boolean
}) {
  const pl = useRef<any>(null)
  const [cur, setCur] = useState<number | null>(null)
  const lastCur = useRef(-1)
  const prevT = useRef(-1)
  const prevState = useRef(-1)
  // สำหรับ throttle การ seek ตอนลาก
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastSeekAt = useRef(0)
  const pendingSeek = useRef<number | null>(null)
  // ค่าล่าสุดสำหรับ callback ที่สร้างครั้งเดียว
  const range = useRef({ s: start, e: end })
  range.current = { s: start, e: end }
  const startAt = useRef(start) // ค่าเริ่มต้นตอนสร้างเพลเยอร์

  // เคลียร์ timer ของ throttle ตอน unmount
  useEffect(() => () => { if (seekTimer.current) clearTimeout(seekTimer.current) }, [])

  // ทุก 100ms: อัปเดตหัวอ่าน + ตรวจว่าเล่นถึงท้ายฮุคหรือยัง
  useEffect(() => {
    const id = setInterval(() => {
      const p = pl.current
      const sec = p?.getCurrentTime?.()
      if (typeof sec !== 'number') return
      const ms = Math.round(sec * 1000)
      if (Math.abs(ms - lastCur.current) > 50) { lastCur.current = ms; setCur(ms) }

      const { s, e } = range.current
      const crossed = prevT.current >= 0 && prevT.current < e && ms >= e && ms - prevT.current < 1500
      if (crossed && p.getPlayerState?.() === 1) {
        p.pauseVideo(); p.seekTo(s / 1000, true)
        prevT.current = s
        return
      }
      prevT.current = ms
    }, 100)
    return () => clearInterval(id)
  }, [])

  const onState = (code: number) => {
    const p = pl.current
    const was = prevState.current
    prevState.current = code
    // กด play จากสถานะเริ่มต้น/จบ แล้วอยู่นอกช่วงฮุค → ไปต้นฮุค
    if (code === 1 && p && (was === -1 || was === 5 || was === 0)) {
      const { s, e } = range.current
      const t = (p.getCurrentTime?.() ?? 0) * 1000
      if (t < s - 300 || t > e) { p.seekTo(s / 1000, true); prevT.current = s }
    }
  }

  // clamp แล้วบันทึกค่า คืนค่าที่ clamp แล้วเพื่อให้ผู้เรียกใช้ต่อได้
  const set = (s: number, e: number) => {
    s = Math.max(0, Math.min(s, durationMs - 1000))
    e = Math.max(s + 1000, Math.min(e, durationMs))
    s = Math.round(s); e = Math.round(e)
    range.current = { s, e } // อัปเดตทันที ไม่รอ re-render (ลากเร็วๆ จะเทียบค่าได้ถูก)
    onChange(s, e)
    return { s, e }
  }
  const now = () => Math.round((pl.current?.getCurrentTime?.() ?? 0) * 1000)

  const playFrom = (fromMs: number) => {
    const p = pl.current
    if (!p) return
    prevT.current = fromMs
    p.seekTo(fromMs / 1000, true); p.playVideo()
  }
  const play = () => playFrom(start)
  const playTail = () => playFrom(Math.max(start, end - TAIL_MS))

  // seek แล้วเล่นต่อ (ถ้าเล่นอยู่ก็เล่นต่อ ถ้าหยุดอยู่ก็เริ่มเล่น) — throttle ตอนลาก
  const seekAndPlay = (ms: number) => {
    const p = pl.current
    if (!p) return
    const doSeek = (t: number) => {
      lastSeekAt.current = Date.now()
      prevT.current = t
      p.seekTo(t / 1000, true)
      p.playVideo()
    }
    const wait = SEEK_GAP - (Date.now() - lastSeekAt.current)
    if (wait <= 0) {
      if (seekTimer.current) { clearTimeout(seekTimer.current); seekTimer.current = null }
      pendingSeek.current = null
      doSeek(ms)
      return
    }
    pendingSeek.current = ms // เก็บค่าล่าสุดไว้ ส่งตอนหมดช่วง throttle
    if (!seekTimer.current) {
      seekTimer.current = setTimeout(() => {
        seekTimer.current = null
        const t = pendingSeek.current
        pendingSeek.current = null
        if (t != null) doSeek(t)
      }, wait)
    }
  }

  // ลาก range บนคลื่น: บันทึกค่า + พาเพลเยอร์ไปจุดที่ลาก
  const onDragRange = (rs: number, re: number) => {
    const prev = range.current
    const { s, e } = set(rs, re)
    const sMoved = s !== prev.s
    const eMoved = e !== prev.e
    if (!sMoved && !eMoved) return
    // ลากหัว/ลากทั้งแถบ → ต้นฮุคใหม่, ลากแค่ท้าย → ฟังช่วงก่อนตัด
    const target = sMoved ? s : Math.max(s, e - TAIL_MS)
    seekAndPlay(target)
  }

  const len = (end - start) / 1000
  const lenOk = end - start >= HOOK_MIN_MS && end - start <= HOOK_MAX_MS

  const row = (k: 's' | 'e') => {
    const v = k === 's' ? start : end
    const name = k === 's' ? labels.start : labels.end
    return (
      <div className="flex flex-wrap items-center gap-1.5 border-b border-text/10 pb-2 text-sm last:border-b-0 last:pb-0">
        <span className="w-10 shrink-0 pl-1 text-text/70">{name}</span>
        <span className="w-14 shrink-0 text-base font-semibold tabular-nums">{fmt(v)}</span>
        {NUDGES.map((d) => (
          <button type="button" key={d} onClick={() => (k === 's' ? set(start + d, end) : set(start, end + d))}
            aria-label={`${name} ${d > 0 ? '+' : ''}${d / 1000}s`}
            className="btn btn-ghost btn-sm min-h-[2.25rem] touch-manipulation px-2 py-0.5 tabular-nums">
            {d > 0 ? '+' : ''}{d / 1000}s
          </button>
        ))}
        <button type="button" onClick={() => { const t = now(); if (k === 's') set(t, t >= end ? t + 30000 : end); else set(start, t) }}
          className="btn btn-ghost btn-sm ml-auto min-h-[2.25rem] touch-manipulation px-3 py-1">{labels.setNow}</button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <Preview videoId={videoId} startSec={startAt.current / 1000} autoplay={autoplay} onState={onState}
        onPlayer={(p) => {
          pl.current = p
          if (!p) { lastCur.current = -1; prevT.current = -1; prevState.current = -1; setCur(null); return }
          // เพลเยอร์พร้อมแล้ว: ถ้าสั่งให้เล่นเลย ให้ข้ามไปต้นฮุคแล้วเล่น (กันเบราว์เซอร์ไม่ยอม autoplay จาก playerVars)
          if (autoplay) playFrom(range.current.s)
        }} />
      <RangeBar
        total={durationMs} start={start} end={end} step={100} minLen={1000} maxLen={durationMs}
        seed={videoId} playhead={cur}
        labels={{ start: labels.start, end: labels.end, move: `${labels.start}–${labels.end}` }}
        onChange={onDragRange}
      />
      {decoNote && <p className="-mt-2 px-3 text-xs text-text/60">{decoNote}</p>}
      <div className="grid gap-2">{row('s')}{row('e')}</div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={play} className="btn btn-primary touch-manipulation gap-2 px-5">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          {labels.playHook}
        </button>
        {tailLabel && (
          <button type="button" onClick={playTail} className="btn btn-ghost touch-manipulation gap-2 px-4">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5 5v14l8-7zM13 5v14l8-7z" /></svg>
            {tailLabel}
          </button>
        )}
        <span className="text-sm tabular-nums text-text/70">{labels.len} {len.toFixed(1)}s</span>
        {!lenOk && (
          <span className="whitespace-nowrap rounded-full bg-c-accent/15 px-2 py-0.5 text-[11px] font-medium text-c-accent">{labels.lenWarn}</span>
        )}
      </div>
    </div>
  )
}