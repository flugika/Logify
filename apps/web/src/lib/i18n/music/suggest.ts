import type { Locale } from '@/lib/i18n'
import type { SuggestError } from '@/features/music/types'

export const suggestDict = {
    th: {
        intro: 'เพลงที่ผ่านการตรวจจะนำไปใช้เป็นเพลงประกอบบทความได้ ทั้งของคุณและของนักเขียนคนอื่น',
        s1: 'วางลิงก์', s2: 'เลือกท่อนฮุค', s3: 'ส่งให้ตรวจ',
        linkLabel: 'ลิงก์ YouTube', linkPh: 'วางลิงก์ เช่น https://www.youtube.com/watch?v=…', looking: 'กำลังตรวจลิงก์…',
        change: 'เปลี่ยนเพลง',
        hookTitle: 'เลือกท่อนฮุค', hookHint: 'ท่อนที่จะวนเล่นประกอบบทความ ยาว 5–60 วินาที',
        moodTitle: 'อารมณ์ของเพลง', moodHint: 'เลือก 1–3 อย่าง', noteLabel: 'บอกแอดมินเพิ่มเติม (ไม่บังคับ)',
        notePh: 'เช่น เหมาะกับบทความเศร้าช้าๆ หรืออยากให้ใช้ท่อนที่ 1:05',
        submit: 'ส่งให้แอดมินตรวจ', submitting: 'กำลังส่ง…',
        blockMood: 'เลือกอารมณ์อย่างน้อย 1 อย่างก่อนส่ง', blockHook: 'ท่อนฮุคต้องยาว 5–60 วินาที',
        sentTitle: 'ส่งเรียบร้อยแล้ว', sentBody: 'แอดมินจะตรวจเพลงนี้ ถ้าผ่านระบบจะเพิ่มเข้าคลังให้อัตโนมัติ',
        sentAgain: 'ส่งเพลงอื่น',
        inLibrary: 'เพลงนี้มีในคลังแล้ว', inLibraryBody: 'ส่งต่อได้ ถ้าอยากเสนอท่อนฮุคใหม่ แอดมินจะเพิ่มเป็นท่อนใหม่ของเพลงเดิม',
        alreadySent: 'คุณส่งเพลงนี้ไปแล้วและกำลังรอตรวจ', alreadySentBody: 'ส่งซ้ำได้ แต่ระบบจะใช้คำขอเดิม',
        unknownMeta: 'ยังตรวจไม่ได้ว่าเพลงนี้ฝังเล่นได้ไหม แอดมินจะตรวจให้อีกครั้ง',
        loginNeeded: 'กรุณาเข้าสู่ระบบก่อนเสนอเพลง', login: 'เข้าสู่ระบบ',
        // ฟอร์มเสนอเพลง (เดิมอยู่ใน SuggestForm)
        tailLabel: 'ฟัง 3 วิท้ายฮุค', decoNote: 'คลื่นเสียงเป็นลายตกแต่ง ไม่ใช่เสียงจริงของเพลง',
        hook: 'ฮุค', moods: 'อารมณ์', libTag: 'อยู่ในคลังแล้ว',
        errors: {
            unauthenticated: 'กรุณาเข้าสู่ระบบก่อน',
            invalid_link: 'ลิงก์ไม่ถูกต้อง ลองคัดลอกลิงก์จากแถบที่อยู่ของ YouTube ใหม่',
            not_found: 'ไม่พบวิดีโอนี้ หรือเป็นวิดีโอส่วนตัว',
            not_embeddable: 'วิดีโอนี้เจ้าของไม่อนุญาตให้ฝังเล่น ใช้เป็นเพลงประกอบไม่ได้ ลองหาเวอร์ชันอื่น',
            invalid_hook: 'ท่อนฮุคต้องยาว 5–60 วินาที',
            invalid_moods: 'เลือกอารมณ์ 1–3 อย่าง',
            rate_limited: 'ส่งบ่อยเกินไป ลองใหม่ในอีกสักครู่ (สูงสุด 5 เพลงต่อชั่วโมง)',
            unknown: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง',
        } as Record<SuggestError, string>,
    },
    en: {
        intro: 'Approved songs can be used as soundtracks for articles, yours and other writers’.',
        s1: 'Paste link', s2: 'Pick the hook', s3: 'Send for review',
        linkLabel: 'YouTube link', linkPh: 'Paste a link like https://www.youtube.com/watch?v=…', looking: 'Checking link…',
        change: 'Change song',
        hookTitle: 'Pick the hook', hookHint: 'The part that loops behind the article, 5–60 seconds',
        moodTitle: 'Song mood', moodHint: 'Pick 1–3', noteLabel: 'Note for the admin (optional)',
        notePh: 'e.g. Fits slow, sad stories, or use the part at 1:05',
        submit: 'Send for review', submitting: 'Sending…',
        blockMood: 'Pick at least one mood before sending', blockHook: 'The hook must be 5–60 seconds long',
        sentTitle: 'Sent for review', sentBody: 'An admin will check this song. If it passes, it joins the library automatically.',
        sentAgain: 'Suggest another song',
        inLibrary: 'This song is already in the library', inLibraryBody: 'You can still send a new hook. The admin will add it to the existing song.',
        alreadySent: 'You already sent this song and it is waiting for review', alreadySentBody: 'You can send again, but the original request will be kept.',
        unknownMeta: 'We could not confirm this song can be embedded. An admin will check it.',
        loginNeeded: 'Log in to suggest a song', login: 'Log in',
        // Suggest form (previously inline in SuggestForm)
        tailLabel: 'Hear last 3s of hook', decoNote: 'The waveform is decorative, not the real audio.',
        hook: 'Hook', moods: 'Moods', libTag: 'In library',
        errors: {
            unauthenticated: 'Please log in first.',
            invalid_link: 'That is not a valid link. Copy it again from the YouTube address bar.',
            not_found: 'We could not find that video. It may be private.',
            not_embeddable: 'The owner does not allow this video to be embedded, so it cannot be used. Try another version.',
            invalid_hook: 'The hook must be 5–60 seconds long.',
            invalid_moods: 'Pick 1–3 moods.',
            rate_limited: 'You are sending too fast. Try again shortly (max 5 songs per hour).',
            unknown: 'Something went wrong. Please try again.',
        } as Record<SuggestError, string>,
    },
} as const

export type SuggestT = (typeof suggestDict)[Locale]
export const getSuggestDict = (l: Locale): SuggestT => suggestDict[l]