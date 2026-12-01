'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

const HREF = { light: '/favicon/icon-light.png', dark: '/favicon/icon-dark.png' } as const

function currentTheme(): 'light' | 'dark' {
  const t = document.documentElement.dataset.theme
  if (t === 'light' || t === 'dark') return t
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function apply() {
  const href = HREF[currentTheme()]
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')
  if (links.length === 0) {
    const l = document.createElement('link')
    l.rel = 'icon'
    l.type = 'image/png'
    l.href = href
    document.head.appendChild(l)
    return
  }
  links.forEach((l) => {
    if (l.getAttribute('type') !== 'image/png') l.type = 'image/png'
    l.removeAttribute('sizes')
    if (l.getAttribute('href') !== href) l.setAttribute('href', href)
  })
}

/**
 * สลับ favicon ตามธีมของเว็บ (data-theme) และตาม OS เมื่อเป็นโหมด system
 * Next จะเขียน <link rel="icon"> ใน <head> ใหม่ทุกครั้งที่เปลี่ยนหน้า (ทับค่าที่ตั้งไว้)
 * จึงเฝ้าดู <head> ด้วย แล้วตั้งค่าซ้ำทันที (ตั้งเฉพาะเมื่อ href ต่างจากที่ควรเป็น จึงไม่วนลูป)
 * ค่าตั้งต้นตอนโหลดหน้าจริงมาจาก generateMetadata ใน layout (อ่านคุกกี้ theme) จึงไม่กะพริบ
 */
export function ThemeFavicon() {
  const pathname = usePathname()

  useEffect(() => {
    apply()
    const theme = new MutationObserver(apply)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const head = new MutationObserver(apply)
    head.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] })
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => { theme.disconnect(); head.disconnect(); mq.removeEventListener('change', apply) }
  }, [])

  useEffect(() => { apply() }, [pathname])

  return null
}