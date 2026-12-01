'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'
import { useToast } from '@/components/ui/Toast'
import { deleteSharePreset, listSharePresets, saveSharePreset, type SharePreset } from '@/features/articles/lib/share/share-actions'
import { styleFromQuery, styleQuery, type ShareStyle } from '@/features/articles/lib/share/share-options'
import { SharePlusBadge } from './SharePlusBadge'
import { ShareT } from '@/lib/i18n/articles/share'

const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))] focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))]'

/** สไตล์ของฉัน (Plus: share.presets): บันทึก/ใช้/ลบ ชุดตั้งค่าการ์ด (ไม่รวมท่อนที่เลือก) */
export function SharePresets({ open, enabled, loggedIn, style, onApply, onLocked, t }: {
    open: boolean; enabled: boolean; loggedIn: boolean; style: ShareStyle; onApply: (s: ShareStyle) => void; onLocked: () => void; t: ShareT
}) {
    const p = t.plusT
    const { showToast } = useToast()
    const [list, setList] = useState<SharePreset[] | null>(null)
    const [naming, setNaming] = useState(false)
    const [name, setName] = useState('')
    const [busy, setBusy] = useState(false)

    useEffect(() => {
        if (!open || !enabled || list) return
        let live = true
        listSharePresets().then((r) => { if (live) setList(r) }).catch(() => { if (live) setList([]) })
        return () => { live = false }
    }, [open, enabled, list])

    const submit = async (e: FormEvent) => {
        e.preventDefault()
        if (busy || !name.trim()) return
        setBusy(true)
        const r = await saveSharePreset(name, styleQuery(style)).catch(() => ({ ok: false as const, error: 'failed' as const }))
        setBusy(false)
        if (r.ok) {
            setList((cur) => [...(cur ?? []).filter((x) => x.id !== r.preset.id), r.preset])
            setNaming(false); setName(''); showToast(p.presetSaved, 'success')
        } else showToast(r.error === 'limit' ? p.presetLimit : r.error === 'auth' ? p.presetLogin : r.error === 'plus' ? t.plusHint : p.presetFail, 'error')
    }
    const remove = async (id: string) => {
        const prev = list
        setList((cur) => (cur ?? []).filter((x) => x.id !== id))
        if (await deleteSharePreset(id).catch(() => false)) showToast(p.presetDeleted, 'success')
        else { setList(prev); showToast(p.presetFail, 'error') }
    }

    if (!enabled) {
        return (
            <button type="button" onClick={onLocked} className={`touch-manipulation flex w-full items-center justify-between gap-2 rounded-[16px] border border-dashed border-text/30 px-3.5 py-3 text-left text-sm transition-colors hover:border-text/60 ${ring}`}>
                <span><span className="font-medium">{p.presets}</span><span className="block text-xs text-text/65">{p.presetsHint}</span></span>
                <SharePlusBadge label={t.plus} />
            </button>
        )
    }

    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-text/70">{p.presets}</div>
                {!naming && (
                    <Tooltip content={loggedIn ? undefined : p.presetLogin} describe={false} portal>
                        <button type="button" disabled={!loggedIn} onClick={() => setNaming(true)}
                        className={`touch-manipulation rounded-[8px] px-2 py-0.5 text-xs font-medium underline decoration-text/40 underline-offset-2 hover:decoration-text disabled:no-underline disabled:opacity-40 ${ring}`}>
                        {p.presetSave}
                    </button>
                    </Tooltip>
                )}
            </div>

            {naming && (
                <form onSubmit={submit} className="mb-2 flex gap-1.5">
                    <label className="sr-only" htmlFor="share-preset-name">{p.presetName}</label>
                    <input id="share-preset-name" name="preset-name" autoComplete="off" autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} placeholder={`${p.presetName}…`}
                        className="min-w-0 flex-1 rounded-[8px] border border-text/25 bg-transparent px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--text))]" />
                    <button type="submit" disabled={busy || !name.trim()} className={`touch-manipulation rounded-[8px] bg-[rgb(var(--primary))] px-3 py-1.5 text-sm font-semibold text-[rgb(var(--primary-fg))] disabled:opacity-50 ${ring}`}>{p.presetSave}</button>
                    <button type="button" aria-label={t.clear} onClick={() => { setNaming(false); setName('') }} className={`grid h-9 w-9 touch-manipulation place-items-center rounded-[8px] bg-text/[0.09] hover:bg-text/[0.18] ${ring}`}>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                </form>
            )}

            {list === null ? (
                <div className="h-8 animate-pulse rounded-[8px] bg-text/[0.07] motion-reduce:animate-none" aria-hidden />
            ) : list.length === 0 ? (
                <p className="text-xs text-text/65">{p.presetEmpty}</p>
            ) : (
                <ul className="flex flex-wrap gap-1.5">
                    {list.map((x) => (
                        <li key={x.id} className="inline-flex max-w-full items-center overflow-hidden rounded-[8px] bg-text/[0.09]">
                            <button type="button" onClick={() => onApply(styleFromQuery(x.q))} className={`touch-manipulation max-w-[10rem] truncate py-1.5 pl-3 pr-2 text-sm font-medium transition-colors hover:bg-text/[0.12] ${ring}`}>{x.name}</button>
                            <button type="button" aria-label={`${p.presetDelete}: ${x.name}`} onClick={() => remove(x.id)} className={`grid h-full w-7 touch-manipulation place-items-center self-stretch text-text/60 transition-colors hover:bg-text/[0.14] hover:text-[rgb(var(--danger-text))] ${ring}`}>
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
