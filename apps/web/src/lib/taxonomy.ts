import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { ColorToken } from './palette';
import { Mood } from './types';

export type Taxonomy = { slug: string; name_th: string; name_en: string; color_token: ColorToken }

const taxonomy = (table: 'categories' | 'moods') =>
    cache(async (): Promise<Taxonomy[]> => {
        const sb = await createClient()
        const { data, error } = await sb
            .from(table)
            .select('slug, name_th, name_en, color_token')
            .order('sort_order')
            .order('id') // กันค่า sort_order เท่ากันสลับที่
            .returns<Taxonomy[]>()
        if (error) throw error
        return data
    })

export const getCategories = taxonomy('categories')
export const getMoods = taxonomy('moods')

export const getActiveMoods = cache(async (): Promise<Mood[]> => {
    const sb = await createClient()
    const { data, error } = await sb
        .from('moods')
        // color_token: หน้าเสนอเพลง/หน้าแอดมินใช้ทำจุดสีของชิปอารมณ์
        .select('id, slug, name_th, name_en, color_token')
        .eq('is_active', true)
        .order('sort_order')
        .order('id')
        .returns<Mood[]>()
    if (error) throw error
    return data
})

// admin เห็น mood ทั้งหมด รวมที่ปิดใช้งาน จึงไม่ใช้ getActiveMoods()
export async function getAllMoods(): Promise<Mood[]> {
    const sb = await createClient()
    const { data, error } = await sb
        .from('moods')
        .select('id, slug, name_th, name_en, color_token')
        .order('sort_order')
        .order('id') // กันค่า sort_order เท่ากันสลับที่
        .returns<Mood[]>()
    if (error) throw error
    return data
}