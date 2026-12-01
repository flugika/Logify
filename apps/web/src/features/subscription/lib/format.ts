const tag = (locale: string) => (locale === 'th' ? 'th-TH' : 'en-US')

/** amount เป็นหน่วยย่อย (สตางค์) */
export const fmtMoney = (minor: number, currency: string, locale: string) =>
  new Intl.NumberFormat(tag(locale), {
    style: 'currency',
    currency: currency.toUpperCase(),
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100)

/** วันที่ตามเวลาไทย (ภาษาไทยจะเป็น พ.ศ. อัตโนมัติ) */
export const fmtDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(tag(locale), { dateStyle: 'long', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
