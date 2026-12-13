import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Role } from '@/lib/nav'

export const getAuthUser = cache(async () => {
    const sb = await createClient()
    const { data } = await sb.auth.getUser()
    return data.user
})

export const getCurrentUserId = cache(async (): Promise<string | null> => {
    return (await getAuthUser())?.id ?? null
})

export type NavProfile = {
    username: string
    pen_name: string
    avatar_path: string | null
    role: Role
}

export type Session =
    | { user: null; profile: null; role: 'guest' }
    | { user: { id: string; email?: string }; profile: NavProfile | null; role: Role }

export const getSession = cache(async (): Promise<Session> => {
    const user = await getAuthUser()
    if (!user) return { user: null, profile: null, role: 'guest' }

    const sb = await createClient()
    const { data, error } = await sb
        .from('users')
        .select('username, pen_name, avatar_path, role')
        .eq('id', user.id)
        .is('deleted_at', null)
        .single()
    if (error) console.error('[getSession] profile load failed', error)

    const profile = data ? ({ ...data, role: (data.role ?? 'user') as Role } as NavProfile) : null
    return { user: { id: user.id, email: user.email }, profile, role: profile?.role ?? 'user' }
})