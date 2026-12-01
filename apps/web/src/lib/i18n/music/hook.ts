import type { Locale } from '@/lib/i18n'

export const hookDict = {
    th: { start: 'เริ่ม', end: 'จบ', setNow: 'ใช้เวลาตอนนี้', playHook: 'ฟังฮุค', len: 'ความยาว', lenWarn: 'ฮุคควรยาว 5–60 วินาที' },
    en: { start: 'Start', end: 'End', setNow: 'Use current time', playHook: 'Play hook', len: 'Length', lenWarn: 'Hooks should be 5–60 seconds' },
} as const

export const getHookDict = (l: Locale) => hookDict[l]