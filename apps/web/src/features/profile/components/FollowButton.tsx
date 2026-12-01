'use client'
// วางที่ src/features/profile/components/FollowButton.tsx
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getT, type Locale } from '@/lib/i18n'
import { getEngagementDict } from '@/lib/i18n/engagement/engagement'
import { setFollow, type EngageResult } from '@/features/engagement/lib/actions'

export function FollowButton({ locale, targetUserId, name, initial, loggedIn, loginHref }: {
  locale: Locale
  targetUserId: string
  name: string // pen_name ใช้ใน aria-label / ข้อความแจ้ง
  initial: boolean // สถานะจาก server (getViewerArticleState / getViewerFollows)
  loggedIn: boolean
  loginHref: string
}) {
  const t = getT(locale)
  const x = getEngagementDict(locale)
  const router = useRouter()
  const [on, setOn] = useState(initial)
  const [msg, setMsg] = useState('')
  const busy = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  // server ส่งค่าใหม่มา (router.refresh / เปลี่ยนหน้า) ให้ตามค่าจริง
  useEffect(() => { setOn(initial) }, [initial])

  const flash = (text: string) => {
    clearTimeout(timer.current)
    setMsg(text)
    timer.current = setTimeout(() => setMsg(''), 1800)
  }

  const toggle = async () => {
    if (!loggedIn) { router.push(loginHref); return }
    if (busy.current) return
    busy.current = true
    const was = on
    const next = !was
    setOn(next) // optimistic

    let r: EngageResult
    try { r = await setFollow(targetUserId, next) }
    catch { r = { ok: false, code: 'error' } }

    if (r.ok) {
      setOn(r.on)
      flash(r.on ? x.followingNow(name) : x.unfollowedNow(name))
      router.refresh() // ให้ตัวเลขผู้ติดตามบนโปรไฟล์ตามค่าจริง
    } else {
      setOn(was)
      if (r.code === 'login') router.push(loginHref)
      else flash(r.code === 'rate_limited' ? x.slow : r.code === 'not_found' ? x.goneWriter : x.actFailed)
    }
    busy.current = false
  }

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        aria-label={on ? x.unfollowAria(name) : x.followAria(name)}
        className={`btn ${on ? 'btn-ghost' : 'btn-primary'}`}
      >
        {on ? t.followed : t.follow}
      </button>
      <span
        role="status"
        aria-live="polite"
        className={`pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-fg shadow-lg transition-opacity duration-200 motion-reduce:transition-none ${msg ? 'opacity-100' : 'opacity-0'}`}
      >
        {msg}
      </span>
    </span>
  )
}