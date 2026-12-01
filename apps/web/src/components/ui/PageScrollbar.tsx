'use client'
import { useEffect } from 'react'

/**
 * แถบเลื่อนแบบ DOM สำหรับ Firefox (เมาส์เท่านั้น) — ทั้งหน้าเว็บและตัวเลื่อนย่อย
 * Chrome / Edge / Safari ใช้ CSS ใน globals.css อยู่แล้ว จึงไม่ทำอะไร (คืน null)
 *
 * - ตัวเลื่อนย่อยปรับตำแหน่งแถบได้ด้วย data-sb-inset (px จากขอบขวา) และ data-sb-pad-y (px เว้นบน/ล่าง)
 * - แถบ "ตามแอนิเมชัน" ของกล่องที่มันผูกอยู่: ตำแหน่ง (getBoundingClientRect รวม transform)
 *   และ opacity ที่ซ้อนกันของ ancestor ทั้งสาย จึง fade/เด้งเข้า-ออกพร้อม dropdown
 * - อยากให้กล่องเลื่อนอื่นๆ ได้แถบนี้: ใส่ data-fx-scroll
 */

const PAD = 4
const MIN_THUMB = 48
const INNER_W = 10
const INNER_INSET = 6 // ค่า default: ระยะจากขอบขวาของกล่อง (override ด้วย data-sb-inset)
const INNER_PAD_Y = 10 // ค่า default: เว้นบน/ล่าง (override ด้วย data-sb-pad-y)
const INNER = '.wf-scroll, .sel-scroll, .scroll-area, [data-fx-scroll]'
const INSTANT = 'instant' as ScrollBehavior

type Bar = { destroy: () => void }

const num = (v: string | undefined, d: number) => {
  const n = Number(v)
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d
}
const opacityOf = (cs: CSSStyleDeclaration) => {
  const v = parseFloat(cs.opacity)
  return Number.isNaN(v) ? 1 : v
}

// พื้นที่ที่ "มองเห็นจริง" + opacity รวมของ element และ ancestor ทั้งสาย
function visibleRect(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  let top = r.top
  let bottom = r.bottom
  let opacity = opacityOf(getComputedStyle(el))
  for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p)
    opacity *= opacityOf(cs)
    if (cs.overflowY === 'visible' && cs.overflowX === 'visible') continue
    const pr = p.getBoundingClientRect()
    top = Math.max(top, pr.top)
    bottom = Math.min(bottom, pr.bottom)
  }
  top = Math.max(top, 0)
  bottom = Math.min(bottom, window.innerHeight)
  return { top, bottom, height: Math.max(0, bottom - top), right: r.right, opacity }
}

