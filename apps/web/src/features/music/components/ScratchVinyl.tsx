'use client'
// แผ่นเสียงที่ "สแครช" ได้: ลากหมุนไปมา (ตามนิ้ว/เมาส์) แล้วมีโน้ตดนตรีพุ่งออกมา ปล่อยแล้วหมุนต่อตามแรงเหวี่ยง
// ไม่เลื่อนเวลาเพลง (เป็นเอฟเฟกต์ภาพล้วน) · สีของอนุภาค/แสงใช้พาเลตต์โปรไฟล์ (--a1..--a3)
// หมุนเองเฉพาะตอน playing · reduced-motion: ไม่มีอนุภาค/ไม่หมุนเอง (ลากด้วยมือยังหมุนตามได้)
// tap สั้นๆ = onTap (เหมือนแผ่นเสียงหน้าแรก)
import { useEffect, useRef } from 'react'

const GLYPHS = ['♪', '♫', '♩', '♬', '✧', '✦', '♪', '♡']
const SPRITE = 96
const FONT = 72
const RATIO = SPRITE / FONT
const CRUISE = 130 // deg/s ตอนเล่น
const MAX_PARTS = 44
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; rot: number; vr: number; g: string; c: number; s: number }

export function ScratchVinyl({ thumb, playing, onTap, className = '' }: {
  thumb?: string | null; playing: boolean; onTap?: () => void; className?: string
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const disc = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const glow = useRef<HTMLDivElement>(null)
  const playingRef = useRef(playing)
  const tapRef = useRef(onTap)
  const wake = useRef<() => void>(() => { })
playingRef.current = playing
  tapRef.current = onTap

  useEffect(() => { wake.current() }, [playing])

  useEffect(() => {
    const el = wrap.current, d = disc.current, c = cv.current
    if (!el || !d || !c) return
    const noMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ctx = c.getContext('2d')
    const cs = getComputedStyle(el)
    const pick = (k: string, fb: string) => `rgb(${(cs.getPropertyValue(k) || cs.getPropertyValue(fb)).trim()})`
    const colors = [pick('--a1', '--c-accent'), pick('--a2', '--c-plum'), pick('--a3', '--c-indigo')]

    const sprites = new Map<string, HTMLCanvasElement>()
    const sprite = (g: string, ci: number) => {
      const key = g + ci
      let s = sprites.get(key)
      if (!s) {
        s = document.createElement('canvas')
        s.width = s.height = SPRITE
        const x = s.getContext('2d')
        if (x) {
          x.font = `700 ${FONT}px ui-serif, Georgia, serif`
          x.textAlign = 'center'; x.textBaseline = 'middle'
          x.fillStyle = colors[ci]
          x.fillText(g, SPRITE / 2, SPRITE / 2)
        }
        sprites.set(key, s)
      }
      return s
    }

    const parts: P[] = []
    let rot = 0, w = 0
    let dragging = false, pid = -1
    let lastAng = 0, lastT = 0, downX = 0, downY = 0, downAt = 0, moved = 0
    let dragSpeed = 0, dragAng = 0, dragDir = 1
    let raf = 0, last = 0, visible = false, dpr = 1, dirty = false, acc = 0, sizeScale = 1

    const target = () => (playingRef.current && !noMotion ? CRUISE : 0)

    const resize = () => {
      const r = c.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      c.width = Math.round(r.width * dpr)
      c.height = Math.round(r.height * dpr)
      dirty = false
      sizeScale = clamp(el.offsetWidth / 130, 0.6, 1)
    }

    const emit = (n: number, angle?: number, spin = 1) => {
      if (noMotion) return
      const cnt = Math.min(n, MAX_PARTS - parts.length)
      if (cnt <= 0) return
      const R = el.offsetWidth / 2
      const dir = spin < 0 ? -1 : 1
      for (let i = 0; i < cnt; i++) {
        const a = angle !== undefined ? angle + (Math.random() - 0.5) * 0.6 : Math.random() * Math.PI * 2
        const sp = (50 + Math.random() * 100) * sizeScale
        const ox = Math.cos(a), oy = Math.sin(a)
        parts.push({
          x: ox * R * 0.95, y: oy * R * 0.95,
          vx: (ox * 0.7 - oy * dir * 0.5) * sp, vy: (oy * 0.7 + ox * dir * 0.5) * sp - 30 * sizeScale,
          life: 0, max: 1.3 + Math.random() * 0.9,
          rot: (Math.random() - 0.5) * 0.8, vr: (Math.random() - 0.5) * 2,
          g: GLYPHS[(Math.random() * GLYPHS.length) | 0], c: (Math.random() * colors.length) | 0,
          s: (14 + Math.random() * 12) * sizeScale,
        })
      }
    }
    const emitRate = (perSec: number, dt: number, angle: number, spin: number) => {
      acc += perSec * dt
      const n = Math.floor(acc)
      if (n > 0) { acc -= n; emit(n, angle, spin) }
    }

    const frame = (now: number) => {
      raf = 0
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const isPlaying = playingRef.current

      if (!dragging) {
        w += (target() - w) * Math.min(1, dt * (Math.abs(w) > 300 ? 1.6 : 2.2))
        if (!isPlaying && Math.abs(w) < 1) w = 0
        rot = (rot + w * dt) % 360
      }
      d.style.transform = `rotate(${rot}deg)`

      if (!noMotion) {
        if (dragging) {
          if (now - lastT > 80) dragSpeed = 0
          if (dragSpeed > 100) emitRate(clamp(dragSpeed / 700, 0, 1) * 45, dt, dragAng, dragDir)
        } else {
          if (Math.abs(w) > 260 && Math.random() < Math.min(1, (Math.abs(w) - 250) / 400)) emit(1, undefined, w)
          if (isPlaying && Math.random() < dt * 1.4) emit(1, undefined, w)
        }
        if (glow.current) {
          const pulse = isPlaying || dragging ? 0.5 + 0.5 * Math.sin(now / 380) : 0
          glow.current.style.transform = `scale(${1 + pulse * 0.08 + (dragging ? 0.06 : 0)})`
          glow.current.style.opacity = String(0.32 + pulse * 0.22 + (dragging ? 0.12 : 0))
        }
        if (ctx && (parts.length > 0 || dirty)) {
          const cw = c.width / dpr, ch = c.height / dpr
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          ctx.clearRect(0, 0, cw, ch)
          for (let i = parts.length - 1; i >= 0; i--) {
            const p = parts[i]
            p.life += dt
            if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue }
            p.x += p.vx * dt; p.y += p.vy * dt
            p.vy -= 18 * dt; p.vx *= 1 - 0.6 * dt; p.rot += p.vr * dt
            const k = p.life / p.max
            let alpha: number
            if (k < 0.12) alpha = k / 0.12
            else { const u = (k - 0.12) / 0.88; alpha = 1 - u * u * (3 - 2 * u) }
            const size = p.s * (0.8 + 0.4 * (1 - k)) * RATIO
            ctx.save()
            ctx.translate(cw / 2 + p.x, ch / 2 + p.y)
            ctx.rotate(p.rot)
            ctx.globalAlpha = alpha * 0.95
            ctx.drawImage(sprite(p.g, p.c), -size / 2, -size / 2, size, size)
            ctx.restore()
          }
          dirty = parts.length > 0
        }
      }

      // วนเฉพาะตอนมองเห็นและยังมีอะไรขยับ (ไม่กิน CPU ตอนนิ่ง)
      const busy = dragging || isPlaying || Math.abs(w) > 0.5 || parts.length > 0 || dirty
      if (visible && busy) raf = requestAnimationFrame(frame)
    }
    const wakeLoop = () => {
      if (raf || !visible) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    wake.current = wakeLoop

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wakeLoop() })
    io.observe(el)
    const ro = new ResizeObserver(resize)
    ro.observe(c)
    resize()

    const angOf = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
    }
    const onDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      dragging = true; pid = e.pointerId
      try { el.setPointerCapture(pid) } catch { /* ignore */ }
      moved = 0; dragSpeed = 0; w = 0
      downX = e.clientX; downY = e.clientY
      downAt = lastT = performance.now()
      lastAng = angOf(e)
      el.style.cursor = 'grabbing'
      el.dataset.drag = '1'
      visible = true
      wakeLoop()
    }
    const onMove = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return
      const a = angOf(e)
      let da = a - lastAng
      if (da > Math.PI) da -= 2 * Math.PI
      if (da < -Math.PI) da += 2 * Math.PI
      const now = performance.now()
      const dts = Math.max(1, now - lastT) / 1000
      const deg = (da * 180) / Math.PI
      rot += deg
      const inst = deg / dts
      w = w * 0.6 + inst * 0.4
      moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY))
      lastAng = a; lastT = now
      dragSpeed = dragSpeed * 0.5 + Math.abs(inst) * 0.5
      dragAng = a
      dragDir = deg < 0 ? -1 : 1
    }
    const onUp = (e: PointerEvent) => {
      if (!dragging || e.pointerId !== pid) return
      dragging = false
      dragSpeed = 0
      el.style.cursor = ''
      delete el.dataset.drag
      try { el.releasePointerCapture(pid) } catch { /* ignore */ }
      const now = performance.now()
      if (moved <= 6 && now - downAt < 500) { emit(10); tapRef.current?.() }
      else if (now - lastT > 80) w = 0 // หยุดมือค้างไว้แล้วปล่อย = ไม่เหวี่ยง
      else w = clamp(w, -1200, 1200) // เหวี่ยง: หมุนต่อตามแรง แล้วค่อยกลับสู่จังหวะปกติ
      wakeLoop()
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)

    return () => {
      cancelAnimationFrame(raf)
      io.disconnect(); ro.disconnect()
      sprites.clear()
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, [])

  return (
    <div ref={wrap} aria-hidden className={`relative aspect-square shrink-0 cursor-grab touch-none select-none ${className}`}>
      <canvas ref={cv} className="pointer-events-none absolute -left-[35%] -top-[35%] h-[170%] w-[170%] max-w-none" />
      <div
        ref={glow}
        className="pointer-events-none absolute inset-[6%] rounded-full blur-2xl"
        style={{ opacity: 0.32, background: 'conic-gradient(rgb(var(--a1, var(--c-accent))), rgb(var(--a2, var(--c-plum))), rgb(var(--a3, var(--c-indigo))), rgb(var(--a1, var(--c-accent))))' }}
      />
      <div
        ref={disc}
        className="vinyl-disc absolute inset-0 rounded-full will-change-transform"
        style={{ boxShadow: '0 14px 26px -12px rgb(0 0 0 / .65), inset 0 0 0 2px rgb(255 255 255 / .07)' }}
      >
        <div className="vinyl-grooves absolute inset-0 rounded-full" />
        <div className="vinyl-label absolute inset-[28%] overflow-hidden rounded-full">
          {thumb && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" draggable={false} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          )}
        </div>
        <span className="absolute left-1/2 top-1/2 h-[7%] w-[7%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-bg" />
      </div>
      <div className="vinyl-sheen pointer-events-none absolute inset-0 rounded-full" />
    </div>
  )
}
