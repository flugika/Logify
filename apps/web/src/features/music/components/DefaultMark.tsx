// วางที่ src/features/music/components/DefaultMark.tsx
// สัญลักษณ์ "ฮุคหลัก": ดาว SVG ใช้ currentColor จึงอ่านออกทั้งบนชิปที่เลือกอยู่/ไม่ได้เลือก/badge
// ไม่ฝังข้อความ: ส่ง label จาก i18n เข้ามาเสมอ (screen reader อ่าน + hover เห็น title)
export function DefaultMark({ label, size = 12, className = '' }: { label: string; size?: number; className?: string }) {
  return (
    <span title={label} className={`inline-flex shrink-0 items-center ${className}`}>
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false">
        <path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5z" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  )
}
