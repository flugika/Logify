/* eslint-disable @typescript-eslint/no-explicit-any */
// โหลด YouTube IFrame API ครั้งเดียว ใช้ร่วมกันได้ทั้ง MusicPlayer และหน้า admin
let ytPromise: Promise<any> | null = null

export const loadYT = (): Promise<any> =>
  (ytPromise ??= new Promise((res) => {
    const w = window as any
    if (w.YT?.Player) return res(w.YT)
    const prev = w.onYouTubeIframeAPIReady
    w.onYouTubeIframeAPIReady = () => { prev?.(); res(w.YT) }
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(s)
  }))
