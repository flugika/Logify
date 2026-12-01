import { useId } from 'react'

/**
 * งานศิลป์ของนามบัตร (ไม่มี 'use client' ใช้ได้ทั้ง server/client)
 *
 * 1) เส้นด้าย (thread): เส้นเดียวต่อยาวไม่ขาด วนเป็นห่วงต่อเนื่องแบบลายเซ็น/ด้ายพัน
 *    วาดจาก prolate trochoid  x = r·s − d·sin(s),  y = −d·cos(s)  (d > r จึงเกิดห่วง)
 *    คำนวณครั้งเดียวตอนโหลดโมดูล → เป็น data-URI ใช้เป็น CSS mask
 *    แล้วใส่ "ฟอยล์โฮโลแกรม" เป็นพื้นหลังข้างใต้ mask (เหมือนปั๊มฟอยล์บนบัตรจริง)
 *    ฟอยล์ขยับด้วย transform/translate อย่างเดียว = ไม่ต้อง repaint
 */

const W = 800
const H = 200

function trochoid(turns: number, d: number, phase: number, cy: number) {
  const r = W / (2 * Math.PI * turns)
  const n = Math.round(turns * 44)
  let out = ''
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * turns * 2 * Math.PI
    const x = r * s - d * (Math.sin(s + phase) - Math.sin(phase))
    const y = cy - d * Math.cos(s + phase)
    out += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return out
}

const THREADS = [
  { d: 46, turns: 5, phase: 0.4, cy: 112, w: 1.7, o: 1 },
  { d: 40, turns: 3.5, phase: 2.2, cy: 108, w: 1.1, o: 0.7 },
  { d: 22, turns: 7.5, phase: 4.1, cy: 116, w: 0.8, o: 0.45 },
]

const SVG =
  `<svg xmlns='http://www.w3.org/2000/svg' width='${W}' height='${H}' viewBox='0 0 ${W} ${H}'>` +
  `<g fill='none' stroke='black' stroke-linecap='round' stroke-linejoin='round'>` +
  THREADS.map((t) => `<path d='${trochoid(t.turns, t.d, t.phase, t.cy)}' stroke-width='${t.w}' stroke-opacity='${t.o}'/>`).join('') +
  `</g></svg>`

export const THREAD_MASK = `url("data:image/svg+xml,${encodeURIComponent(SVG)}")`

/** เส้นด้าย 2 ชั้น: ตัวจริง + แสงเรืองเบลอ (เห็นเฉพาะโหมดมืด) */
export function NameCardThreads() {
  const style = { ['--nc-thread' as string]: THREAD_MASK }
  return (
    <>
      <span aria-hidden className="namecard-threads namecard-glow" style={style}>
        <span className="namecard-thread" />
      </span>
      <span aria-hidden className="namecard-threads" style={style}>
        <span className="namecard-thread" />
      </span>
    </>
  )
}

/** ลายกุหลาบ guilloche (เหมือนลายกันปลอมบนธนบัตร) เส้นบางไล่สี ซ้อนอยู่หลังรูปโปรไฟล์ */
export function NameCardRosette() {
  const id = useId()
  return (
    <svg aria-hidden focusable="false" viewBox="-100 -100 200 200" className="namecard-rosette">
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="-100" y1="-100" x2="100" y2="100">
          <stop offset="0" style={{ stopColor: 'rgb(var(--m))' }} />
          <stop offset=".5" style={{ stopColor: 'rgb(var(--m2))' }} />
          <stop offset="1" style={{ stopColor: 'rgb(var(--m3))' }} />
        </linearGradient>
      </defs>
      <g fill="none" stroke={`url(#${id})`} strokeWidth="1" vectorEffect="non-scaling-stroke">
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse key={i} rx="92" ry="34" transform={`rotate(${i * 15})`} vectorEffect="non-scaling-stroke" />
        ))}
        <circle r="92" vectorEffect="non-scaling-stroke" />
        <circle r="58" strokeOpacity=".6" vectorEffect="non-scaling-stroke" />
        <circle r="30" strokeOpacity=".4" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  )
}
