import 'server-only'
import type { createClient } from '@/lib/supabase/server'

export type Sb = Awaited<ReturnType<typeof createClient>>
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>

export const idBySlug = async (sb: Sb, table: 'categories' | 'moods', slug: string) => {
    const { data, error } = await sb.from(table).select('id').eq('slug', slug).maybeSingle<{ id: number }>()
    if (error) throw error
    return data?.id ?? null
}