function attach(scroller: HTMLElement, page: boolean): Bar {
  const tr = document.createElement('div')
  tr.className = 'psb'
  tr.setAttribute('aria-hidden', 'true')
  tr.hidden = true
  if (!page) {
    tr.dataset.in = ''
    tr.style.width = `${INNER_W}px`
    tr.style.zIndex = scroller.matches('.sel-scroll') ? '10001' : '36'
    scroller.dataset.sbOwn = ''
  }
  const rail = document.createElement('span')
  rail.className = 'psb-rail'
  const th = document.createElement('div')
  th.className = 'psb-thumb'
  tr.append(rail, th)
  document.body.appendChild(tr)

  let raf = 0
  let followRaf = 0
  let until = 0
  let drag: { y: number; top: number } | null = null

  const padY = () => (page ? 0 : num(scroller.dataset.sbPadY, INNER_PAD_Y))
  const inset = () => num(scroller.dataset.sbInset, INNER_INSET)

  let visH = 0
  const metrics = () => {
    const ch = scroller.clientHeight
    const sh = scroller.scrollHeight
    const shown = page ? ch : Math.min(ch, visH || ch)
    const trackH = page ? ch : Math.max(0, shown - padY() * 2)
    const room = Math.max(0, trackH - PAD * 2)
    const h = sh ? Math.min(room || MIN_THUMB, Math.max(MIN_THUMB, Math.round((room * shown) / sh))) : MIN_THUMB
    return { ch, sh, h, max: Math.max(1, room - h) }
  }

  const syncColors = () => {
    const cs = getComputedStyle(scroller)
    for (const k of ['--sb-a', '--sb-b', '--sb-c']) {
      const v = cs.getPropertyValue(k).trim()
      if (v) tr.style.setProperty(k, v)
    }
  }

  const paint = () => {
    raf = 0
    if (!page && !scroller.isConnected) { tr.hidden = true; return }
    let show = true
    if (!page) {
      const v = visibleRect(scroller)
      const py = padY()
      visH = v.height
      show = v.height > py * 2 + MIN_THUMB / 2
      tr.style.top = `${v.top + py}px`
      tr.style.height = `${Math.max(0, v.height - py * 2)}px`
      tr.style.left = `${v.right - INNER_W - inset()}px`
      // fade ตามกล่อง (dropdown เปิด/ปิด) — 1 = ไม่ต้องตั้ง
      tr.style.opacity = v.opacity < 0.999 ? String(v.opacity) : ''
    }
    const { ch, sh, h, max } = metrics()
    show = show && sh > ch + 1
    tr.hidden = !show
    if (!show) return
    const range = sh - ch
    const y = PAD + (range > 0 ? (scroller.scrollTop / range) * max : 0)
    th.style.setProperty('--th', `${h}px`)
    th.style.setProperty('--ty', `${y}px`)
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(paint) }

  // วาดทุกเฟรมจนกว่าจะพ้นเวลา until — ใช้ตอนกล่อง/ancestor กำลังมี animation (ไม่มี event อื่นบอกว่าขยับ)
  const follow = () => {
    followRaf = 0
    paint()
    if (performance.now() < until) followRaf = requestAnimationFrame(follow)
  }
  const track = (ms: number) => {
    until = Math.max(until, performance.now() + ms)
    if (!followRaf) followRaf = requestAnimationFrame(follow)
  }

  // animation ของ ancestor (เช่น dd-in / dd-out) หรือลูกของตัวเลื่อน → ตามต่อ
  const onAnim = (e: Event) => {
    const t = e.target as Node | null
    if (!t || !(t.contains(scroller) || scroller.contains(t))) return
    track(e.type === 'animationstart' ? 500 : 120)
  }

  // ---- ลากแท่ง / คลิกราง ----
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    if (e.target === th) {
      drag = { y: e.clientY, top: scroller.scrollTop }
      th.setPointerCapture(e.pointerId)
      tr.dataset.drag = ''
      e.preventDefault()
    } else {
      const r = th.getBoundingClientRect()
      const top = (e.clientY < r.top ? -1 : 1) * scroller.clientHeight * 0.9
      if (page) window.scrollBy({ top, behavior: 'smooth' })
      else scroller.scrollBy({ top, behavior: 'smooth' })
    }
  }
  const onMove = (e: PointerEvent) => {
    if (!drag) return
    const { ch, sh, max } = metrics()
    const top = drag.top + (e.clientY - drag.y) * ((sh - ch) / max)
    if (page) window.scrollTo({ top, behavior: INSTANT })
    else scroller.scrollTo({ top, behavior: INSTANT })
  }
  const onUp = (e: PointerEvent) => {
    drag = null
    delete tr.dataset.drag
    try { th.releasePointerCapture(e.pointerId) } catch { /* ปล่อยไปแล้ว */ }
  }

  tr.addEventListener('pointerdown', onDown)
  tr.addEventListener('pointerenter', syncColors)
  th.addEventListener('pointermove', onMove)
  th.addEventListener('pointerup', onUp)
  th.addEventListener('pointercancel', onUp)
  scroller.addEventListener('pointerenter', syncColors)
  window.addEventListener('scroll', schedule, { passive: true, capture: true })
  window.addEventListener('resize', schedule)
  if (!page) {
    document.addEventListener('animationstart', onAnim, true)
    document.addEventListener('animationend', onAnim, true)
    document.addEventListener('animationcancel', onAnim, true)
  }

  const ro = new ResizeObserver(schedule)
  ro.observe(scroller)
  if (page) ro.observe(document.body)
  let mo: MutationObserver | null = null
  if (!page) {
    mo = new MutationObserver(schedule)
    mo.observe(scroller, { childList: true, subtree: true })
  }

  syncColors()
  paint() // วาดทันที (opacity เริ่มต้นตรงกับกล่องที่เพิ่งเริ่ม animate)
  track(700) // ครอบคลุม animation เปิดที่เริ่มไปก่อนแถบเกิด

  return {
    destroy() {
      cancelAnimationFrame(raf)
      cancelAnimationFrame(followRaf)
      ro.disconnect()
      mo?.disconnect()
      scroller.removeEventListener('pointerenter', syncColors)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('animationstart', onAnim, true)
      document.removeEventListener('animationend', onAnim, true)
      document.removeEventListener('animationcancel', onAnim, true)
      delete scroller.dataset.sbOwn
      tr.remove()
    },
  }
}

export function PageScrollbar() {
  useEffect(() => {
    const firefox = typeof CSS !== 'undefined' && CSS.supports('-moz-appearance', 'none')
    if (!firefox || !window.matchMedia('(pointer: fine)').matches) return

    const root = document.documentElement
    const bars = new Map<Element, Bar>()
    let ready = false
    let started = false
    let mo: MutationObserver | null = null
    const timers: number[] = []

    const sync = () => {
      document.querySelectorAll<HTMLElement>(INNER).forEach((el) => {
        if (!bars.has(el)) bars.set(el, attach(el, false))
      })
      bars.forEach((bar, el) => {
        if (el !== root && !el.isConnected) { bar.destroy(); bars.delete(el) }
      })
    }

    const start = () => {
      if (started) return
      started = true
      root.dataset.sb = 'custom'
      bars.set(root, attach(root, true))
      // เรียก sync ทันทีใน callback (ยังอยู่ก่อน paint) ไม่รอ rAF:
      // แถบเกิดพร้อมเฟรมแรกของ dropdown และถูกเก็บก่อนเฟรมแรกหลัง unmount → ไม่มีเฟรมที่แถบลอยค้าง
      mo = new MutationObserver((recs) => {
        if (!ready) return
        for (const r of recs) {
          if (r.addedNodes.length || r.removedNodes.length) { sync(); return }
        }
      })
      mo.observe(document.body, { childList: true, subtree: true })
      ready = true
      sync()
    }
    const afterLoad = () => {
      const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
      timers.push(window.setTimeout(() => {
        if (idle) idle(start, { timeout: 1500 })
        else start()
      }, 300))
    }
    if (document.readyState === 'complete') afterLoad()
    else window.addEventListener('load', afterLoad, { once: true })

    return () => {
      window.removeEventListener('load', afterLoad)
      timers.forEach(clearTimeout)
      mo?.disconnect()
      bars.forEach((bar) => bar.destroy())
      if (started) delete root.dataset.sb
    }
  }, [])

  return null
}