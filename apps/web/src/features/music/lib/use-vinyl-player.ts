'use client'
// วางที่ src/features/music/lib/use-vinyl-player.ts
import { useCallback, useEffect, useRef, useState } from 'react'
import type { VinylTrack } from '@/lib/daily'
import { loadYT } from './yt-api'

export type VinylStage = 'idle' | 'loading' | 'ready' | 'error'

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

/**
 * ตัวเล่นแผ่นเสียงประจำวันผ่าน YouTube IFrame API
 * - สร้างตัวเล่นตอนผู้ใช้กดครั้งแรก (requested = true) แสดงใน panel (hostRef) ต้องมองเห็นได้ ห้ามซ่อน
 * - เล่นเฉพาะท่อน startSec–endSec จบแล้วหยุด กดอีกครั้งเริ่มท่อนใหม่
 * - fraction() ให้ UI อ่านความคืบหน้า 0–1 ผ่าน rAF ไม่ทำให้ re-render
 * - seekFraction(f) / hook(): กระโดดภายในท่อนแล้วเล่นต่อ
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function useVinylPlayer(
    track: VinylTrack | null,
    vol: number,
    muted: boolean,
    autoplay = false,
) {
    const [stage, setStageState] = useState<VinylStage>('idle')
    const [playing, setPlayingState] = useState(false)
    const [requested, setRequestedState] = useState(false)
    const [attempt, setAttempt] = useState(0)

    const hostRef = useRef<HTMLDivElement>(null)
    const player = useRef<any>(null)
    const stageRef = useRef<VinylStage>('idle')
    const playingRef = useRef(false)
    const requestedRef = useRef(false)
    const wantPlay = useRef(false)
    const ended = useRef(false)
    const volRef = useRef({ v: vol, m: muted })
    const autoplayRef = useRef(autoplay)
    autoplayRef.current = autoplay
    volRef.current = { v: vol, m: muted }

    const setStage = (s: VinylStage) => { stageRef.current = s; setStageState(s) }
    const setPlaying = (p: boolean) => { playingRef.current = p; setPlayingState(p) }
    const setRequested = (r: boolean) => { requestedRef.current = r; setRequestedState(r) }

    const applyVolume = useCallback(() => {
        const p = player.current
        if (!p || stageRef.current !== 'ready') return
        try {
            p.setVolume(clamp(volRef.current.v, 0, 100))
            if (volRef.current.m) p.mute(); else p.unMute()
        } catch { /* player not ready */ }
    }, [])

    const videoId = track?.videoId
    const startSec = track?.startSec
    const endSec = track?.endSec
    useEffect(() => {
        const host = hostRef.current
        if (!requested || !host || !videoId) return
        let dead = false
        const cleanups: Array<() => void> = []
        setStage('loading')
        ended.current = false
        const mount = document.createElement('div')
        host.appendChild(mount)

        loadYT()
            .then((YT) => {
                if (dead) return
                player.current = new YT.Player(mount, {
                    videoId,
                    width: '100%',
                    height: '100%',
                    playerVars: {
                        start: startSec, end: endSec, autoplay: 1,
                        controls: 0, disablekb: 1, iv_load_policy: 3, // ใช้ตัวควบคุมของการ์ดแทน
                        playsinline: 1, rel: 0, modestbranding: 1, origin: window.location.origin,
                    },
                    events: {
                        onReady: () => {
                            if (dead) return
                            setStage('ready')
                            applyVolume()
                            if (!wantPlay.current && !autoplayRef.current) return
                            wantPlay.current = false
                            try { player.current?.playVideo() } catch { /* blocked */ }

                            // ถ้า 800ms แล้วยังไม่เล่น แปลว่าถูกบล็อก → รอ gesture แรก
                            const timer = window.setTimeout(() => {
                                if (dead || playingRef.current) return
                                const kick = () => {
                                    cleanup()
                                    if (!dead && !playingRef.current) {
                                        try { player.current?.playVideo() } catch { /* blocked */ }
                                    }
                                }
                                const cleanup = () => {
                                    window.removeEventListener('pointerdown', kick)
                                    window.removeEventListener('keydown', kick)
                                }
                                window.addEventListener('pointerdown', kick)
                                window.addEventListener('keydown', kick)
                                cleanups.push(cleanup)
                            }, 800)
                            cleanups.push(() => window.clearTimeout(timer))
                        },
                        onStateChange: (e: { data: number }) => {
                            if (dead) return
                            if (e.data === 1) { ended.current = false; setPlaying(true) }
                            else if (e.data === 0) { ended.current = true; setPlaying(false) }
                            else if (e.data === 2) setPlaying(false)
                        },
                        onError: (e: { data: number }) => {
                            console.error('[vinyl-player] YouTube error code', e.data)
                            if (dead) return
                            wantPlay.current = false
                            setPlaying(false)
                            setStage('error')
                        },
                    },
                })
            })
            .catch((e) => {
                console.error('[vinyl-player] failed to load the YouTube IFrame API', e)
                if (!dead) setStage('error')
            })

        return () => {
            dead = true
            cleanups.forEach((fn) => fn())
            try { player.current?.destroy() } catch { /* already destroyed */ }
            player.current = null
            mount.remove()
        }
    }, [requested, attempt, videoId, startSec, endSec, applyVolume])

    useEffect(() => { applyVolume() }, [vol, muted, stage, applyVolume])

    /** เล่น/หยุด ต้องเรียกจาก user gesture */
    const toggle = useCallback(() => {
        if (!track) return
        if (!requestedRef.current) { wantPlay.current = true; setRequested(true); return }
        if (stageRef.current === 'error') { wantPlay.current = true; setStage('idle'); setAttempt((n) => n + 1); return }
        const p = player.current
        if (!p || stageRef.current !== 'ready') { wantPlay.current = true; return }
        try {
            if (playingRef.current) p.pauseVideo()
            else {
                if (ended.current) { p.seekTo(track.startSec, true); ended.current = false }
                p.playVideo()
            }
        } catch (e) { console.error('[vinyl-player] toggle failed', e) }
    }, [track])

    /** กระโดดไปตำแหน่ง 0–1 ภายในท่อน แล้วเล่นต่อ */
    const seekFraction = useCallback((f: number) => {
        const p = player.current
        if (!p || !track || stageRef.current !== 'ready') return
        try {
            const span = Math.max(1, track.endSec - track.startSec)
            p.seekTo(track.startSec + clamp(f, 0, 1) * span, true)
            ended.current = false
            p.playVideo()
        } catch { /* not ready */ }
    }, [track])

    /** ปุ่ม Hook: กลับไปต้นท่อน */
    const hook = useCallback(() => seekFraction(0), [seekFraction])

    const stop = useCallback(() => {
        wantPlay.current = false
        setPlaying(false)
        setStage('idle')
        setRequested(false)
    }, [])

    const warm = useCallback(() => { void loadYT().catch(() => { /* retried on click */ }) }, [])

    const fraction = useCallback(() => {
        const p = player.current
        if (!p || !track || stageRef.current !== 'ready') return 0
        try {
            const span = Math.max(1, track.endSec - track.startSec)
            return clamp((p.getCurrentTime() - track.startSec) / span, 0, 1)
        } catch { return 0 }
    }, [track])

    return { stage, playing, requested, hostRef, toggle, stop, warm, fraction, seekFraction, hook }
}