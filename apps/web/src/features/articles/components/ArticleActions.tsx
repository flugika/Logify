'use client'
// วางที่ src/features/articles/components/ArticleActions.tsx
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Icon, type IconName } from '@/components/ui/Icon'
import { Tooltip } from '@/components/ui/Tooltip'
import { getT, type Locale } from '@/lib/i18n'
import { getEngagementDict } from '@/lib/i18n/engagement/engagement'
import { deleteArticle } from '@/features/articles/lib/actions'
import { setLike, setSave, type EngageResult } from '@/features/engagement/lib/actions'
import { ReportButton } from '@/features/articles/components/ReportButton'
import { ShareSheet } from '@/features/articles/components/ShareSheet'
import { ShareStats } from '@/features/articles/components/ShareStats'
import { getShareStatsT } from '@/lib/i18n/articles/share-stats'
import type { ShareUnit } from '@/features/articles/lib/share/share-units'
import type { ShareEntitlements } from '@/features/articles/lib/share/share-entitlement'
import { trackShare } from '@/features/articles/lib/share/share-actions'

type ReportProps = Omit<React.ComponentProps<typeof ReportButton>, 'trigger'>

// ปุ่มในแถบ: ไม่ใช้ .btn (ยกตัวตอน hover ไม่เหมาะกับแถบลอย)
// ขนาดสัมผัส 44px, ไม่ transition: all, เคารพ reduced-motion
// สถานะ active (.act-on) อยู่ใน act-active.css (วางต่อท้าย globals.css)
const ACT =
  'group/act relative inline-flex h-11 min-w-11 touch-manipulation items-center justify-center gap-1.5 rounded-full px-3 text-sm font-semibold ' +
  'text-text/70 transition-[background-color,color,box-shadow,transform] duration-200 motion-reduce:transition-none ' +
  'hover:bg-text/10 hover:text-text active:scale-90 motion-reduce:active:scale-100 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60'

type ActProps = {
  icon: IconName
  label: string
  on?: boolean
  color?: string
  count?: { n: number; text: string }
  onClick: () => void
  burst?: boolean
  kind?: 'like' | 'save'
  fx?: boolean // เล่นอนิเมชันเฉพาะหลังผู้ใช้กดเอง (ไม่เล่นตอนโหลดหน้าที่ถูกใจ/บันทึกไว้แล้ว)
}

// ตัวเลขเลื่อนขึ้นเมื่อเพิ่ม เลื่อนลงเมื่อลด (ไม่เล่นตอน mount)
function Count({ n, text }: { n: number; text: string }) {
  const prev = useRef(n)
  const dir = n === prev.current ? undefined : n > prev.current ? 'up' : 'down'
  useEffect(() => { prev.current = n }, [n])
  return (
    <span aria-hidden className="act-count">
      <span key={text} data-dir={dir} className="act-count-n">{text}</span>
    </span>
  )
}

