import { commonDict } from './common'

export type Locale = 'th' | 'en'
export const isLocale = (v: string): v is Locale => v === 'th' || v === 'en'

/** Dict = ข้อความกลางเท่านั้น (ข้อความของ feature อยู่ที่ features/<name>/i18n.ts) */
export type Dict = { [K in keyof (typeof commonDict)['th']]: string }
export const getDict = (l: string): Dict => (isLocale(l) ? commonDict[l] : commonDict.th)
export * from './t'