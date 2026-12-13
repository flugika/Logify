const tag = (locale: string) => (locale === 'th' ? 'th-TH' : 'en-US')

/** amount เป็นหน่วยย่อย (สตางค์) */
export const fmtMoney = (minor: number, currency: string, locale: string) => {
  const cur = currency.toUpperCase()
  // จำนวนทศนิยมของสกุลนั้น (THB 2, JPY 0, KWD 3) แล้วหารตามนั้น ไม่ใช่หาร 100 เสมอ
  // (สกุลที่ไม่รู้จักโยน RangeError ที่บรรทัดนี้ เหมือนเดิม)
  const digits = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits ?? 2
  const unit = 10 ** digits
  return new Intl.NumberFormat(tag(locale), {
    style: 'currency',
    currency: cur,
    maximumFractionDigits: minor % unit === 0 ? 0 : digits,
  }).format(minor / unit)
}

/** วันที่ตามเวลาไทย (ภาษาไทยจะเป็น พ.ศ. อัตโนมัติ) */
export const fmtDate = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(tag(locale), { dateStyle: 'long', timeZone: 'Asia/Bangkok' }).format(new Date(iso))
