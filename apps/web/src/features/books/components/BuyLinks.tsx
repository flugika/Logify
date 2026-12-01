import type { Locale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { formatTHB } from '../lib/shops'
import { BuyLink } from '../types';

/**
 * แถวลิงก์ซื้อแบบสารบัญ: ชื่อร้าน ····· ราคา ลิงก์ออกนอกเว็บ ไม่ส่งต่อคะแนน SEO
 * variant="inset" = อยู่ในแผงของการ์ดแล้ว ไม่ต้องมีเส้นบน-ล่างซ้ำ (ใช้ใน BookCard)
 */
export function BuyLinks({ links, locale, variant = 'list' }: { links: BuyLink[]; locale: Locale; variant?: 'list' | 'inset' }) {
  const t = getBooksDict(locale)
  if (links.length === 0) return null
  const inset = variant === 'inset'
  return (
    <ul className={inset ? 'divide-y divide-text/10' : 'divide-y divide-text/10 border-y border-text/10'}>
      {links.map((l, i) => (
        <li key={`${l.url}-${i}`}>
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer nofollow sponsored"
            className={`group flex min-h-12 touch-manipulation items-center gap-2 px-1 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${inset ? 'bk-link rounded-xl px-2' : 'rounded-lg transition-colors hover:bg-text/[0.06] motion-reduce:transition-none'}`}
          >
            <span className="max-w-[55%] shrink-0 truncate font-medium">{l.label}</span>
            <span aria-hidden="true" className="h-px min-w-4 flex-1 border-t border-dotted border-text/40" />
            {l.price != null && <span className="shrink-0 font-semibold tabular-nums">{formatTHB(l.price, locale)}</span>}
            <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-text/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none">
              <path d="M7 17 17 7M8 7h9v9" />
            </svg>
            <span className="sr-only">{t.opensNewTab}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}