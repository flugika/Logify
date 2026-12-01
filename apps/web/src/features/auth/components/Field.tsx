import type { InputHTMLAttributes, ReactNode } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> & {
    id: string
    label: string
    /** ข้อความช่วยถาวรใต้ช่อง (ไม่ใช้ placeholder แทน) */
    hint?: string
    /** error เฉพาะช่อง: แสดงใต้ช่อง */
    error?: string
    /** ทำให้ช่องเป็นสถานะ error โดยไม่แสดงข้อความซ้ำ (เช่น error รวมของฟอร์ม) */
    invalid?: boolean
    /** id ของข้อความ error ภายนอกที่ช่องนี้เกี่ยวข้อง */
    describedBy?: string
    trailing?: ReactNode
}

export function Field({ id, label, hint, error, invalid, describedBy, trailing, ...input }: Props) {
    const hintId = `${id}-hint`
    const errId = `${id}-err`
    const isInvalid = !!error || !!invalid
    const ids = [hint && hintId, error && errId, describedBy].filter(Boolean).join(' ') || undefined

    return (
        <div>
            <label htmlFor={id} className="block text-sm font-medium">{label}</label>
            <div className="relative mt-1">
                <input
                    id={id}
                    aria-invalid={isInvalid ? true : undefined}
                    aria-describedby={ids}
                    spellCheck={false}
                    autoCapitalize="none"
                    autoCorrect="off"
                    className={`w-full rounded-md border bg-surface px-3 py-2.5 ${trailing ? 'pr-11' : ''} ${isInvalid ? 'border-danger' : 'border-text/50'}`}
                    {...input}
                />
                {trailing}
            </div>
            {hint && <p id={hintId} className="mt-1 text-xs text-text/70">{hint}</p>}
            {error && <p id={errId} className="mt-1 text-sm text-danger-text">{error}</p>}
        </div>
    )
}
