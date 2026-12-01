'use client'
// วางที่ src/features/music/lib/use-youtube-clip.ts
// engine ของ YouTube: ไม่มี UI อยู่ในนี้ จะเสียบกับ PlayerCard หรือ UI ไหนก็ได้
import { useCallback, useEffect, useRef, useState } from 'react'
import { loadYT } from '@/features/music/lib/yt-api'
import { useVolume } from '@/components/preferences/use-volume'

/* eslint-disable @typescript-eslint/no-explicit-any */
export function useYouTubeClip({ videoId, enabled, fallbackMs = 0, errorText = 'Unavailable' }: {
    videoId: string
    /** false = ยังไม่โหลด iframe (lazy จนกว่าผู้ใช้กดเปิด) */
    enabled: boolean
    /** ความยาวสำรองกรณี YouTube รายงานช้า/ไม่รายงาน */
    fallbackMs?: number
    errorText?: string
}) {
    const { vol, muted } = useVolume()
    const hostRef = useRef<HTMLDivElement>(null)
    const player = useRef<any>(null)
    const durMs = useRef(0)
    const [ready, setReady] = useState(false)
    const [playing, setPlaying] = useState(false)
    const [error, setError] = useState<string | undefined>()

    useEffect(() => {
        if (!enabled) return
        const host = hostRef.current   // (1) capture once
        if (!host) return
        let dead = false
        loadYT()
            .then((YT) => {
                if (dead) return       // (2) host is already guaranteed non-null
                const el = document.createElement('div')
                host.appendChild(el)   // (3) use the captured node
                player.current = new YT.Player(el, {
                    width: '100%', height: '100%', videoId,
                    playerVars: { autoplay: 1, controls: 0, disablekb: 1, modestbranding: 1, playsinline: 1, rel: 0, iv_load_policy: 3, fs: 0, origin: window.location.origin },
                    events: {
                        onReady: (e: any) => { durMs.current = Math.round((e.target.getDuration() || 0) * 1000); setReady(true) },
                        onStateChange: (e: any) => {
                            setPlaying(e.data === YT.PlayerState.PLAYING)
                            // จบเพลง: กลับต้นแล้วหยุด ไม่ปล่อยให้ขึ้นหน้า end-screen ของ YouTube (ไอคอน replay + วิดีโอแนะนำ)
                            if (e.data === YT.PlayerState.ENDED) {
                                try { e.target.seekTo(0, true); e.target.pauseVideo() } catch { /* destroyed */ }
                            }
                        },
                        onError: () => { setPlaying(false); setError(errorText) },
                    },
                })
            })
            .catch(() => { if (!dead) setError(errorText) })
        return () => {
            dead = true
            try { player.current?.destroy() } catch { /* already destroyed */ }
            player.current = null
            host.innerHTML = ''        // (4) use the captured node, not hostRef.current
            setReady(false); setPlaying(false); setError(undefined); durMs.current = 0
        }
    }, [enabled, videoId, errorText])

    useEffect(() => {
        const p = player.current
        if (!ready || !p) return
        p.setVolume(vol)
        if (muted) p.mute(); else p.unMute()
    }, [ready, vol, muted])

    const duration = useCallback(() => durMs.current || fallbackMs, [fallbackMs])

    const progress = useCallback(() => {
        const p = player.current
        if (!ready || !p) return 0
        try {
            if (!durMs.current) durMs.current = Math.round((p.getDuration() || 0) * 1000) // บางเพลงรายงานช้า
            const d = durMs.current || fallbackMs
            return d ? (p.getCurrentTime() * 1000) / d : 0
        } catch { return 0 }
    }, [ready, fallbackMs])

    const seekMs = useCallback((ms: number) => player.current?.seekTo(ms / 1000, true), [])
    const seekFraction = useCallback((f: number) => seekMs(f * duration()), [seekMs, duration])
    const play = useCallback(() => player.current?.playVideo(), [])
    const pause = useCallback(() => player.current?.pauseVideo(), [])
    const toggle = useCallback(() => (playing ? pause() : play()), [playing, play, pause])
    const playFrom = useCallback((ms: number) => { seekMs(ms); play() }, [seekMs, play])

    return { hostRef, ready, playing, error, progress, duration, seekMs, seekFraction, play, pause, toggle, playFrom }
}