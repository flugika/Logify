import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { Status } from '@/lib/feature-status/catalog'

export type StatusRow = { key: string; status: Status; reason: string | null; until: string | null }

export async function listFeatureStatus(): Promise<StatusRow[]> {
    const sb = await createClient()
    const { data, error } = await sb.rpc('admin_feature_status_list')
    if (error) { console.error('[listFeatureStatus]', error.message); return [] }
    return Array.isArray(data) ? (data as StatusRow[]) : []
}
