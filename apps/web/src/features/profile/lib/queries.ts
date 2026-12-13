import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getCurrentUserId } from '@/lib/auth/session'
import { formToUpdate, type ImagePaths } from './profile-mapper'
import { normalize, TAGLINE_MAX, type ProfileForm } from './profile-form'
import { toThemeClip, themeClipSelect, USER_THEME_CLIP_EMBED, type ThemeClip } from './theme-clip'
import { MIN_PASSWORD } from '@/features/auth/lib/password-policy'
import { User } from '../types'

const PROFILE_COLS = `id, username, pen_name, tagline, bio, avatar_path, cover_path, follower_count, following_count, links, facebook_url, instagram_url, x_url, website_url, theme_clip_id, ${USER_THEME_CLIP_EMBED}`
const BUCKET = 'profile-images'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// ต้องมีอักขระที่มองเห็นอย่างน้อย 1 ตัว (ไม่ใช่ช่องว่าง/zero-width/control ล้วน)
const HAS_VISIBLE_CHAR = /[^\p{Z}\p{Cc}\p{Cf}]/u
const THEME_CLIP_LIMIT = 200 // ตัวเลือกใน settings: จำกัดจำนวน ไม่ดึงทั้งตาราง (ถ้าคลังโตเกิน ให้ย้ายไปค้นฝั่ง server)

export type MyProfile = User & { id: string }

export type ActionResult =
    | { ok: true }
    | { ok: false; error: 'unauthenticated' | 'invalid_input' | 'update_failed' | 'password_too_short' | 'password_failed' | 'reauth_required' }

type RawUser = Omit<User, 'theme_clip'> & { theme_clip?: unknown }
const toUser = ({ theme_clip, ...rest }: RawUser): User => ({ ...rest, theme_clip: toThemeClip(theme_clip) })

const isHttpUrl = (v: string) => {
    if (!v) return true
    try { return ['http:', 'https:'].includes(new URL(v).protocol) } catch { return false }
}

// กัน client ยัด URL อะไรก็ได้ลง avatar_path/cover_path: ต้องเป็นไฟล์ใน bucket ของเราและอยู่ในโฟลเดอร์ของ user เอง
const isOwnImage = (v: string | null | undefined, uid: string) => {
    if (v === undefined || v === null) return true
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL
    return !!base && v.startsWith(`${base}/storage/v1/object/public/${BUCKET}/${uid}/`) && !/\.\.|%2e|\\/i.test(v)
}

// ห้ามเชื่อค่าจาก client: clip ต้องมีอยู่จริงและเลือกได้ (active + track อนุมัติ/ฝังได้/พร้อมใช้)
// ถ้าเป็นค่าเดิมที่บันทึกไว้แล้ว ผ่านเลย (เพลงที่เคยเลือกแล้วเสียทีหลัง ไม่ควรบล็อกการแก้ฟิลด์อื่น)
async function canUseThemeClip(sb: Awaited<ReturnType<typeof createClient>>, uid: string, clipId: string) {
    if (!UUID.test(clipId)) return false
    const { data: me } = await sb.from('users').select('theme_clip_id').eq('id', uid).maybeSingle()
    if (me?.theme_clip_id === clipId) return true
    const { data, error } = await sb
        .from('music_clips')
        .select('id, track:music_tracks!inner(id)')
        .eq('id', clipId)
        .eq('status', 'active')
        .eq('track.status', 'approved')
        .eq('track.embeddable', true)
        .eq('track.availability', 'available')
        .maybeSingle()
    return !error && !!data
}

