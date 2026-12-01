'use client'
import { useEffect, useRef, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { getMusicAdminDict } from '@/lib/i18n/music/admin'
import { parseTitle } from '../lib/parse-title'

export function TrackNameFields({ rawTitle, channel, locale, onChange }: {
    rawTitle: string | null; channel?: string | null; locale: Locale
    onChange: (v: { artist: string; title: string }) => void
}) {
    const tx = getMusicAdminDict(locale)
    const [artist, setArtist] = useState('')
    const [song, setSong] = useState('')
    const [guessed, setGuessed] = useState(false)
    const touched = useRef(false)
    const onChangeRef = useRef(onChange)
    useEffect(() => { onChangeRef.current = onChange })   // keep latest callback, declared before the effect below

    useEffect(() => {
        if (touched.current || !rawTitle) return
        const p = parseTitle(rawTitle, channel)
        setArtist(p.artist); setSong(p.song)
        setGuessed(!!p.artist)
        onChangeRef.current({ artist: p.artist, title: p.song })
    }, [rawTitle, channel])

    const set = (a: string, s: string) => { touched.current = true; setArtist(a); setSong(s); onChange({ artist: a, title: s }) }
    const input = 'w-full rounded-lg border border-text/30 bg-surface px-3 py-2 text-sm'

    return (
        <div className="space-y-2">
            {/* ซ้าย = ชื่อเพลง, ขวา = ศิลปิน (ปุ่ม ⇄ สลับค่าในสองช่อง ไม่ได้สลับตำแหน่งช่อง) */}
            <div className="grid items-end gap-2 sm:grid-cols-[1fr_auto_1fr]">
                <label className="block text-xs text-text/70">{tx.song}
                    <input className={`${input} mt-1`} value={song} onChange={(e) => set(artist, e.target.value)} />
                </label>
                <button type="button" onClick={() => set(song, artist)} className="btn btn-ghost btn-sm justify-self-center"
                    title={tx.swap} aria-label={tx.swap}>⇄</button>
                <label className="block text-xs text-text/70">{tx.artist}
                    <input className={`${input} mt-1`} value={artist} onChange={(e) => set(e.target.value, song)} />
                </label>
            </div>
            <p className="text-xs text-text/70">{guessed && !touched.current ? tx.guessHint : tx.typeHint}</p>
        </div>
    )
}