'use client'
import { useEffect, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { removePushSubscription, savePushSubscription } from '../lib/actions'

type State = 'loading' | 'unsupported' | 'ios' | 'denied' | 'off' | 'on'

/** inline ตอน build; ไม่มี = ฟีเจอร์ push ปิดทั้งหมด (ไม่ให้กดแล้วพัง) */
const VAPID_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY

function key(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0))
}

/** เทียบ key ที่ subscription เดิมถูกสร้างด้วย กับ key ปัจจุบัน */
function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array) {
  if (!a || a.byteLength !== b.length) return false
  const x = new Uint8Array(a)
  return x.every((v, i) => v === b[i])
}

/**
 * สมัครด้วย key ปัจจุบัน + บันทึกฝั่ง server คืน subscription หรือ null ถ้าไม่สำเร็จ
 * ถ้ามี subscription เก่าที่ใช้ key อื่น ต้อง unsubscribe ก่อน ไม่งั้น subscribe() จะ throw InvalidStateError
 */
async function subscribeAndSave(reg: ServiceWorkerRegistration, vapid: string): Promise<PushSubscription | null> {
  const k = key(vapid)
  const old = await reg.pushManager.getSubscription()
  if (old && !sameKey(old.options.applicationServerKey, k)) await old.unsubscribe()

  let sub: PushSubscription | undefined
  try {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k })
    const j = sub.toJSON()
    const p256dh = j.keys?.p256dh
    const auth = j.keys?.auth
    const ok = !!p256dh && !!auth && await savePushSubscription({ endpoint: sub.endpoint, p256dh, auth, ua: navigator.userAgent })
    if (ok) return sub
  } catch { /* ตกลงไปล้างด้านล่าง */ }
  // ล้มกลางทาง (subscribe/บันทึก) → ไม่ทิ้ง subscription ที่ฝั่ง server ไม่รู้จัก
  await sub?.unsubscribe().catch(() => { })
  return null
}

const Bell = ({ off }: { off?: boolean }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" /><path d="M10 20a2 2 0 0 0 4 0" />
    {off && <path d="M3 3l18 18" />}
  </svg>
)

/** ขออนุญาตเมื่อผู้ใช้กดเท่านั้น (ไม่ขอตอนโหลดหน้า) */
export function PushToggle({ locale }: { locale: Locale }) {
  const c = getT(locale).noti
  const [state, setState] = useState<State>('loading')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    (async () => {
      if (!VAPID_KEY) return setState('unsupported')
      // iPadOS 13+ ส่ง UA เป็น Mac จึงตรวจจากจอสัมผัสร่วมด้วย
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
      if (ios && !standalone) return setState('ios')
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return setState('unsupported')
      if (Notification.permission === 'denied') return setState('denied')
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      let sub = await reg?.pushManager.getSubscription()
      if (reg && sub && !sameKey(sub.options.applicationServerKey, key(VAPID_KEY))) {
        // สมัครไว้ด้วย VAPID key ชุดเก่า เซิร์ฟเวอร์ส่งหาไม่ได้แล้ว
        // permission เป็น granted อยู่แล้ว จึงสมัครใหม่ได้โดยไม่ถามผู้ใช้ซ้ำ
        await removePushSubscription(sub.endpoint).catch(() => { })
        sub = Notification.permission === 'granted' ? await subscribeAndSave(reg, VAPID_KEY) : null
      }
      setState(sub ? 'on' : 'off')
    })().catch(() => setState('unsupported'))
  }, [])

  async function enable() {
    if (!VAPID_KEY) return
    setBusy(true)
    try {
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') return setState(perm === 'denied' ? 'denied' : 'off')
      const reg = await navigator.serviceWorker.register('/sw.js')
      await navigator.serviceWorker.ready
      setState((await subscribeAndSave(reg, VAPID_KEY)) ? 'on' : 'off')
    } catch {
      setState('off')
    } finally { setBusy(false) }
  }

  async function disable() {
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration('/sw.js')
      const sub = await reg?.pushManager.getSubscription()
      if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe() }
      setState('off')
    } catch {
      // ลบไม่สำเร็จ = คงสถานะ "เปิด" ไว้ ไม่แสดงว่าปิดทั้งที่ server ยังส่งอยู่
    } finally { setBusy(false) }
  }

  const on = state === 'on'
  const blocked = state === 'ios' || state === 'denied' || state === 'unsupported'
  const note = state === 'ios' ? c.push.ios : state === 'denied' ? c.push.denied : state === 'unsupported' ? c.push.unsupported : null
  const toggleable = state === 'on' || state === 'off'

  // radius: การ์ด 20px (1.25rem) − padding 12px (p-3) = ชิปไอคอน 8px (rounded-lg)
  const card = on
    ? 'bg-emerald-500/[.12] ring-emerald-500/45 shadow-[0_14px_34px_-22px_rgb(16_185_129/.9)]'
    : blocked ? 'bg-amber-500/[.09] ring-amber-500/30'
      : 'bg-text/[.05] ring-text/[.08]'
  const chip = on
    ? 'bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-[0_8px_18px_-8px_rgb(16_185_129/.9)]'
    : blocked ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
      : 'bg-text/10 text-text/55'

  return (
    <div className={`flex items-center gap-3 rounded-[1.25rem] p-3 ring-1 transition-[background-color,box-shadow] duration-300 motion-reduce:transition-none ${card}`}>
      <span aria-hidden className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg transition-colors duration-300 motion-reduce:transition-none ${chip}`}>
        <Bell off={!on} />
      </span>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{c.push.title}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs" aria-live="polite">
          {note ? (
            <span className="text-text/70">{note}</span>
          ) : (
            <>
              <span aria-hidden className="relative grid h-2 w-2 place-items-center">
                {on && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500/60 motion-reduce:animate-none" />}
                <span className={`relative h-2 w-2 rounded-full ${on ? 'bg-emerald-500' : 'bg-text/35'}`} />
              </span>
              <span className={on ? 'font-semibold text-emerald-700 dark:text-emerald-300' : 'text-text/60'}>
                {state === 'loading' ? '…' : on ? c.push.on : c.push.off}
              </span>
            </>
          )}
        </p>
      </div>

      {/* สวิตช์: เปิด = เขียวไล่สี มีเครื่องหมายถูก · ปิด = เทา ปุ่มวงกลมอยู่ซ้าย */}
      <button
        type="button" role="switch" aria-checked={on}
        aria-label={on ? c.push.disable : c.push.enable}
        disabled={!toggleable || busy}
        onClick={on ? disable : enable}
        className={`group/sw relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:transition-none motion-reduce:active:scale-100 ${on ? 'bg-gradient-to-r from-emerald-500 to-teal-500' : 'bg-text/25'}`}
      >
        <span aria-hidden className={`absolute left-0.5 top-0.5 grid h-6 w-6 place-items-center rounded-full bg-white text-emerald-600 shadow-[0_2px_6px_rgb(0_0_0/.35)] transition-transform duration-300 ease-[cubic-bezier(.3,1.5,.5,1)] motion-reduce:transition-none ${on ? 'translate-x-5' : 'translate-x-0'}`}>
          {busy ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-emerald-600/30 border-t-emerald-600 motion-reduce:animate-none" />
          ) : on ? (
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          ) : null}
        </span>
      </button>
    </div>
  )
}