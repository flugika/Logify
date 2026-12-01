import type { CSSProperties } from 'react'
import type { ActivityCell } from '../lib/stats'

type Props = { cells: ActivityCell[]; weeks: number; locale: string; caption: string }

// สัปดาห์ที่มีผลงานน้อยกว่านี้ → กริดรายวันจะเป็นช่องเทาเกือบทั้งก้อน (ดูเหมือนบัญชีร้าง)
// จึงแสดงเป็นแถบรายสัปดาห์แทน: เตี้ย อ่านง่าย และเห็นเฉพาะช่วงที่เขียนจริง
const DENSE_MIN_ACTIVE_WEEKS = 5

/**
 * กราฟกิจกรรม: 1 คอลัมน์ = 1 สัปดาห์ สีตาม --a1 ที่ header ตั้งไว้
 * - เขียนสม่ำเสมอ (≥ 5 สัปดาห์): กริดรายวันแบบ GitHub 7 แถว
 * - เพิ่งเริ่มเขียน: แถบรายสัปดาห์ (สูงตามจำนวนเรื่อง) ไม่กินที่แนวตั้ง
 * ขยายเต็มความกว้างการ์ดเสมอ (คอลัมน์ 1fr) จึงใช้ได้ทั้งมือถือ แท็บเล็ต และจอใหญ่
 * ป้ายเดือนแสดงเฉพาะคอลัมน์ที่เดือนเปลี่ยน และเว้นห่างกันอย่างน้อย 3 คอลัมน์ไม่ให้ซ้อนกัน
 */
export function ActivityGrid({ cells, weeks, locale, caption }: Props) {
  const cols = { gridTemplateColumns: `repeat(${weeks}, minmax(0, 1fr))` } as CSSProperties
  const alpha = (n: number) => (n <= 0 ? undefined : n === 1 ? 0.4 : n === 2 ? 0.7 : 1)

  const weekly = Array.from({ length: weeks }, (_, c) => {
    const col = cells.slice(c * 7, c * 7 + 7)
    return { date: col[0]?.date ?? `w${c}`, n: col.reduce((s, x) => s + x.n, 0) }
  })
  const dense = weekly.filter((w) => w.n > 0).length >= DENSE_MIN_ACTIVE_WEEKS
  const maxWeek = Math.max(1, ...weekly.map((w) => w.n))

  const fmt = new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', { month: 'short', timeZone: 'UTC' })
  const changes: { col: number; month: number; label: string }[] = []
  for (let c = 0; c < weeks; c++) {
    const d = cells[c * 7]?.date
    if (!d) break
    const month = Number(d.slice(5, 7))
    if (changes.length === 0 || changes[changes.length - 1].month !== month) {
      changes.push({ col: c, month, label: fmt.format(new Date(`${d}T00:00:00Z`)) })
    }
  }
  // คอลัมน์แรกที่เดือนใหม่เริ่มในอีก 1-2 คอลัมน์: ตัดป้ายแรกทิ้ง ไม่ให้ชนกัน
  if (changes.length > 1 && changes[1].col < 3) changes.shift()
  const labels = changes.filter((m, i) => i === 0 || m.col - changes[i - 1].col >= 3)

  return (
    <figure className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl bg-text/[0.06] p-4 ring-1 ring-text/10">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div aria-hidden className="grid h-3 text-[10px] leading-none text-text/75 sm:text-[11px]" style={cols}>
          {labels.map((m) => (
            <span key={m.col} className="whitespace-nowrap" style={{ gridColumnStart: m.col + 1, gridRow: 1 }}>{m.label}</span>
          ))}
        </div>

        {dense ? (
          <div role="img" aria-label={caption} className="grid grid-flow-col grid-rows-7 gap-[3px] sm:gap-1" style={cols}>
            {cells.map((c) => {
              const a = alpha(c.n)
              return (
                <span
                  key={c.date}
                  title={`${c.date} · ${c.n}`}
                  className={`aspect-square w-full rounded-[3px] ${a ? '' : 'bg-text/10'}`}
                  style={a ? ({ background: `rgb(var(--a1) / ${a})` } as CSSProperties) : undefined}
                />
              )
            })}
          </div>
        ) : (
          <div role="img" aria-label={caption} className="grid min-h-10 flex-1 items-end gap-[3px] sm:gap-1" style={cols}>
            {weekly.map((w) => (
              <span
                key={w.date}
                title={`${w.date} · ${w.n}`}
                className={`block w-full rounded-[3px] ${w.n > 0 ? '' : 'h-1 bg-text/10'}`}
                style={w.n > 0 ? ({ height: `${Math.round(28 + 72 * (w.n / maxWeek))}%`, background: 'rgb(var(--a1))' } as CSSProperties) : undefined}
              />
            ))}
          </div>
        )}
      </div>
      <figcaption className="text-[13px] leading-snug text-text/75">{caption}</figcaption>
    </figure>
  )
}