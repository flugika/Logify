'use client'
import { useState } from 'react'

type Theme = 'system' | 'light' | 'dark'
type Labels = { theme: string; system: string; light: string; dark: string }
const order: Theme[] = ['system', 'light', 'dark']

// เก็บใน cookie ให้ server render ถูกตั้งแต่แรก (ไม่กะพริบ)
export function ThemeToggle({ initial, labels }: { initial: Theme; labels: Labels }) {
  const [theme, setTheme] = useState<Theme>(initial)
  const next = () => {
    const n = order[(order.indexOf(theme) + 1) % order.length]
    setTheme(n)
    document.cookie = `theme=${n}; path=/; max-age=31536000; samesite=lax`
    if (n === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.setAttribute('data-theme', n)
  }
  return (
    <button type="button" onClick={next} aria-label={`${labels.theme}: ${labels[theme]}`} className="btn btn-ghost btn-sm">
      {labels[theme]}
    </button>
  )
}