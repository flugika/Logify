'use client'
import { useEffect, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'

// เปลี่ยนเลขนี้ทุกครั้งที่แก้ดีไซน์การ์ด เพื่อไม่ให้เบราว์เซอร์/CDN เสิร์ฟรูปเก่า
const CARD_V = 5

type Kind = 'square' | 'p45' | 'p34' | 'story' | 'l43'

const KINDS = [
  { k: 'square', r: 1, px: '1080×1080', label: 'cardSquare' },
  { k: 'p45', r: 4 / 5, px: '1080×1350', label: 'card45' },
  { k: 'p34', r: 3 / 4, px: '1080×1440', label: 'card34' },
  { k: 'story', r: 9 / 16, px: '1080×1920', label: 'cardStory' },
  { k: 'l43', r: 4 / 3, px: '1440×1080', label: 'card43' },
] as const

// ข้อความที่แนบไปกับลิงก์ตอนคัดลอก/แชร์: ตั้งใจให้เป็นภาษาอังกฤษภาษาเดียวทุก locale
const shareLines = (name: string) => [`${name} on Logify — stories with a soundtrack ✦`]
const shareMessage = (name: string, url: string) => [...shareLines(name), url].join('\n')

const ShareIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
)

const CopyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
    <rect x="9" y="9" width="11" height="11" rx="2.5" /><path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </svg>
)

// กรอบเล็กสัดส่วนจริงของการ์ด ให้เห็นรูปทรงก่อนเลือก
const RatioIcon = ({ r }: { r: number }) => {
  const w = r >= 1 ? 20 : Math.round(20 * r)
  const h = r >= 1 ? Math.round(20 / r) : 20
  return (
    <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center">
      <span className="block rounded-[3px] border-2 border-current" style={{ width: w, height: h }} />
    </span>
  )
}

export function ShareButton({ locale, username, name }: { locale: Locale; username: string; name: string }) {
  const p = getT(locale).profileDict
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState<Kind>('square')
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [canNative, setCanNative] = useState(false)
  const [url, setUrl] = useState('')

  useEffect(() => {
    setCanNative(typeof navigator !== 'undefined' && !!navigator.share)
    setUrl(`${window.location.origin}/${locale}/u/${username}`)
  }, [locale, username])

  const cur = KINDS.find((x) => x.k === kind)!
  const cardUrl = (extra = '') => `/api/profile-card/${username}?kind=${kind}&locale=${locale}&v=${CARD_V}${extra}`
  const pick = (k: Kind) => { if (k !== kind) { setKind(k); setState('loading') } }
  const openModal = () => { setState('loading'); setOpen(true) }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareMessage(name, url))
      showToast(p.linkCopied, 'success')
    } catch {
      showToast(p.copyFailed, 'error')
    }
  }
  async function share() {
    if (!canNative) return copy()
    try {
      await navigator.share({ title: name, text: shareLines(name).join('\n'), url })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') copy()
    }
  }
  function download() {
    const a = document.createElement('a')
    a.href = cardUrl('&dl=1')
    a.download = ''
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const lines = shareLines(name)

  return (
    <>
      <button type="button" onClick={openModal} className="btn btn-ghost max-sm:min-h-10">
        <ShareIcon />
        {p.share}
      </button>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        size="lg"
        icon={<ShareIcon />}
        title={p.shareTitle}
        description={p.shareDesc}
        closeLabel={p.close}
        hideCancel
        secondaryText={p.downloadPng}
        onSecondary={download}
        confirmText={canNative ? p.share : p.copyLink}
        onConfirm={share}
        closeOnConfirm={false}
      >
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_12rem]">
          {/* ตัวอย่างการ์ด: กว้างตามสัดส่วนจริง ไม่มีขอบเว้นข้าง */}
          <div className="flex min-h-[12rem] items-center justify-center rounded-2xl bg-text/[0.06] p-3 ring-1 ring-text/10 sm:p-4">
            <div
              className="relative overflow-hidden rounded-xl shadow-[0_20px_40px_-20px_rgb(0_0_0/.6)] ring-1 ring-text/10"
              style={{ aspectRatio: String(cur.r), width: `min(100%, calc(46dvh * ${cur.r}))` }}
            >
              {state === 'loading' && <div aria-hidden className="absolute inset-0 animate-pulse bg-text/10 motion-reduce:animate-none" />}
              {state === 'error' ? (
                <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-text/80">{p.cardLoadFailed}</p>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={kind}
                  src={cardUrl()}
                  alt={`${name} — ${p.shareTitle}`}
                  onLoad={() => setState('ready')}
                  onError={() => setState('error')}
                  className={`h-full w-full object-cover transition-opacity duration-300 motion-reduce:transition-none ${state === 'ready' ? 'opacity-100' : 'opacity-0'}`}
                />
              )}
            </div>
          </div>

          {/* เลือกสัดส่วน: มือถือเลื่อนแนวนอนอยู่เหนือตัวอย่าง / จอใหญ่เรียงลงด้านขวา */}
          <div className="space-y-2 max-sm:order-first">
            <p className="text-xs font-semibold uppercase tracking-wide text-text/70">{p.shareFormat}</p>
            <div role="group" aria-label={p.shareFormat} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:flex-col sm:overflow-visible sm:pb-0">
              {KINDS.map((x) => {
                const on = x.k === kind
                return (
                  <button
                    key={x.k}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(x.k)}
                    className={`flex shrink-0 touch-manipulation items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors max-sm:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none ${on ? 'bg-primary text-primary-fg' : 'text-text/85 ring-1 ring-text/15 hover:bg-text/[0.08]'}`}
                  >
                    <RatioIcon r={x.r} />
                    <span className="min-w-0">
                      <span className="block whitespace-nowrap text-[13px] font-semibold leading-tight">{p[x.label]}</span>
                      <span className={`block text-[11px] leading-tight tabular-nums max-sm:hidden ${on ? 'opacity-75' : 'text-text/60'}`}>{x.px}</span>
                    </span>
                  </button>
                )
              })}
            </div>

            {/* ตัวอย่างข้อความ + ปุ่มคัดลอก: แสดงเฉพาะเครื่องที่ปุ่มล่างเป็น Share (ถ้าไม่ใช่ ปุ่มล่างคือ Copy link อยู่แล้ว จะซ้ำกัน) */}
            {canNative && url && (
              <button
                type="button"
                onClick={copy}
                aria-label={p.copyLink}
                className="group mt-1 block w-full touch-manipulation rounded-2xl bg-text/[0.06] p-3 text-left ring-1 ring-text/15 transition hover:bg-text/10 hover:ring-text/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 max-sm:hidden"
              >
                <span className="block text-[12px] leading-snug text-text/90">{lines[0]}</span>
                <span className="mt-1.5 block truncate text-[11px] text-primary underline decoration-primary/40 underline-offset-2">
                  {url.replace(/^https?:\/\//, '')}
                </span>
                <span className="mt-2.5 flex items-center gap-1.5 border-t border-text/10 pt-2 text-[11px] font-semibold text-text/75 transition-colors group-hover:text-text">
                  <CopyIcon />
                  {p.copyLink}
                </span>
              </button>
            )}
          </div>
        </div>
      </Modal>
    </>
  )
}