import { getCurrentUserId } from '@/lib/auth/session'
import { MusicHome } from '@/features/music/components/MusicHome'
import { getActiveMoods } from '@/lib/data'
import { type Locale } from '@/lib/i18n'
import { getMySuggestions, getPublicTracks } from '@/features/music/lib/queries'
import { getDailyVinyl } from '@/features/music/lib/daily-vinyl'

export default async function MusicPage({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = await params
    const uid = await getCurrentUserId()

    // getDailyVinyl ไม่เคย throw (ล้มเหลว = track: null) จึงไม่ทำให้หน้าพัง
    const [tracks, moods, mine, daily] = await Promise.all([
        getPublicTracks(),
        getActiveMoods(),
        getMySuggestions(),
        getDailyVinyl(),
    ])

    return <MusicHome locale={locale} loggedIn={!!uid} tracks={tracks} mine={mine} moods={moods} daily={daily} />
}