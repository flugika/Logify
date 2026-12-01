export type Parsed = {
    artist: string;
    song: string;
    subSong?: string; // เพิ่มฟิลด์เก็บชื่อสำรอง (เช่น ชื่ออังกฤษหลังขีด |) กรณีต้องการเก็บไว้ใช้ต่อ
}

// ตัดส่วนเกินท้ายชื่อคลิป: [Official Video], (Lyrics), | Wish ฯลฯ (ระวังอย่าให้ไปทับกับ | ที่ใช้คั่นชื่อเพลง)
const NOISE = /\s*[\[(【][^\])】]*(official|video|mv|m\/v|lyric|audio|visualizer|live|ost|hd|4k)[^\])】]*[\])】]\s*/gi

export function parseTitle(rawTitle: string, channel?: string | null): Parsed {
    // 1. ทำความสะอาดพวกวงเล็บ [Official], (Lyrics) ก่อน
    const clean = rawTitle.replace(NOISE, ' ').replace(/\s+/g, ' ').trim()

    // 2. แยกชื่อศิลปินกับชื่อเพลงด้วยเครื่องหมายขีด (- – —)
    const m = clean.split(/\s+[-–—]\s+/)
    let artist = '', song = clean
    if (m.length >= 2) {
        artist = m[0].trim()
        song = m.slice(1).join(' - ').trim()
    } else if (channel) {
        artist = channel.replace(/\s*-\s*topic$/i, '').replace(/vevo$/i, '').trim()
    }

    // 3. จัดการเครื่องหมาย | (เช่น "ชื่อไทย | English Title")
    let subSong: string | undefined = undefined
    const bar = song.split(/\s*\|\s*/)
    if (bar.length >= 2) {
        song = bar[0].trim()         // ชื่อหลัก (เช่น ชื่อไทย)
        subSong = bar[1].trim()     // ชื่อรอง (เช่น ชื่ออังกฤษหลังขีด |)
    }

    return { artist, song, subSong }
}