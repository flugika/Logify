'use client'

import { use, useState, useEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/ui/Toast'
import { SaveBar } from '@/components/ui/SaveBar'
import { useUnsavedChangesGuard } from '@/components/ui/UnsavedChangesGuard'
import { type Locale } from '@/lib/i18n'
import { ProfileImageEditor, type ImageChange } from '@/features/profile/components/ProfileImageEditor'
import { ThemeSongField } from '@/features/profile/components/ThemeSongField'
import type { ThemeClip } from '@/features/profile/lib/theme-clip'
import type { ImageKind } from '@/features/profile/lib/profile-image'
import {
    EMPTY_PROFILE_FORM, PROFILE_FORM_ID, SOCIALS, TAGLINE_MAX, isDirty, normalize, type ProfileForm,
} from '@/features/profile/lib/profile-form'
import { userToForm } from '@/features/profile/lib/profile-mapper'
import { getT } from '@/lib/i18n/t'
import { getMyProfile, updateProfile, changePassword, sendReauthCode } from '@/features/profile/lib/actions'
import { MIN_PASSWORD, passwordMsgs } from '@/features/auth/lib/password-policy'

const BUCKET = 'profile-images'
const EMPTY_IMGS: Record<ImageKind, ImageChange> = { avatar: null, cover: null }

// ชื่อไฟล์จาก public URL (ตัด ?v=... ออก)
const fileOf = (url: string) => url.split('?')[0].split('/').pop() ?? ''

export default function SettingsPage({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = use(params) // Next 15: params เป็น Promise
    const t = getT(locale)
    const { showToast } = useToast()

    const [loading, setLoading] = useState(true)
    const [savingProfile, setSavingProfile] = useState(false)
    const [savingPassword, setSavingPassword] = useState(false)

    const [userId, setUserId] = useState<string | null>(null)
    const [avatarUrl, setAvatarUrl] = useState<string | null>(null) // ค่าที่อยู่ใน DB
    const [coverUrl, setCoverUrl] = useState<string | null>(null)
    const [username, setUsername] = useState('')

    // form = ที่กำลังแก้, saved = ค่าล่าสุดใน DB (ใช้เทียบ + reset)
    const [form, setForm] = useState<ProfileForm>(EMPTY_PROFILE_FORM)
    const [saved, setSaved] = useState<ProfileForm>(EMPTY_PROFILE_FORM)

    // รายละเอียดเพลงที่เลือก (form เก็บแค่ id) · savedClip = ค่าใน DB ไว้ reset
    const [themeClip, setThemeClip] = useState<ThemeClip | null>(null)
    const [savedClip, setSavedClip] = useState<ThemeClip | null>(null)

    // รูปที่เลือก/ลบไว้แต่ยังไม่บันทึก (ยังไม่แตะ storage / DB)
    const [imgs, setImgs] = useState(EMPTY_IMGS)
    const imgsRef = useRef(imgs)
    imgsRef.current = imgs

    const [newPassword, setNewPassword] = useState('')
    const [needCode, setNeedCode] = useState(false) // true = ส่งรหัสยืนยันไปอีเมลแล้ว รอผู้ใช้กรอก
    const [code, setCode] = useState('')
    const pm = passwordMsgs(locale)

    const dirty = useMemo(
        () => isDirty(form, saved) || imgs.avatar !== null || imgs.cover !== null,
        [form, saved, imgs],
    )

    const setField = (key: Exclude<keyof ProfileForm, 'themeClipId'>) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setForm(f => ({ ...f, [key]: e.target.value }))

    const pickClip = (c: ThemeClip | null) => {
        setThemeClip(c)
        setForm(f => ({ ...f, themeClipId: c?.id ?? '' }))
    }

    const revoke = (c: ImageChange) => { if (c && c !== 'remove') URL.revokeObjectURL(c.previewUrl) }
    const setImg = (k: ImageKind, v: ImageChange) => {
        revoke(imgs[k])
        setImgs(cur => ({ ...cur, [k]: v }))
    }
    const clearImgs = () => {
        revoke(imgs.avatar); revoke(imgs.cover)
        setImgs(EMPTY_IMGS)
    }
    // ออกจากหน้า → คืน memory ของ preview ที่ค้าง
    useEffect(() => () => {
        revoke(imgsRef.current.avatar); revoke(imgsRef.current.cover)
    }, [])

    useEffect(() => {
        async function loadProfile() {
            try {
                const u = await getMyProfile()
                if (u) {
                    const loaded = userToForm(u)
                    setUserId(u.id)
                    setUsername(u.username || '')
                    setForm(loaded)
                    setSaved(loaded)
                    setThemeClip(u.theme_clip ?? null)
                    setSavedClip(u.theme_clip ?? null)
                    setAvatarUrl(u.avatar_path || null)
                    setCoverUrl(u.cover_path || null)
                }
            } catch (err) {
                console.error('[settings] load failed', err)
            }
            setLoading(false)
        }
        loadProfile()
    }, [])

    // หน้านี้วาดฟอร์มหลังโหลดข้อมูลเสร็จ เบราว์เซอร์เลยเลื่อนไป anchor เองไม่ได้ → เลื่อนเอง + focus ช่องแรก
    useEffect(() => {
        if (loading) return
        const hash = window.location.hash
        if (hash === '#socials') {
            document.getElementById('socials')?.scrollIntoView({ block: 'start' })
            document.getElementById('social-facebook')?.focus({ preventScroll: true })
        } else if (hash === '#theme-song') {
            document.getElementById('theme-song')?.scrollIntoView({ block: 'start' })
            document.getElementById('theme-song-btn')?.focus({ preventScroll: true })
        }
    }, [loading])

    // คืน true เมื่อบันทึกสำเร็จ — ใช้ทั้งปุ่ม Save และปุ่ม "บันทึกและออก" ใน modal
    async function saveProfile(): Promise<boolean> {
        if (savingProfile || !userId) return false
        const formEl = document.getElementById(PROFILE_FORM_ID) as HTMLFormElement | null
        if (formEl && !formEl.reportValidity()) return false

        setSavingProfile(true)
        const sb = createClient()
        const bucket = sb.storage.from(BUCKET)
        const uploaded: string[] = [] // path ที่อัปโหลดรอบนี้ (เก็บไว้ลบถ้า DB ล้ม)

        // undefined = ไม่เปลี่ยน, null = ลบ, string = URL ใหม่
        const resolve = async (kind: ImageKind): Promise<string | null | undefined> => {
            const c = imgs[kind]
            if (c === null) return undefined
            if (c === 'remove') return null
            const path = `${userId}/${kind}-${Date.now()}.jpg` // ชื่อไม่ซ้ำ → ไม่ทับไฟล์เดิมจนกว่า DB จะสำเร็จ ไม่ติดแคช
            const up = await bucket.upload(path, c.blob, { contentType: 'image/jpeg', cacheControl: '31536000' })
            if (up.error) throw up.error
            uploaded.push(path)
            return bucket.getPublicUrl(path).data.publicUrl
        }

        // ลบไฟล์เก่าของ kind นั้นทั้งหมด ยกเว้นไฟล์ที่ใช้อยู่ — กวาดไฟล์ค้างจากครั้งก่อนๆ ไปด้วย
        const sweep = async (kind: ImageKind, keepUrl: string | null) => {
            try {
                const keep = keepUrl ? fileOf(keepUrl) : null
                const ls = await bucket.list(userId, { limit: 100 })
                if (ls.error || !ls.data) throw ls.error ?? new Error('list failed')
                const stale = ls.data
                    .filter(f => f.name.startsWith(`${kind}`) && f.name !== keep)
                    .map(f => `${userId}/${f.name}`)
                if (!stale.length) return
                const rm = await bucket.remove(stale)
                if (rm.error) throw rm.error
                // Supabase ไม่ error ถ้า policy ไม่อนุญาต แต่จะคืนรายการว่าง → เช็คจากจำนวนที่ถูกลบจริง
                if ((rm.data?.length ?? 0) < stale.length) {
                    console.warn('[profile-image] ลบไม่ครบ ตรวจ storage policy (DELETE/SELECT) ของ bucket', BUCKET)
                }
            } catch (err) {
                console.error('[profile-image] sweep failed', err) // แค่ไฟล์ค้าง ไม่กระทบผู้ใช้
            }
        }

        try {
            const avatarPath = await resolve('avatar')
            const coverPath = await resolve('cover')

            const res = await updateProfile(form, { avatarPath, coverPath }) // DB update ครั้งเดียว
            if (!res.ok) throw new Error(res.error)

            // DB สำเร็จแล้วค่อยลบของเก่า (ไม่รอ เพื่อไม่ให้ปุ่มค้าง)
            if (avatarPath !== undefined) void sweep('avatar', avatarPath)
            if (coverPath !== undefined) void sweep('cover', coverPath)

            if (avatarPath !== undefined) setAvatarUrl(avatarPath)
            if (coverPath !== undefined) setCoverUrl(coverPath)
            const n = normalize(form)
            setSaved(n)
            setForm(n)
            setSavedClip(themeClip)
            clearImgs()
            showToast(t.profileDict.saveSuccess, 'success')
            return true
        } catch (err) {
            console.error('[saveProfile]', err)
            // อัปโหลดแล้วแต่ DB ล้ม → เก็บกวาดไฟล์ใหม่ที่เพิ่งขึ้นไป
            if (uploaded.length) bucket.remove(uploaded).catch(console.error)
            showToast(t.profileDict.saveFailed, 'error')
            return false
        } finally {
            setSavingProfile(false)
        }
    }

    async function handleSaveProfile(e: React.FormEvent) {
        e.preventDefault()
        if (!dirty) return
        await saveProfile()
    }

    async function handleChangePassword(e: React.FormEvent) {
        e.preventDefault()
        if (newPassword.length < MIN_PASSWORD) {
            showToast(pm.tooShort, 'error')
            return
        }
        setSavingPassword(true)
        const res = await changePassword(newPassword, needCode ? code.trim() : undefined)
        setSavingPassword(false)

        if (res.ok) {
            showToast(t.profileDict.passwordSuccess, 'success')
            setNewPassword(''); setCode(''); setNeedCode(false)
        } else if (res.error === 'reauth_required') {
            if (!needCode) {
                // ครั้งแรก: ส่งรหัส 6 หลักไปอีเมล แล้วเปิดช่องกรอก
                const sent = await sendReauthCode()
                if (sent.ok) { setNeedCode(true); showToast(pm.reauthSent, 'success') }
                else showToast(t.profileDict.passwordFailed, 'error')
            } else {
                showToast(pm.reauthInvalid, 'error') // รหัสผิดหรือหมดอายุ
            }
        } else {
            showToast(res.error === 'password_too_short' ? pm.tooShort : t.profileDict.passwordFailed, 'error')
        }
    }

    // ออกจากหน้าตอนมีข้อมูลค้าง (ลิงก์/ภาษา/logout/ปิดแท็บ) → modal ถาม บันทึก/ทิ้ง/อยู่ต่อ
    const unsavedGuardModal = useUnsavedChangesGuard({ dirty, canSave: !!form.penName.trim(), onSave: saveProfile, t })

    const inputClass = 'w-full rounded-lg border border-text/15 bg-bg px-3.5 py-2.5 text-sm mt-1 focus:outline-none focus:ring-2 focus:ring-primary/40 transition-all'

    return (
        // pb-28: เผื่อที่ให้แผงล่างจอไม่บังปุ่มสุดท้าย
        <div className="mx-auto max-w-2xl space-y-8 py-6 pb-28">
            <div className="space-y-3 border-b border-text/10 pb-4">
                <Link
                    href={username ? `/${locale}/u/${username}` : `/${locale}`}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-text/70 transition-colors hover:text-primary"
                >
                    <span aria-hidden>←</span>
                    {username ? t.profileDict.backToProfile : t.backHome}
                </Link>
                <h1 className="font-serif text-2xl font-bold">{t.profileDict.editProfileTitle}</h1>
            </div>

            {/* 0. ภาพปก + รูปโปรไฟล์ (เลือกได้เลย แต่อัปโหลดจริงตอนกดบันทึก) */}
            {!loading && userId && (
                <ProfileImageEditor
                    t={t}
                    displayName={form.penName || username || 'User'}
                    tagline={form.tagline}
                    username={username}
                    avatarUrl={avatarUrl}
                    coverUrl={coverUrl}
                    changes={imgs}
                    onChange={setImg}
                    disabled={savingProfile}
                />
            )}

            {/* 1. ฟอร์มแก้ไขข้อมูลโปรไฟล์ — ปุ่มบันทึกอยู่ที่ SaveBar ด้านล่างจอ */}
            <form id={PROFILE_FORM_ID} onSubmit={handleSaveProfile} className="space-y-5 rounded-2xl bg-surface border border-text/10 p-6 shadow-sm">
                {/* Username (Locked) */}
                <div>
                    <label className="block text-xs font-semibold uppercase text-text/70">
                        Username ({t.profileDict.usernameLockedHint})
                    </label>
                    <input
                        type="text"
                        disabled
                        className={`${inputClass} bg-chip/40 font-mono text-text/70 cursor-not-allowed`}
                        value={`@${username}`}
                    />
                </div>

                {/* Pen Name */}
                <div>
                    <label htmlFor="penName" className="block text-sm font-medium">
                        {t.auth.penName} <span className="text-danger-text" aria-hidden>*</span>
                    </label>
                    <input
                        id="penName"
                        type="text"
                        required
                        maxLength={40}
                        className={inputClass}
                        value={form.penName}
                        onChange={setField('penName')}
                    />
                </div>

                {/* Tagline */}
                <div>
                    <div className="flex items-baseline justify-between">
                        <label htmlFor="tagline" className="block text-sm font-medium">{t.profileDict.taglineLabel}</label>
                        <span className={`text-xs tabular-nums ${form.tagline.length >= TAGLINE_MAX ? 'c-danger' : 'text-text/45'}`}>
                            {form.tagline.length}/{TAGLINE_MAX}
                        </span>
                    </div>
                    <input
                        id="tagline"
                        type="text"
                        maxLength={TAGLINE_MAX}
                        placeholder={t.profileDict.taglinePlaceholder}
                        className={inputClass}
                        value={form.tagline}
                        onChange={setField('tagline')}
                    />
                </div>

                {/* Bio */}
                <div>
                    <label htmlFor="bio" className="block text-sm font-medium">{t.profileDict.bioLabel}</label>
                    <textarea
                        id="bio"
                        rows={3}
                        maxLength={500}
                        placeholder={t.profileDict.bioPlaceholderText}
                        className={inputClass}
                        value={form.bio}
                        onChange={setField('bio')}
                    />
                </div>

                {/* Social Media Links — เป้าหมายของปุ่ม "+ Add social links" ในหน้าโปรไฟล์ */}
                <div id="socials" className="scroll-mt-24 space-y-3 pt-3 border-t border-text/10">
                    <h3 className="text-xs font-bold uppercase text-text/70">{t.profileDict.socialsTitle}</h3>

                    <div className="grid gap-3 sm:grid-cols-2">
                        {SOCIALS.map(s => (
                            <div key={s.key}>
                                <label htmlFor={s.id} className="block text-xs font-medium text-text/70">{s.label}</label>
                                <input
                                    id={s.id}
                                    type="url"
                                    placeholder={s.placeholder}
                                    className={inputClass}
                                    value={form[s.key]}
                                    onChange={setField(s.key)}
                                />
                            </div>
                        ))}
                    </div>
                </div>

                {/* เพลงประจำตัว — เป้าหมายของปุ่ม "+ เพิ่มเพลงประจำตัว" ในหน้าโปรไฟล์ (ไม่บันทึกทันที ต้องกด Save) */}
                <div id="theme-song" className="scroll-mt-24 space-y-3 pt-3 border-t border-text/10">
                    <h3 className="text-xs font-bold uppercase text-text/70">{t.profileDict.themeSong}</h3>
                    <ThemeSongField locale={locale} clip={themeClip} onChange={pickClip} disabled={savingProfile || loading} />
                </div>
            </form>

            {/* 2. ฟอร์มเปลี่ยนรหัสผ่าน (แยก action ของตัวเอง ไม่เกี่ยวกับแผงบันทึก) */}
            <form onSubmit={handleChangePassword} className="space-y-4 rounded-2xl bg-surface border border-text/10 p-6 shadow-sm">
                <h2 className="font-serif text-lg font-bold border-b border-text/10 pb-3">{t.profileDict.accountSecurity}</h2>

                <div>
                    <label htmlFor="newPassword" className="block text-sm font-medium">{t.profileDict.newPassword}</label>
                    <input
                        id="newPassword"
                        type="password"
                        minLength={MIN_PASSWORD}
                        maxLength={72}
                        autoComplete="new-password"
                        placeholder={pm.hint}
                        className={inputClass}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                    />
                </div>

                {needCode && (
                    <div>
                        <label htmlFor="reauthCode" className="block text-sm font-medium">{pm.reauthLabel}</label>
                        <input
                            id="reauthCode"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            className={inputClass}
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                        />
                    </div>
                )}

                <div className="pt-2 flex justify-end">
                    <button
                        type="submit"
                        disabled={savingPassword || !newPassword}
                        className="rounded-full bg-primary/10 text-primary border border-primary/20 px-6 py-2.5 text-sm font-semibold hover:bg-primary hover:text-primary-fg disabled:opacity-40 transition-all"
                    >
                        {savingPassword ? t.saving : t.profileDict.changePassword}
                    </button>
                </div>
            </form>

            <SaveBar
                visible={dirty}
                message={t.unsavedChanges}
                saveLabel={savingProfile ? t.saving : t.profileDict.saveProfileBtn}
                resetLabel={t.resetChanges}
                saving={savingProfile}
                saveDisabled={!form.penName.trim()}
                formId={PROFILE_FORM_ID}
                onReset={() => { setForm(saved); setThemeClip(savedClip); clearImgs() }}
            />

            {unsavedGuardModal}
        </div>
    )
}