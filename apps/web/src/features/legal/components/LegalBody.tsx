import type { Locale } from '@/lib/i18n'
import { LEGAL, type LegalDoc } from '../content'

/** เนื้อหาเอกสาร (ไม่มี hook: ใช้ได้ทั้งในโมดัลและหน้า /terms /privacy) */
export function LegalBody({ locale, doc, as: H = 'h2' }: { locale: Locale; doc: LegalDoc; as?: 'h2' | 'h4' }) {
  const d = LEGAL[locale][doc]
  return (
    <article className="legal">
      <p className="legal-meta">{d.updated}</p>
      <p>{d.intro}</p>
      {d.sections.map((s) => (
        <section key={s.h}>
          <H>{s.h}</H>
          {s.p.map((t) => <p key={t}>{t}</p>)}
        </section>
      ))}
    </article>
  )
}
