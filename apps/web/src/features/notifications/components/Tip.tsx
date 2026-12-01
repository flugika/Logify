import type { ReactNode } from 'react'

/** tooltip เบา ๆ ไม่พึ่งไลบรารี: ตัวปุ่มต้องมี aria-label เอง (กล่องนี้เป็นของตกแต่ง จึง aria-hidden กันอ่านซ้ำ) */
export function Tip({ label, children, side = 'bottom', disabled = false }: { label: string; children: ReactNode; side?: 'top' | 'bottom'; disabled?: boolean }) {
  if (disabled) return <>{children}</>
  return (
    <span className="nf-tip">
      {children}
      <span aria-hidden className={`nf-tipbox nf-tip-${side}`}>{label}</span>
    </span>
  )
}
