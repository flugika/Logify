import { FEATURES, type FeatureKey } from '@/lib/entitlements/catalog'
import type { Entitlements } from '@/lib/entitlements'
import type { StatusMap } from '@/lib/feature-status/catalog'
import { shortLabel } from '@/lib/feature-status/copy'
import { featureCopy, uiCopy } from '@/lib/i18n/billing/entitlements'
import { getT, type Locale } from '@/lib/i18n'
import { FEATURE_GROUPS, FEATURE_ICON, type Cell, type PlanMatrix } from '../lib/plus-features'
import { PlusIcon } from './PlusIcons'

/** status = key ที่ coming_soon / off จาก feature_status (แสดงป้ายแทนค่า ไม่โชว์ว่า "ได้" ของที่ยังไม่มี) */
type Mode =
  | { kind: 'compare'; matrix: PlanMatrix; status?: StatusMap }
  | { kind: 'status'; ent: Entitlements; status?: StatusMap }
type UI = ReturnType<typeof uiCopy>

/** โหมดเทียบ: ช่องค่าของคอลัมน์หนึ่ง (✓ / ตัวเลข / ∞ / −) พร้อมข้อความสำหรับโปรแกรมอ่านจอ */
function Value({ k, cell, ui, accent }: { k: FeatureKey; cell: Cell; ui: UI; accent?: boolean }) {
  const isLimit = FEATURES[k] === 'limit'
  if (!cell.enabled || (isLimit && (cell.value ?? 0) === 0)) {
    return (
      <span className="plus-val plus-no">
        <PlusIcon name="minus" size={16} />
        <span className="sr-only">{isLimit ? ui.none : ui.locked}</span>
      </span>
    )
  }
  if (isLimit) {
    const unlimited = cell.value === -1
    return (
      <span className={`plus-val ${accent ? 'plus-val-plus' : ''}`}>
        <span aria-hidden="true">{unlimited ? '∞' : cell.value}</span>
        <span className="sr-only">{unlimited ? ui.unlimited : `${ui.upTo} ${cell.value}`}</span>
      </span>
    )
  }
  return (
    <span className="plus-val">
      <span className={accent ? 'plus-yes' : 'plus-yes plus-yes-soft'}><PlusIcon name="check" size={14} /></span>
      <span className="sr-only">{ui.included}</span>
    </span>
  )
}

/** โหมดสถานะ (หน้าแพ็กเกจของฉัน): ใช้ได้/จำกัดเท่าไร/ต้องใช้ Plus */
function Status({ k, ent, ui }: { k: FeatureKey; ent: Entitlements; ui: UI }) {
  const f = ent.features[k]
  const on = f?.enabled === true
  if (FEATURES[k] === 'limit') {
    const n = typeof f?.value === 'number' ? f.value : 0
    if (!on || n === 0) return <span className="plus-stat plus-stat-off">{ui.none}</span>
    return <span className="plus-stat plus-stat-on">{n === -1 ? ui.unlimited : `${ui.upTo} ${n}`}</span>
  }
  return on ? (
    <span className="plus-stat plus-stat-on"><PlusIcon name="check" size={14} />{ui.included}</span>
  ) : (
    <span className="plus-stat plus-stat-off"><PlusIcon name="lock" size={14} />{ui.locked}</span>
  )
}

/** ฟีเจอร์ทั้งหมดจัดเป็นกลุ่ม มีไอคอน อ่านแล้วรู้ว่าได้อะไร (ใช้ทั้งหน้าสมัครและหน้าแพ็กเกจของฉัน) */
export function FeatureGroups({ locale, mode }: { locale: Locale; mode: Mode }) {
  const ui = uiCopy(locale)
  const t = getT(locale).billing
  const st = mode.status ?? {}

  return (
    <div className="space-y-5">
      {FEATURE_GROUPS.map((g) => {
        const gt = t.groups[g.id]
        return (
          <section key={g.id} className="plus-group" aria-labelledby={`pg-${g.id}`}>
            <header className="plus-group-head">
              <span className="plus-group-ico"><PlusIcon name={g.icon} size={20} /></span>
              <div className="min-w-0">
                <h3 id={`pg-${g.id}`} className="font-serif text-base font-bold leading-tight">{gt.title}</h3>
                <p className="mt-0.5 text-xs text-text/70">{gt.desc}</p>
              </div>
              {mode.kind === 'compare' && (
                <div className="plus-cols" aria-hidden="true">
                  <span>{t.plus.colFree}</span>
                  <span className="plus-col-plus">{t.plus.colPlus}</span>
                </div>
              )}
            </header>

            <ul>
              {g.keys.map((k) => {
                const c = featureCopy(locale, k)
                const entry = mode.kind === 'compare' ? mode.matrix[k] : undefined
                const s = st[k]
                return (
                  <li key={k} className="plus-row">
                    <span className="plus-ico"><PlusIcon name={FEATURE_ICON[k]} size={18} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{c.name}</p>
                      <p className="mt-0.5 text-xs leading-snug text-text/70">{c.blurb}</p>
                    </div>
                    <div className="plus-vals">
                      {s ? (
                        <span className="plus-stat plus-stat-off">{shortLabel(locale, s)}</span>
                      ) : mode.kind === 'status' ? (
                        <Status k={k} ent={mode.ent} ui={ui} />
                      ) : entry ? (
                        <>
                          <span className="sr-only">{t.plus.colFree}:</span>
                          <Value k={k} cell={entry.free} ui={ui} />
                          <span className="sr-only">{t.plus.colPlus}:</span>
                          <Value k={k} cell={entry.plus} ui={ui} accent />
                        </>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