function Act({ icon, label, on, color, count, onClick, burst, kind, fx }: ActProps) {
  const play = !!on && !!fx
  const style = on && color
    ? { ['--act' as string]: `var(${color})`, ['--burst' as string]: `rgb(var(${color}))` }
    : undefined
  return (
    // aria-label มีอยู่แล้ว จึง describe={false} กัน screen reader อ่านซ้ำ
    <Tooltip content={label} describe={false}>
      <button
        type="button"
        onClick={onClick}
        aria-pressed={on}
        aria-label={count ? `${label}, ${count.text}` : label}
        style={style}
        className={`${ACT} ${on && color ? 'act-on' : ''}`}
      >
        {play && <span key="ring" aria-hidden className="act-ring" />}
        <span key={on ? 'on' : 'off'} className={`relative grid place-items-center ${play ? (kind === 'save' ? 'act-drop' : 'act-pop') : ''}`}>
          <Icon name={icon} filled={on} />
          {burst && play && (
            <span aria-hidden className="act-burst">
              {Array.from({ length: 6 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 60}deg` }} />)}
            </span>
          )}
        </span>
        {count && <Count n={count.n} text={count.text} />}
      </button>
    </Tooltip>
  )
}

const Divider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-text/15" />

const TrashIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
    <path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" />
  </svg>
)

const EditIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden>
    <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)

// deleteId: ส่งมาเฉพาะเจ้าของบทความ (คู่กับ editHref)
// initial: สถานะของผู้ดูจาก server (getViewerArticleState) ถ้ายังไม่ล็อกอินเป็น false ทั้งคู่
export function ArticleActions({ articleId, slug, author, units, hasMusic = true, plus, likes, locale, title, editHref, deleteId, report, loggedIn, loginHref, initial }: {
  articleId: string
  slug: string
  units: ShareUnit[] // ท่อนที่เลือกแชร์ได้ (ว่าง = แชร์ลิงก์แบบเดิม)
  author: string
  hasMusic?: boolean
  plus: ShareEntitlements
  likes: number; locale: Locale; title: string; editHref?: string; deleteId?: string
  report?: ReportProps
  loggedIn: boolean
  loginHref: string
  initial: { liked: boolean; saved: boolean }
}) {
  const t = getT(locale)
  const x = getEngagementDict(locale)
  const router = useRouter()
  const [liked, setLiked] = useState(initial.liked)
  const [saved, setSaved] = useState(initial.saved)
  const [likeCount, setLikeCount] = useState(likes)
  const [fx, setFx] = useState({ like: false, save: false })
  const [msg, setMsg] = useState('')
  const [armed, setArmed] = useState(false)
  const [shown, setShown] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [shareUrl, setShareUrl] = useState('')
  const [deleting, startDelete] = useTransition()
  const dock = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const armTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const busy = useRef({ like: false, save: false })
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(armTimer.current) }, [])

  // ถ้า server ส่งค่าใหม่มา (เช่น router.refresh หรือเปลี่ยนบทความ) ให้ตามค่าจริง
  useEffect(() => { setLiked(initial.liked) }, [initial.liked])
  useEffect(() => { setSaved(initial.saved) }, [initial.saved])
  useEffect(() => { setLikeCount(likes) }, [likes])

  // โผล่เมื่อเลื่อนลงมาอ่านแล้ว + ความคืบหน้าการอ่าน (เขียนผ่าน CSS var ไม่ re-render ทุกเฟรม)
  useEffect(() => {
    let raf = 0
    const tick = () => {
      raf = 0
      const y = window.scrollY
      const max = document.documentElement.scrollHeight - window.innerHeight
      dock.current?.style.setProperty('--prog', String(max > 0 ? Math.min(1, Math.max(0, y / max)) : 0))
      // หน้าสั้นที่เลื่อนได้น้อยกว่าเกณฑ์ ให้โชว์เลย ไม่งั้นแถบจะไม่มีวันโผล่
      setShown(y > 280 || max <= 360)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(tick) }
    tick()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  const nf = useMemo(
    () => new Intl.NumberFormat(locale === 'th' ? 'th-TH' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 }),
    [locale],
  )

  const flash = (text: string) => {
    clearTimeout(timer.current)
    setMsg(text)
    timer.current = setTimeout(() => setMsg(''), 1800)
  }

  // แชร์ลิงก์แบบเดิม (ใช้เมื่อบทความไม่มีข้อความให้เลือก)
  const shareLink = async () => {
    const url = `${location.origin}${location.pathname}?s=link`
    if (navigator.share) {
      try { await navigator.share({ title, url }); void trackShare(articleId, 'link'); return } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
      }
    }
    try { await navigator.clipboard.writeText(url); flash(t.copied); void trackShare(articleId, 'link') } catch { }
  }

  const share = () => {
    if (units.length === 0) { void shareLink(); return }
    setShareUrl(`${location.origin}${location.pathname}?s=link`)
    setShareOpen(true)
  }

  // กดแล้วเปลี่ยนทันที (optimistic) → ส่งสถานะที่ต้องการไปที่ server → ใช้ค่าที่ server ยืนยัน
  // ล้มเหลว = ย้อนกลับ + แจ้งเตือน / ยังไม่ล็อกอิน = พาไปหน้า login (กลับมาหน้าเดิมผ่าน next)
  const engage = async (kind: 'like' | 'save') => {
    if (!loggedIn) { router.push(loginHref); return }
    if (busy.current[kind]) return
    busy.current[kind] = true

    const was = kind === 'like' ? liked : saved
    const wasCount = likeCount
    const next = !was
    setFx((f) => ({ ...f, [kind]: true }))
    if (next && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(8)
    if (kind === 'like') { setLiked(next); setLikeCount((n) => Math.max(0, n + (next ? 1 : -1))) }
    else setSaved(next)

    let r: EngageResult
    try { r = await (kind === 'like' ? setLike : setSave)(articleId, next) }
    catch { r = { ok: false, code: 'error' } }

    if (r.ok) {
      if (kind === 'like') { setLiked(r.on); setLikeCount(r.count) } else { setSaved(r.on); flash(r.on ? x.saved : x.unsaved) }
    } else {
      if (kind === 'like') { setLiked(was); setLikeCount(wasCount) } else setSaved(was)
      if (r.code === 'login') router.push(loginHref)
      else flash(r.code === 'rate_limited' ? x.slow : r.code === 'not_found' ? x.goneArticle : x.actFailed)
    }
    busy.current[kind] = false
  }

  const onDelete = () => {
    if (!deleteId || deleting) return
    if (!armed) {
      setArmed(true)
      clearTimeout(armTimer.current)
      armTimer.current = setTimeout(() => setArmed(false), 4000)
      return
    }
    clearTimeout(armTimer.current)
    startDelete(async () => {
      const r = await deleteArticle(deleteId)
      if (r.ok) { router.replace(`/${locale}/me`); router.refresh() }
      else { setArmed(false); flash(x.failed) }
    })
  }

  const owner = Boolean(editHref || deleteId)
  const [statsOpen, setStatsOpen] = useState(false)

  return (
    <>
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-3">
      <div ref={dock} data-show={shown} className="act-dock pointer-events-auto relative">
        <span
          role="status"
          aria-live="polite"
          className={`pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-fg shadow-lg transition-[opacity,transform] duration-200 motion-reduce:transition-none ${msg ? 'translate-y-0 opacity-100' : 'translate-y-1 opacity-0'}`}
        >
          {msg}
        </span>

        <div className="act-bar flex items-center gap-0.5 p-1.5" role="toolbar" aria-label={title}>
          {/* เส้นความคืบหน้าอยู่ "ในแถบ" (clip ตามขอบมน) */}
          <span aria-hidden className="act-progress" />

          <Act kind="like" fx={fx.like} icon="heart" label={t.like} on={liked} color="--c-wine" burst count={{ n: likeCount, text: nf.format(likeCount) }} onClick={() => engage('like')} />
          <Act kind="save" fx={fx.save} icon="bookmark" label={t.save} on={saved} color="--c-teal" onClick={() => engage('save')} />
          <Act icon="share" label={t.share} onClick={share} />

          {owner && <Divider />}

          {owner && (
            <Tooltip content={getShareStatsT(locale).open} describe={false}>
              <button type="button" onClick={() => setStatsOpen(true)} className={ACT} aria-label={getShareStatsT(locale).open}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 20V11M12 20V5M19 20v-6" /></svg>
              </button>
            </Tooltip>
          )}
          {editHref && (
            <Tooltip content={t.articles.editArticle} describe={false}>
              <Link href={editHref} className={ACT} aria-label={t.articles.editArticle}>
                <EditIcon />
              </Link>
            </Tooltip>
          )}
          {deleteId && (
            // armed แล้วข้อความบนปุ่มบอกอยู่แล้ว จึงปิด tooltip (wrapper ยังอยู่ โฟกัสไม่หลุด)
            <Tooltip content={x.del} describe={false} disabled={armed || deleting}>
              <button
                type="button"
                onClick={onDelete}
                onBlur={() => { if (!deleting) { clearTimeout(armTimer.current); setArmed(false) } }}
                disabled={deleting}
                aria-label={armed ? x.confirm : x.del}
                style={armed ? { color: 'rgb(var(--danger-text))', backgroundColor: 'rgb(var(--danger) / .14)' } : undefined}
                className={`${ACT} disabled:opacity-50`}
              >
                <TrashIcon />
                {armed && <span className="whitespace-nowrap">{deleting ? x.deleting : x.confirm}</span>}
              </button>
            </Tooltip>
          )}

          {report && (
            <>
              <Divider />
              <ReportButton {...report} trigger={(open) => (
                <Act icon="flag" label={report.labels.report} onClick={open} />
              )} />
            </>
          )}
        </div>
      </div>
    </div>
    {owner && <ShareStats open={statsOpen} onClose={() => setStatsOpen(false)} articleId={articleId} t={getShareStatsT(locale)} locale={locale} />}
    {units.length > 0 && (
      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={slug}
        url={shareUrl}
        title={title}
        author={author}
        units={units}
        locale={locale}
        hasMusic={hasMusic}
        plus={plus}
        loggedIn={loggedIn}
        onTrack={(action, meta) => { void trackShare(articleId, action, meta) }}
        t={getT(locale).shareDict}
      />
    )}
    </>
  )
}
