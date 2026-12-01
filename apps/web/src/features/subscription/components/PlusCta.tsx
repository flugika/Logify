import Link from 'next/link'
import { PlusIcon } from './PlusIcons'

/**
 * ปุ่มชวนสมัคร Plus: ฟอยล์ไล่สีแบรนด์ + ดาว + แสงกวาดผ่านเป็นจังหวะ (ปิดเองเมื่อผู้ใช้ตั้ง reduced-motion)
 * ใช้ซ้ำทุกจุดให้จำได้ว่า "ปุ่มนี้คือ Plus" — sm = แถบบน, md = โปรไฟล์/ฟุตเตอร์
 */
export function PlusCta({ href, label, ariaLabel, size = 'md', iconOnlyOnMobile = false, className = '' }: {
  href: string
  label: string
  ariaLabel?: string
  size?: 'sm' | 'md'
  iconOnlyOnMobile?: boolean
  className?: string
}) {
  return (
    <Link href={href} aria-label={ariaLabel} className={`btn plus-cta ${size === 'sm' ? 'btn-sm' : ''} ${className}`}>
      <PlusIcon name="star" size={size === 'sm' ? 14 : 16} className="plus-cta-star" />
      <span className={iconOnlyOnMobile ? 'max-sm:sr-only' : undefined}>{label}</span>
    </Link>
  )
}
