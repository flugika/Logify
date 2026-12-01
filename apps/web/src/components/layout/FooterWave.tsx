'use client'
import { useEffect, useId, useRef, useState } from 'react'

/**
 * โลโก้ยักษ์ท้ายเว็บ: ตัวหนังสือที่ประกอบจากแท่งคลื่นเสียง (equalizer)
 * - ตอนพัก: นิ่ง อ่านคำว่า Logify ได้เต็มๆ
 * - เลื่อนมาถึงครั้งแรก: แท่งไล่ขึ้นจากซ้ายไปขวา "ฉากเดียว"
 * - เมาส์เข้าใกล้: แท่งใต้เมาส์เต้นเป็นคลื่นเสียง ยิ่งใกล้ยิ่งแรง สีไหลตามเมาส์ ปล่อยแล้วนุ่มกลับสู่นิ่ง
 * - reduced-motion: แสดงนิ่งทั้งหมด ไม่มีทั้งฉากเปิดและ hover
 *
 * ทำไมไม่ใช้ CSS mask เดิม: การเลื่อน mask-position ต้อง repaint ทุกเฟรม และเป็นแค่ "บาร์โค้ดเลื่อน"
 * ที่นี่แต่ละแท่งเป็น <rect> ที่ถูก clip ด้วยรูปตัวอักษร (SVG mask) แล้วขยับความสูงด้วย spring
 * ลูป rAF ทำงานเฉพาะตอนมีการโต้ตอบ/กำลังคืนตัว หยุดเองเมื่อนิ่ง
 */

const FONT = 100 // font-size ภายใน SVG (หน่วย user unit; ขนาดจริงมาจาก viewBox)
const SHOW = 1 // สัดส่วนความสูงตัวอักษรที่โชว์ (1 = ถึงเส้นบรรทัด; g/y ตัดหาง) ลดเพื่อให้โลโก้เตี้ยลง
const PITCH_PX = 10 // ระยะห่างแท่งโดยประมาณบนจอ (px)
const REACH = 320 // เมาส์อยู่ห่างโลโก้กี่ px จึงเริ่มตอบสนอง
const SIGMA = 0.11 // ความกว้างของ "ก้อนคลื่น" ใต้เมาส์ เป็นสัดส่วนของความกว้างโลโก้
const STAGGER = 14 // ms ต่อแท่งในฉากเปิด

type VB = { x: number; y: number; w: number; h: number }
const FALLBACK: VB = { x: 0, y: -76, w: 285, h: 62 }