export async function updateProfile(form: ProfileForm, img?: ImagePaths): Promise<ActionResult> {
    const n = normalize(form)

    const valid =
        n.penName.length > 0 && n.penName.length <= 40 && HAS_VISIBLE_CHAR.test(n.penName) &&
        n.tagline.length <= TAGLINE_MAX &&
        n.bio.length <= 500 &&
        [n.facebook, n.instagram, n.x, n.website].every(isHttpUrl)
    if (!valid) return { ok: false, error: 'invalid_input' }

    const uid = await getCurrentUserId()
    if (!uid) return { ok: false, error: 'unauthenticated' }

    if (!isOwnImage(img?.avatarPath, uid) || !isOwnImage(img?.coverPath, uid)) {
        return { ok: false, error: 'invalid_input' }
    }

    const sb = await createClient()
    if (n.themeClipId && !(await canUseThemeClip(sb, uid, n.themeClipId))) {
        return { ok: false, error: 'invalid_input' }
    }

    const { error } = await sb.from('users').update(formToUpdate(n, img)).eq('id', uid)
    if (error) {
        console.error('[updateProfile]', error) // log ฝั่ง server เท่านั้น ไม่ส่งให้ user
        // trigger ใน DB (users_links_t) โยน P0001/23514 เมื่อลิงก์หรือรูปไม่ผ่านกฎ
        if (error.code === 'P0001' || error.code === '23514') return { ok: false, error: 'invalid_input' }
        return { ok: false, error: 'update_failed' }
    }
    return { ok: true }
}

/** ตัวเลือกเพลงประจำตัวใน settings: เฉพาะ clip ที่เล่นได้ เรียงตามที่ถูกใช้บ่อย */
export async function listThemeClips(): Promise<ThemeClip[]> {
    const uid = await getCurrentUserId()
    if (!uid) return []
    const sb = await createClient()
    const { data, error } = await sb
        .from('music_clips')
        .select(themeClipSelect(true))
        .eq('status', 'active')
        .eq('track.status', 'approved')
        .eq('track.embeddable', true)
        .eq('track.availability', 'available')
        .order('use_count', { ascending: false })
        .limit(THEME_CLIP_LIMIT)
    if (error) {
        console.error('[listThemeClips]', error)
        throw new Error('list_failed')
    }
    return (data ?? []).map(toThemeClip).filter((c): c is ThemeClip => !!c)
}

/** ส่งรหัส 6 หลักไปอีเมล เพื่อยืนยันก่อนเปลี่ยนรหัสผ่าน (ใช้เมื่อเปิด Secure password change ใน Supabase) */
export async function sendReauthCode(): Promise<ActionResult> {
    if (!(await getCurrentUserId())) return { ok: false, error: 'unauthenticated' }
    const sb = await createClient()
    const { error } = await sb.auth.reauthenticate()
    if (error) {
        console.error('[sendReauthCode]', error)
        return { ok: false, error: 'password_failed' }
    }
    return { ok: true }
}

export async function changePassword(newPassword: string, nonce?: string): Promise<ActionResult> {
    if (typeof newPassword !== 'string' || newPassword.length < MIN_PASSWORD) return { ok: false, error: 'password_too_short' }
    if (Buffer.byteLength(newPassword, 'utf8') > 72) return { ok: false, error: 'invalid_input' } // bcrypt จำกัด 72 ไบต์
    if (!(await getCurrentUserId())) return { ok: false, error: 'unauthenticated' }

    const sb = await createClient()
    const { error } = await sb.auth.updateUser({ password: newPassword, ...(nonce ? { nonce } : {}) })
    if (error) {
        if (error.code === 'reauthentication_needed' || error.code === 'reauthentication_not_valid') {
            return { ok: false, error: 'reauth_required' }
        }
        console.error('[changePassword]', error)
        return { ok: false, error: 'password_failed' }
    }
    return { ok: true }
}

export async function getUser(username: string): Promise<User | null> {
    const sb = await createClient()
    const { data, error } = await sb.from('users').select(PROFILE_COLS).eq('username', username).is('deleted_at', null).maybeSingle<RawUser>()
    if (error) throw error
    return data ? toUser(data) : null
}

export async function getMyProfile(): Promise<MyProfile | null> {
    // ใช้ getCurrentUserId (dedupe ใน request เดียวกัน) แทน sb.auth.getUser() ที่ยิง network ทุกครั้ง
    const uid = await getCurrentUserId()
    if (!uid) return null
    const sb = await createClient()
    const { data, error } = await sb
        .from('users')
        .select(PROFILE_COLS)
        .eq('id', uid)
        .is('deleted_at', null)
        .maybeSingle<RawUser & { id: string }>()
    if (error) throw error
    return data ? ({ ...toUser(data), id: data.id }) : null
}