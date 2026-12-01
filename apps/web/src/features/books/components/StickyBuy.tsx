'use client'
import { useEffect, useState } from 'react'

/** แถบซื้อลอยล่างจอ (มือถือเท่านั้น): โผล่เมื่อกล่องซื้อ (#buy-box) เลื่อนพ้นจอไปแล้ว */
export function StickyBuy({ href, label, price, cta }: { href: string; label: string; price: string; cta: string }) {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const target = document.getElementById('buy-box')
    if (!target) return
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0), { threshold: 0 })
    io.observe(target)
    return () => io.disconnect()
  }, [])

  return (
    <div className="bk-sticky" data-show={show} aria-hidden={!show}>
      <div className="bk-sticky-in">
        <div className="min-w-0">
          <p className="truncate text-xs text-text/70">{label}</p>
          <p className="font-serif text-lg font-bold tabular-nums">{price}</p>
        </div>
        <a href={href} target="_blank" rel="noopener noreferrer nofollow sponsored" tabIndex={show ? 0 : -1} className="btn btn-primary min-h-11 shrink-0 touch-manipulation">
          {cta}
        </a>
      </div>
    </div>
  )
}