export function FooterWave({ word = 'Logify' }: { word?: string }) {
  const uid = useId().replace(/:/g, '')
  const svg = useRef<SVGSVGElement>(null)
  const label = useRef<SVGTextElement>(null)
  const grad = useRef<SVGLinearGradientElement>(null)
  const played = useRef(false)
  const [vb, setVb] = useState<VB>(FALLBACK)
  const [n, setN] = useState(96)

  // วัดขนาดตัวอักษรจริงหลังฟอนต์โหลด → ตั้ง viewBox ให้พอดีกับตัวอักษร
  useEffect(() => {
    let dead = false
      ; (async () => {
        const t = label.current
        if (!t) return
        const font = `700 ${FONT}px ${getComputedStyle(t).fontFamily}`
        try {
          await document.fonts.load(font, word)
          await document.fonts.ready
        } catch { /* ใช้ค่าที่วัดได้ตอนนี้ */ }
        if (dead) return
        try {
          const bb = t.getBBox()
          let ascent = 76
          const ctx = document.createElement('canvas').getContext('2d')
          if (ctx) {
            ctx.font = font
            const a = ctx.measureText(word).actualBoundingBoxAscent
            if (a) ascent = a
          }
          if (bb.width > 0) setVb({ x: bb.x - 2, y: -ascent - 2, w: bb.width + 4, h: (ascent + 2) * SHOW })
        } catch { /* คงค่า fallback */ }
      })()
    return () => { dead = true }
  }, [word])

  // จำนวนแท่งตามความกว้างจริง: จอเล็กไม่ให้แท่งถี่จนเป็นก้อน
  useEffect(() => {
    const el = svg.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => {
      const w = el.getBoundingClientRect().width
      if (w > 0) setN(Math.max(32, Math.min(120, Math.round(w / PITCH_PX))))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // อนิเมชัน
  useEffect(() => {
    const root = svg.current
    const foot = root?.closest<HTMLElement>('[data-wave-scope], footer') // ใส่ data-wave-scope ที่ตัวห่อเพื่อใช้นอกฟุตเตอร์
    if (!root || !foot) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const bars = Array.from(root.querySelectorAll<SVGRectElement>('.fw-bar'))
    if (!bars.length) return

    const { y: Y0, h: H, w: W } = vb
    const cnt = bars.length
    const cur = new Float32Array(cnt) // ความสูงปัจจุบัน 0..1
    const lit = new Float32Array(cnt) // ความสว่างปัจจุบัน 0..1
    const hasIO = typeof IntersectionObserver !== 'undefined'
    let t0 = played.current || !hasIO ? -2 : -1 // -1 รอเข้าจอ · -2 ฉากเปิดจบแล้ว · >=0 กำลังเล่น
    cur.fill(t0 === -1 ? 0 : 1)

    let raf = 0
    let last = 0
    let phase = 0
    let gs = 0
    let px = 0
    let py = 0
    let active = false
    let io: IntersectionObserver | undefined

    const paint = () => {
      for (let i = 0; i < cnt; i++) {
        const h = cur[i] * H
        const b = bars[i]
        b.setAttribute('y', (Y0 + H - h).toFixed(2))
        b.setAttribute('height', h.toFixed(2))
        b.style.opacity = (0.7 + 0.3 * lit[i]).toFixed(3)
      }
    }

    const tick = (now: number) => {
      const dt = Math.min(now - last, 50)
      last = now
      phase += dt * 0.012
      const k = 1 - Math.exp(-dt / 110)
      const r = root.getBoundingClientRect()
      const pitch = r.width / cnt

      // ยิ่งเมาส์ใกล้โลโก้ (แนวตั้ง) ยิ่งแรง; นิ่มด้วย smoothstep
      let near = 0
      if (active) {
        const dy = Math.max(0, Math.abs(py - (r.top + r.height / 2)) - r.height / 2)
        const s = Math.max(0, 1 - dy / REACH)
        near = s * s * (3 - 2 * s)
      }

      const intro = t0 >= 0
      let busy = intro || active
      for (let i = 0; i < cnt; i++) {
        let target = 1
        let glow = 0
        if (near > 0) {
          const d = (r.left + (i + 0.5) * pitch - px) / (r.width * SIGMA)
          const env = Math.exp(-d * d) * near
          const wave = 0.5 + 0.5 * Math.sin(phase - i * 0.55)
          target = 1 - env * (0.08 + 0.42 * wave)
          glow = env
        }
        if (intro) {
          const x = Math.min(1, Math.max(0, (now - t0 - i * STAGGER) / 700))
          target *= 1 - Math.pow(1 - x, 3)
        } else if (t0 === -1) {
          target = 0
        }
        cur[i] += (target - cur[i]) * k
        lit[i] += (glow - lit[i]) * k
        if (Math.abs(target - cur[i]) > 0.002 || Math.abs(glow - lit[i]) > 0.002) busy = true
      }
      if (intro && now - t0 > cnt * STAGGER + 1000) t0 = -2

      // สีไหลตามเมาส์เล็กน้อย
      const gT = active ? ((px - r.left) / r.width - 0.5) * W * 0.4 * near : 0
      gs += (gT - gs) * k
      if (Math.abs(gT - gs) > 0.05) busy = true
      grad.current?.setAttribute('gradientTransform', `translate(${gs.toFixed(2)} 0)`)

      paint()
      raf = busy ? requestAnimationFrame(tick) : 0
    }

    const wake = () => {
      if (raf) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }

    paint()

    if (t0 === -1) {
      io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return
        t0 = performance.now()
        played.current = true
        io?.disconnect()
        wake()
      }, { threshold: 0.25 })
      io.observe(root)
    }

    const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; active = true; wake() }
    const leave = () => { active = false; wake() }
    foot.addEventListener('pointermove', move, { passive: true })
    foot.addEventListener('pointerdown', move, { passive: true })
    foot.addEventListener('pointerleave', leave)
    foot.addEventListener('pointerup', leave)
    foot.addEventListener('pointercancel', leave)

    return () => {
      cancelAnimationFrame(raf)
      io?.disconnect()
      foot.removeEventListener('pointermove', move)
      foot.removeEventListener('pointerdown', move)
      foot.removeEventListener('pointerleave', leave)
      foot.removeEventListener('pointerup', leave)
      foot.removeEventListener('pointercancel', leave)
    }
  }, [n, vb])

  const { x, y, w, h } = vb
  const pitch = w / n
  const bw = pitch * 0.62
  const bx = pitch * 0.19

  return (
    <div className="ft-wave-wrap" aria-hidden>
      <svg
        ref={svg}
        className="ft-wave"
        viewBox={`${x} ${y} ${w} ${h}`}
        preserveAspectRatio="xMidYMid meet"
        focusable="false"
      >
        <defs>
          <linearGradient
            ref={grad}
            id={`${uid}g`}
            gradientUnits="userSpaceOnUse"
            x1={x}
            x2={x + w}
            y1="0"
            y2="0"
            spreadMethod="reflect"
          >
            <stop offset="0" style={{ stopColor: 'rgb(var(--c-accent))' }} />
            <stop offset=".3" style={{ stopColor: 'rgb(var(--c-plum))' }} />
            <stop offset=".62" style={{ stopColor: 'rgb(var(--c-indigo))' }} />
            <stop offset="1" style={{ stopColor: 'rgb(var(--c-teal))' }} />
          </linearGradient>

          {/* จางหายลงพื้นด้านล่าง */}
          <linearGradient id={`${uid}v`} x1="0" y1="0" x2="0" y2="1">
            <stop offset=".5" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${uid}f`} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
            <rect x={x} y={y} width={w} height={h} fill={`url(#${uid}v)`} />
          </mask>

          {/* รูปตัวอักษร = ช่องที่แท่งโผล่ผ่าน */}
          <mask id={`${uid}t`} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
            <text className="ft-wave-text" x="0" y="0" fill="#fff">{word}</text>
          </mask>
        </defs>

        {/* ตัววัดขนาด (ไม่แสดง): getBBox ใน <defs> ไม่น่าเชื่อถือทุกเบราว์เซอร์ */}
        <text ref={label} className="ft-wave-text ft-wave-measure" x="0" y="0">{word}</text>

        <g mask={`url(#${uid}f)`}>
          <g mask={`url(#${uid}t)`} fill={`url(#${uid}g)`}>
            {Array.from({ length: n }, (_, i) => (
              <rect
                key={i}
                className="fw-bar"
                x={x + i * pitch + bx}
                y={y}
                width={bw}
                height={h}
                rx={bw / 2}
              />
            ))}
          </g>
        </g>
      </svg>
    </div>
  )
}