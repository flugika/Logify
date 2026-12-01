import { PlusBadge } from '@/features/subscription/components/PlusBadge';
import type { ReactNode } from 'react'

/**
 * ป้าย Plus ของหน้าแชร์: ใช้ PlusBadge ของโปรเจกต์ (ข้อความ "Plus" ตายตัวเหมือนกันทุกภาษา)
 * `label` ยังรับไว้ให้ call site เดิมไม่ต้องแก้ แต่ไม่ได้ใช้แสดงผล; className ใช้จัดตำแหน่งจากภายนอก
 */
export function SharePlusBadge({ className = '' }: { label?: ReactNode; className?: string }) {
    return <PlusBadge className={`shrink-0 ${className}`} />
}
