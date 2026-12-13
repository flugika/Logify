import type { ErrorItem } from '../types'

/**
 * ข้อความรายงานของกลุ่ม error สำหรับวางลง GitHub issue / Discord (markdown)
 * ตั้งใจไม่ใส่ข้อมูลผู้ใช้ (ชื่อ/อีเมล) ใส่เฉพาะข้อมูลทางเทคนิคที่ผ่านการ scrub แล้ว
 */
export function formatReport(i: ErrorItem, stack: string | null): string {
  const head = `${i.name ? `${i.name}: ` : ''}${i.message}`.replace(/\s+/g, ' ').trim()
  const lines = [
    `### ${head}`,
    '',
    `- Source: ${i.kind} · Status: ${i.status} · Events: ${i.count}`,
    `- First seen: ${i.first_seen} · Last seen: ${i.last_seen}`,
    `- Release: ${i.last_release ?? '–'} · Page: ${i.last_url ?? '–'}`,
    `- Group: ${i.id}`,
  ]
  if (i.reopened_at) lines.push(`- Reopened after fix: ${i.reopened_at}`)
  if (stack) {
    const s = stack.length > 3000 ? `${stack.slice(0, 3000)}\n…` : stack
    lines.push('', '```', s, '```')
  }
  return lines.join('\n')
}
