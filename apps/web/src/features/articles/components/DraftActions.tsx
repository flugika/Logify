'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui/Modal'
import { deleteDraft } from '@/features/articles/lib/actions'
import { useToast } from '@/components/ui/Toast'

type Props = {
  id: string
  title: string
  labels: {
    delete: string
    confirm: string
    cancel: string
    deleting: string
    /** ข้อความ toast หลังลบ ประกอบจากฝั่ง server: ta.draftDeleted(d.title || ta.untitled) */
    deleted: string
  }
  className?: string
}

/** ปุ่มลบ: เห็นตลอดบนทัช, เห็นตอน hover/focus บนเมาส์ · ต้องอยู่เหนือ overlay ลิงก์ของการ์ด (relative z-10) */
export function DraftActions({ id, title, labels, className = '' }: Props) {
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const router = useRouter()
  const { showToast } = useToast()

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${labels.delete}: ${title}`}
        className={`relative z-10 grid h-10 w-10 touch-manipulation place-items-center rounded-xl bg-black/60 text-white backdrop-blur-md transition-all hover:bg-[rgb(var(--danger))] hover:text-[rgb(var(--danger-fg))] focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 ${className}`}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />
        </svg>
      </button>

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        title={labels.confirm}
        description={title}
        tone="danger"
        size="sm"
        cancelText={labels.cancel}
        confirmText={labels.delete}
        loadingText={labels.deleting}
        isLoading={pending}
        closeOnConfirm={false}
        onConfirm={() =>
          start(async () => {
            const r = await deleteDraft(id)
            if (r.ok) {
              showToast(labels.deleted, 'success')
              setOpen(false)
              router.refresh()
            }
          })
        }
      />
    </>
  )
}