'use client'

import { useMemo, useState } from 'react'
import { useToast } from '@/components/ui/Toast'
import type { getT } from '@/lib/i18n/t'
import { isDirty, normalize, PROFILE_FORM_ID, type ProfileForm } from '../lib/profile-form'
import { updateProfile } from '../lib/actions'

type T = ReturnType<typeof getT>

export function useProfileForm(initial: ProfileForm, t: T) {
    const { showToast } = useToast()
    const [form, setForm] = useState(initial)
    const [saved, setSaved] = useState(initial) // ฐานเทียบ + ใช้ reset
    const [saving, setSaving] = useState(false)

    const dirty = useMemo(() => isDirty(form, saved), [form, saved])

    const setField = (key: keyof ProfileForm) =>
        (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
            setForm(f => ({ ...f, [key]: e.target.value }))

    // คืน true เมื่อสำเร็จ — ใช้ทั้งปุ่ม Save และปุ่ม "บันทึกและออก" ใน UnsavedChangesGuard
    async function save(): Promise<boolean> {
        if (saving) return false

        // validate ฝั่ง client ผ่าน DOM ก่อน (เช่น URL ผิดรูปแบบ) แล้วค่อยส่งเข้า action
        const el = document.getElementById(PROFILE_FORM_ID) as HTMLFormElement | null
        if (el && !el.reportValidity()) return false

        setSaving(true)
        const res = await updateProfile(form)
        setSaving(false)

        if (!res.ok) {
            showToast(res.error === 'unauthenticated' ? t.auth.accountNotFound : t.profileDict.saveFailed, 'error')
            return false
        }
        const n = normalize(form)
        setSaved(n)
        setForm(n)
        showToast(t.profileDict.saveSuccess, 'success')
        return true
    }

    return {
        form, dirty, saving, setField, save,
        reset: () => setForm(saved),
        canSave: !!form.penName.trim(),
    }
}