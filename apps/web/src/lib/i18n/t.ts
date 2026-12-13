import { getDict, type Locale } from '@/lib/i18n'
import { getArticlesDict } from '@/lib/i18n/articles/articles'
import { getProfileDict } from '@/lib/i18n/profile/profile'
import { getAuthDict } from '@/lib/i18n/auth/auth'
import { getMusicAdminDict } from '@/lib/i18n/music/admin'
import { getSuggestDict } from '@/lib/i18n/music/suggest'
import { getMusicHomeDict } from '@/lib/i18n/music/music'
import { getHookDict } from '@/lib/i18n/music/hook'
import { getReportsAdminDict } from '@/lib/i18n/reports/admin'
import { getEditorDict } from './articles/editor-dict'
import { getEngagementDict } from './engagement/engagement'
import { getLibraryDict } from './library/library'
import { getBooksDict } from './books/books'
import { getReadingDict } from './reading/reading'
import { getBillingDict } from './billing/billing'
import { getShareDict } from './articles/share'
import { getSupportAdminDict } from './support/admin'
import { getLegalDict } from './legal/legal'
import { getSupportDict } from './support/support'
import { getNotificationsDict } from './notifications/notifications'
import { getFeaturesAdminDict } from './feature-status/admin'

export function getT(locale: Locale) {
    return {
        ...getDict(locale),               // กลาง: t.logout, t.theme, t.minRead
        articles: getArticlesDict(locale), // t.articles.autoplayMusic
        editorA: getEditorDict(locale),  // t.editorA.autoplayMusic
        profileDict: getProfileDict(locale),   // t.profile.editProfile
        auth: getAuthDict(locale),         // t.auth.loggingOut
        music: getMusicHomeDict(locale),
        musicAdmin: getMusicAdminDict(locale),
        musicSuggest: getSuggestDict(locale),
        musicHook: getHookDict(locale),
        reportsAdmin: getReportsAdminDict(locale), // t.reportsAdmin.nav
        engagement: getEngagementDict(locale), // t.engagement.del
        libraryDict: getLibraryDict(locale),
        book: getBooksDict(locale),
        reading: getReadingDict(locale),
        billing: getBillingDict(locale),
        shareDict: getShareDict(locale),
        support: getSupportDict(locale),
        supportAdmin: getSupportAdminDict(locale),
        supportLegal: getLegalDict(locale),
        noti: getNotificationsDict(locale),
        featuresAdmin: getFeaturesAdminDict(locale),
    }
}

export type T = ReturnType<typeof getT>
