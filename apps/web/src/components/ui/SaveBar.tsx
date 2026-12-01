'use client'
import { useEffect, useState } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'

// เตือนก่อนปิดแท็บ/รีเฟรชตอนมีข้อมูลที่ยังไม่บันทึก
// (useUnsavedChangesGuard ครอบคลุมเรื่องนี้แล้ว: ถ้าไม่มีที่ไหนเรียกใช้ตัวนี้ ลบทิ้งได้)
export function useUnsavedWarning(active: boolean) {
  useEffect(() => {
    if (!active) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [active])
}

type SaveBarProps = {
  /** แผงจะเลื่อนขึ้นมาเมื่อ true (เช่น มีการเปลี่ยนแปลง) และซ่อนลงเมื่อ false */
  visible: boolean
  /** ข้อความสถานะ เช่น "มีการเปลี่ยนแปลงที่ยังไม่บันทึก" */
  message: string
  saveLabel: string
  resetLabel?: string
  saving?: boolean
  saveDisabled?: boolean
  /** ผูกปุ่มบันทึกกับ <form id="..."> (ได้ validation + Enter ของฟอร์มครบ) */
  formId?: string
  /** ใช้เมื่อไม่ได้ผูก form */
  onSave?: () => void
  onReset?: () => void
  /** tooltip ของปุ่มรีเซ็ต (ไม่ส่ง = ไม่แสดง) */
  resetHint?: string
}

/**
 * แถบบันทึกล่างจอ: ขนาด/ระยะขอบเดียวกับแถบของ BookForm และ WriteForm
 * (กรอบ max-w-3xl, p-1.5, ปุ่มสูง h-9) + tooltip กลางของเว็บ
 */
export function SaveBar({
  visible, message, saveLabel, resetLabel, saving = false, saveDisabled = false,
  formId, onSave, onReset, resetHint,
}: SaveBarProps) {
  const canSave = visible && !saving && !saveDisabled

  // เก็บข้อความไว้จน animation ซ่อนจบ (duration-200) ค่อยล้างทิ้ง ไม่งั้นข้อความหายก่อนแผงเลื่อนลงสุด
  // ล้างจริงเพื่อให้ role="status" ประกาศใหม่ทุกครั้งที่แผงกลับมา
  const [keepText, setKeepText] = useState(visible)
  if (visible && !keepText) setKeepText(true)
  useEffect(() => {
    if (visible) return
    const id = setTimeout(() => setKeepText(false), 220)
    return () => clearTimeout(id)
  }, [visible])

  // Ctrl/Cmd + S (ข้ามตอนมี modal เปิดอยู่)
  useEffect(() => {
    if (!canSave) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (document.querySelector('[aria-modal="true"]')) return
        if (formId) (document.getElementById(formId) as HTMLFormElement | null)?.requestSubmit()
        else onSave?.()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canSave, formId, onSave])

  return (
    // wrapper ไม่รับ pointer เพื่อไม่บังเนื้อหาด้านหลัง เฉพาะ pill ที่รับ
    <div
      inert={!visible} // ซ่อนแล้วโฟกัส/อ่านด้วย screen reader ไม่ได้
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <div className="mx-auto max-w-3xl">
        <div
          role="region"
          aria-label={message}
          className={`pointer-events-auto flex items-center gap-2 rounded-full bg-surface/90 p-1.5 shadow-[0_-10px_30px_-14px_rgb(var(--text)/.45)] ring-1 ring-text/10 backdrop-blur transition-all duration-200 motion-reduce:transition-none ${visible ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}
        >
          <p role="status" className="flex min-w-0 flex-1 items-center gap-2 pl-3 text-xs text-text/70">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[rgb(var(--c-accent))] shadow-[0_0_0_3px_rgb(var(--c-accent)/.25)]" />
            <span className="truncate">{keepText ? message : ''}</span>
          </p>

          {onReset && (
            <Tooltip content={resetHint} describe={false} className="shrink-0">
              <button
                type="button"
                onClick={onReset}
                disabled={saving}
                className="btn btn-ghost btn-sm h-9 border-transparent px-4"
              >
                {resetLabel}
              </button>
            </Tooltip>
          )}

          <Tooltip content={canSave ? 'Ctrl/⌘ + S' : undefined} describe={false} className="shrink-0">
            <button
              type={formId ? 'submit' : 'button'}
              form={formId}
              onClick={formId ? undefined : onSave}
              disabled={saving || saveDisabled}
              className="btn btn-primary btn-sm h-9 px-5"
            >
              {saveLabel}
            </button>
          </Tooltip>
        </div>
      </div>
    </div>
  )
}