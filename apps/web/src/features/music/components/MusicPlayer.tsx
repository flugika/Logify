'use client'
// วางที่ src/features/music/components/MusicPlayer.tsx
import { useEffect, useRef, useState } from 'react'
import { PlayerCard, PlayerPill } from '@/features/music/components/PlayerCard'
import { useYouTubeClip } from '@/features/music/lib/use-youtube-clip'
import { useAmbientFollow } from '@/features/music/lib/use-ambient-follow'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { AutoplayToggle } from '../../../components/preferences/AutoplayToggle'

export type MusicTrack = {
  videoId: string
  title: string
  artist?: string | null
  /** ช่วง hook (วินาที) ที่จะขีดบนแถบ */
  startSec: number
  endSec: number
  /** ความยาวเพลงทั้งเพลง (วินาที) */
  durationSec?: number | null
}

type Props = {
  track: MusicTrack
  locale: Locale
  mode?: 'full'
  /** จุดที่ปุ่ม Hook กระโดดไป (วินาที) ถ้าไม่ส่งจะใช้ startSec */
  hookSec?: number
  autoplay?: boolean
  ambient?: boolean
  className?: string
}

export function MusicPlayer({ track, locale, hookSec, autoplay = false, ambient = true, className }: Props) {
  const t = getT(locale)
  const tx = getT(locale).articles
  const { videoId, title, startSec, endSec, durationSec } = track
  const artist = track.artist ?? undefined
  const [open, setOpen] = useState(autoplay)

  const hookMs = (hookSec ?? startSec) * 1000
  const fallbackMs = (durationSec && durationSec > 0 ? durationSec : endSec) * 1000
  const yt = useYouTubeClip({ videoId, enabled: open, fallbackMs, errorText: t.articles.vinylError })
  const { play, pause, playFrom, progress } = yt

  // เริ่มที่ hook ครั้งแรกเท่านั้น หลังจากนั้นผู้ใช้คุมเอง
  const started = useRef(false)
  useEffect(() => {
    if (!open) { started.current = false; return }
    if (!yt.ready || started.current) return
    started.current = true
    playFrom(hookMs)
  }, [open, yt.ready, hookMs, playFrom])

  useAmbientFollow(progress, ambient && yt.playing)

  useEffect(() => {
    if (!open || !yt.ready || !('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    ms.metadata = new MediaMetadata({ title, artist: artist ?? '' })
    ms.setActionHandler('play', play)
    ms.setActionHandler('pause', pause)
    return () => { ms.setActionHandler('play', null); ms.setActionHandler('pause', null); ms.metadata = null }
  }, [open, yt.ready, title, artist, play, pause])

  if (!open) {
    return <PlayerPill title={title} label={t.articles.playMusic} onOpen={() => setOpen(true)} className={className} />
  }

  const d = yt.duration() || fallbackMs
  return (
    <PlayerCard
      hostRef={yt.hostRef} title={title} artist={artist}
      playing={yt.playing} disabled={!yt.ready} error={yt.error}
      progress={progress} duration={yt.duration} onSeek={yt.seekFraction}
      mark={d ? { from: (startSec * 1000) / d, to: (endSec * 1000) / d } : undefined}
      collapseWhenPaused
      onToggle={yt.toggle} onHook={() => playFrom(hookMs)} onFromStart={() => playFrom(0)}
      onClose={() => setOpen(false)}
      labels={{
        play: t.articles.playMusic, pause: t.articles.stopMusic, close: t.articles.stopMusic,
        hook: t.music.hook, seek: t.music.seek, volume: t.articles.volume, fromStart: t.music.fromStart,
      }}
      className={className}
      footer={
        <div className="flex items-center justify-between gap-3 text-xs text-text/75">
          <span>{tx.autoplayMusic}</span>
          <AutoplayToggle initial={autoplay} label={tx.autoplayMusic} />
        </div>
      }
    />
  )
}