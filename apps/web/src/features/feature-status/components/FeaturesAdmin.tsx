'use client'
import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { getT, type Locale } from '@/lib/i18n'
import type { Status } from '@/lib/feature-status/catalog'
import { type FeaturesAdminDict } from '@/lib/i18n/feature-status/admin'
import { setFeatureStatus } from '../lib/admin-actions'

export type AdminItem = { key: string; name: string; group: 'plus' | 'site'; status: Status; reason: string; until: string }

const TONE: Record<Status, 'live' | 'soon' | 'off'> = { live: 'live', coming_soon: 'soon', off: 'off' }
const OPTIONS: { value: Status; label: string }[] = [
    { value: 'live', label: 'live' },
    { value: 'coming_soon', label: 'soon' },
    { value: 'off', label: 'off' },
]
const effUntil = (s: Status, u: string) => (s === 'off' ? u : '')

function Row({ item, t, flash, onResult }: { item: AdminItem; t: FeaturesAdminDict; flash: boolean | undefined; onResult: (key: string, ok: boolean) => void }) {
    const [status, setStatus] = useState<Status>(item.status)
    const [reason, setReason] = useState(item.reason)
    const [until, setUntil] = useState(item.until)
    const [noteOpen, setNoteOpen] = useState(false)
    const noteRef = useRef<HTMLInputElement>(null)
    const [pending, start] = useTransition()
    const dirty = status !== item.status || reason !== item.reason || effUntil(status, until) !== effUntil(item.status, item.until)
    const showNote = noteOpen || reason !== ''
    useEffect(() => { if (noteOpen) noteRef.current?.focus() }, [noteOpen])
    const save = () => start(async () => {
        const r = await setFeatureStatus({ key: item.key, status, reason, until: status === 'off' && until ? until : null })
        onResult(item.key, r.ok)
    })
    const desc: Record<Status, string> = { live: t.liveDesc, coming_soon: t.soonDesc, off: t.offDesc }
    return (
        <li className="fs-row" data-tone={TONE[status]} data-dirty={dirty || undefined}>
            <form className="fs-form" onSubmit={(e) => { e.preventDefault(); if (dirty && !pending) save() }}>
                <div className="fs-id">
                    <p className="fs-name">{item.name}</p>
                    <p className="fs-key">{item.key}</p>
                </div>

                <div className="fs-seg" role="radiogroup" aria-label={item.key}>
                    {OPTIONS.map((o) => (
                        <label key={o.value} title={desc[o.value]}>
                            <input type="radio" name={`fs-${item.key}`} value={o.value} checked={status === o.value} onChange={() => setStatus(o.value)} />
                            <span data-tone={TONE[o.value]}><i aria-hidden="true" />{o.label}</span>
                        </label>
                    ))}
                </div>

                <div className="fs-note">
                    {showNote ? (
                        <input ref={noteRef} value={reason} onChange={(e) => setReason(e.target.value)} onFocus={() => setNoteOpen(true)} onBlur={() => { if (!reason) setNoteOpen(false) }} maxLength={200} placeholder={t.reason} aria-label={`${item.key}: ${t.reason}`} className="fs-input" />
                    ) : (
                        <button type="button" className="fs-addnote" onClick={() => setNoteOpen(true)}>
                            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                            {t.addNote}
                        </button>
                    )}
                </div>

                <div className="fs-save">
                    <span className="fs-msg" role="status" aria-live="polite">
                        {pending ? <span className="fs-msg-muted">{t.saving}…</span>
                            : flash === true ? <span className="fs-msg-ok"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>{t.saved}</span>
                                : flash === false ? <span className="fs-msg-err">{t.err}</span>
                                    : dirty ? <span className="sr-only">{t.unsaved}</span> : null}
                    </span>
                    {dirty && <button type="submit" disabled={pending} className="btn btn-sm btn-primary px-4 fs-save-btn">{t.save}</button>}
                </div>

                {status === 'off' && (
                    <label className="fs-until">
                        <span>{t.until}</span>
                        <input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className="fs-input" />
                    </label>
                )}
            </form>
        </li>
    )
}

export function FeaturesAdmin({ locale, items }: { locale: Locale; items: AdminItem[] }) {
    const t = getT(locale).featuresAdmin
    const [filter, setFilter] = useState<Status | null>(null)
    const [q, setQ] = useState('')
    const [flash, setFlash] = useState<Record<string, boolean>>({})
    const timers = useRef<Record<string, number>>({})
    const report = useCallback((key: string, ok: boolean) => {
        setFlash((f) => ({ ...f, [key]: ok }))
        window.clearTimeout(timers.current[key])
        timers.current[key] = window.setTimeout(() => setFlash((f) => { const n = { ...f }; delete n[key]; return n }), 3000)
    }, [])
    useEffect(() => {
        const ts = timers.current
        return () => Object.values(ts).forEach((id) => window.clearTimeout(id))
    }, [])

    const count = (s: Status) => items.filter((i) => i.status === s).length
    const needle = q.trim().toLowerCase()
    const match = (i: AdminItem) => (!filter || i.status === filter) && (!needle || i.name.toLowerCase().includes(needle) || i.key.toLowerCase().includes(needle))
    const groups = (['site', 'plus'] as const)
        .map((g) => ({ g, all: items.filter((i) => i.group === g), shown: items.filter((i) => i.group === g && match(i)) }))
        .filter((x) => x.shown.length > 0)
    const tabs: { s: Status | null; label: string; n: number }[] = [
        { s: null, label: t.all, n: items.length },
        { s: 'live', label: 'live', n: count('live') },
        { s: 'coming_soon', label: 'soon', n: count('coming_soon') },
        { s: 'off', label: 'off', n: count('off') },
    ]

    return (
        <div className="fs-page">
            <header className="fs-head">
                <h1>{t.title}</h1>
                <p>{t.sub}</p>
            </header>

            <div className="fs-toolbar">
                <div className="fs-tabs" role="group" aria-label={t.filterHint}>
                    {tabs.map((x) => (
                        <button key={x.label} type="button" className="fs-tab" data-tone={x.s ? TONE[x.s] : undefined} aria-pressed={filter === x.s} onClick={() => setFilter(filter === x.s ? null : x.s)}>
                            {x.s && <i aria-hidden="true" />}{x.label}<b>{x.n}</b>
                        </button>
                    ))}
                </div>
                <label className="fs-search">
                    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                    <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label={t.search} />
                </label>
            </div>

            {groups.length === 0 && <p className="fs-empty">{t.noResults}</p>}

            {groups.map(({ g, all, shown }) => (
                <section key={g} className="fs-group">
                    <div className="fs-group-head">
                        <h2>{g === 'plus' ? t.plus : t.site}</h2>
                        <span>{shown.length === all.length ? all.length : `${shown.length} / ${all.length}`} {t.features}</span>
                    </div>
                    <ul className="fs-panel">
                        {shown.map((i) => <Row key={i.key + i.status + i.reason} item={i} t={t} flash={flash[i.key]} onResult={report} />)}
                    </ul>
                </section>
            ))}
        </div>
    )
}