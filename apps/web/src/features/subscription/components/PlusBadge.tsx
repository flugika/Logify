import { PlusIcon } from './PlusIcons'

/** ป้าย Plus: ดาว + คำว่า Plus ไล่สีแบรนด์ (soft = พื้นจางใช้ซ้ำหลายแถวได้ไม่แสบตา / solid = ฟอยล์เต็ม ใช้เป็นหัวข้อ) */
export function PlusBadge({ className = '', solid = false }: { className?: string; solid?: boolean }) {
  return (
    <span className={`plus-badge ${className}`} data-solid={solid || undefined}>
      <PlusIcon name="star" size={11} />
      Plus
    </span>
  )
}
