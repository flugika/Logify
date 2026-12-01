import Link from 'next/link'
import type { ReactNode } from 'react'
import { getSession } from '@/lib/auth/session'
import { PlusCta } from '@/features/subscription/components/PlusCta'
import { getPlusOffer } from '@/features/subscription/lib/offer'
import { LegalLinks } from '@/features/legal/components/LegalLinks'
import { getDict, type Locale } from '@/lib/i18n'
import { Logo } from '../ui/Logo'
import { BackToTop } from './BackToTop'
import { FooterWave } from './FooterWave'
import { Spotlight } from './Spotlight'

function Ico({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}

export async function Footer({ locale }: { locale: Locale }) {
  const c = getDict(locale)
  // cache ต่อ request: TopBar เรียกชุดเดียวกัน ไม่ยิง DB ซ้ำ · ผู้เยี่ยมชมไม่เรียก RPC (getEntitlements คืน guest ทันที)
  const [{ user }, plusHref] = await Promise.all([getSession(), getPlusOffer(locale)])
  const base = `/${locale}`

  // ปลายทางหลักเป็นการ์ด; ลิงก์กฎหมาย + ติดต่อทีมงานอยู่แถบล่างเป็นตัวเล็ก (กฎหมายเปิดเป็นโมดัล)
  const tiles = [
    {
      href: `${base}/library`,
      title: c.library,
      desc: c.libraryDesc,
      icon: <Ico><path d="m16 6 4 14" /><path d="M12 6v14" /><path d="M8 8v12" /><path d="M4 4v16" /></Ico>,
    },
    {
      href: `${base}/drafts`,
      title: c.drafts,
      desc: c.draftsDesc,
      icon: <Ico><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Ico>,
    },
    user
      ? {
        href: `${base}/settings/profile`,
        title: c.profile,
        desc: c.profileDesc,
        icon: <Ico><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></Ico>,
      }
      : {
        href: `${base}/login`,
        title: c.login,
        desc: c.loginDesc,
        icon: <Ico><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" /><path d="m10 17 5-5-5-5" /><path d="M15 12H3" /></Ico>,
      },
    {
      href: `${base}/support`,
      title: c.support,
      desc: c.supportDesc,
      icon: <Ico><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" /><path d="m5.6 5.6 3.9 3.9" /><path d="m14.5 14.5 3.9 3.9" /><path d="m18.4 5.6-3.9 3.9" /><path d="m9.5 14.5-3.9 3.9" /></Ico>,
    },
  ]

  return (
    <footer className="ft" aria-label="Logify">
      <div className="ft-inner">
        <div className="ft-grid">
          <div className="ft-lead">
            <Link href={base} aria-label="Logify" className="logo-link inline-flex">
              <Logo variant="full" className="h-8" />
            </Link>
            <p className="ft-headline">{c.tagline}</p>
            {/* เขียน = ปุ่มหลักเดิม · Plus = ปุ่มฟอยล์ข้างๆ (ขึ้นเฉพาะคนที่ยังไม่เป็นสมาชิกและแพ็กเกจเปิดขายแล้ว) */}
            <div className="ft-actions">
              <Link href={`${base}/write`} className="btn btn-primary ft-write">
                <Ico size={18}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></Ico>
                {c.write}
              </Link>
              {plusHref && <PlusCta href={plusHref} label={c.plusCTA} className="ft-write" />}
            </div>
          </div>

          <Spotlight className="ft-tiles">
            {tiles.map((t) => (
              <Link key={t.href} href={t.href} className="ft-tile">
                <span className="ft-tile-ico">{t.icon}</span>
                <span className="ft-tile-txt">
                  <b>{t.title}</b>
                  <small>{t.desc}</small>
                </span>
                <span className="ft-tile-go">
                  <Ico size={18}><path d="M7 17 17 7" /><path d="M8 7h9v9" /></Ico>
                </span>
              </Link>
            ))}
          </Spotlight>
        </div>

        <div className="ft-bar">
          <div className="ft-bar-l">
            <p>© {new Date().getFullYear()} Logify · {c.rights}</p>
            <LegalLinks
              locale={locale}
              navLabel={c.nav}
              labels={{ terms: c.terms, privacy: c.privacy, support: c.support }}
            />
          </div>
          <BackToTop label={c.top} />
        </div>

        <FooterWave />
      </div>
    </footer>
  )
}
