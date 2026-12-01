// src/lib/i18n/library/library.ts
import type { Locale } from '@/lib/i18n'

export const libraryDict = {
    th: {
        title: 'คลังของฉัน',
        subtitle: (saved: number, liked: number) =>
            saved + liked === 0
                ? 'เรื่องที่คุณบันทึกหรือถูกใจจะมารวมกันที่นี่'
                : `บันทึกไว้ ${saved.toLocaleString('th-TH')} เรื่อง และถูกใจอีก ${liked.toLocaleString('th-TH')} เรื่อง`,
        tabsLabel: 'หมวดในคลัง',
        tabSaved: 'บันทึกไว้',
        tabLiked: 'ถูกใจ',
        searchPlaceholder: 'ค้นหาชื่อเรื่อง ผู้แต่ง หรือหมวด',
        searchEmptyHint: 'ลองใช้คำที่สั้นลง หรือค้นด้วยชื่อผู้แต่ง ค้นเฉพาะในเรื่องที่คุณบันทึกหรือถูกใจไว้เท่านั้น',
        latestSaved: 'เก็บไว้ล่าสุด',
        latestLiked: 'ถูกใจล่าสุด',
        earlierSaved: 'ที่เก็บไว้ก่อนหน้า',
        earlierLiked: 'ที่ถูกใจก่อนหน้า',
        emptySavedTitle: 'ยังไม่มีเรื่องที่บันทึกไว้',
        emptySavedSub: 'กดบันทึกที่เรื่องที่อยากกลับมาอ่าน แล้วจะมารวมกันที่นี่',
        emptyLikedTitle: 'ยังไม่มีเรื่องที่ถูกใจ',
        emptyLikedSub: 'กดหัวใจที่เรื่องที่ชอบ แล้วจะมารวมกันที่นี่',
        browse: 'ไปอ่านเรื่องใหม่',
        removeSaved: (title: string) => `เอา “${title}” ออกจากที่บันทึกไว้`,
        removeLiked: (title: string) => `เอา “${title}” ออกจากเรื่องที่ถูกใจ`,
        removedSaved: 'เอาออกจากที่บันทึกไว้แล้ว',
        removedLiked: 'เอาออกจากเรื่องที่ถูกใจแล้ว',
        removeFailed: 'ทำรายการไม่สำเร็จ กรุณาลองใหม่',
    },
    en: {
        title: 'My library',
        subtitle: (saved: number, liked: number) =>
            saved + liked === 0
                ? 'Stories you save or like will gather here.'
                : `${saved.toLocaleString('en-US')} saved and ${liked.toLocaleString('en-US')} liked`,
        tabsLabel: 'Library sections',
        tabSaved: 'Saved',
        tabLiked: 'Liked',
        searchPlaceholder: 'Search title, author or category',
        searchEmptyHint: 'Try a shorter word or an author’s name. Search only covers stories you saved or liked.',
        latestSaved: 'Saved most recently',
        latestLiked: 'Liked most recently',
        earlierSaved: 'Saved earlier',
        earlierLiked: 'Liked earlier',
        emptySavedTitle: 'Nothing saved yet',
        emptySavedSub: 'Save a story you want to come back to and it will show up here.',
        emptyLikedTitle: 'Nothing liked yet',
        emptyLikedSub: 'Tap the heart on stories you love and they will show up here.',
        browse: 'Find something to read',
        removeSaved: (title: string) => `Remove “${title}” from saved`,
        removeLiked: (title: string) => `Remove “${title}” from liked`,
        removedSaved: 'Removed from saved',
        removedLiked: 'Removed from liked',
        removeFailed: 'Something went wrong. Please try again.',
    },
} as const

export type LibraryT = (typeof libraryDict)[Locale]
export const getLibraryDict = (l: Locale): LibraryT => libraryDict[l]