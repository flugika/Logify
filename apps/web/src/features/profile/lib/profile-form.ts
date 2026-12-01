export const TAGLINE_MAX = 50 // ตรงกับ CHECK ใน DB (users_tagline_check)
export const PROFILE_FORM_ID = 'profile-form'

export type ProfileForm = {
    penName: string
    tagline: string
    bio: string
    facebook: string
    instagram: string
    x: string
    website: string
    themeClipId: string
}

export const EMPTY_PROFILE_FORM: ProfileForm = {
    penName: '', tagline: '', bio: '', facebook: '', instagram: '', x: '', website: '', themeClipId: '',
}

// ตัดช่องว่างก่อนเทียบ/บันทึก เพื่อให้พิมพ์เว้นวรรคท้ายแล้วลบไม่นับว่า "มีการเปลี่ยนแปลง"
export const normalize = (f: ProfileForm): ProfileForm => ({
    penName: f.penName.trim(),
    tagline: f.tagline.trim(),
    bio: f.bio.trim(),
    facebook: f.facebook.trim(),
    instagram: f.instagram.trim(),
    x: f.x.trim(),
    website: f.website.trim(),
    themeClipId: f.themeClipId.trim(),
})

export const isDirty = (a: ProfileForm, b: ProfileForm) =>
    JSON.stringify(normalize(a)) !== JSON.stringify(normalize(b))

type SocialKey = 'facebook' | 'instagram' | 'x' | 'website'

export const SOCIALS: { key: SocialKey; id: string; label: string; placeholder: string }[] = [
    { key: 'facebook', id: 'social-facebook', label: 'Facebook', placeholder: 'https://facebook.com/...' },
    { key: 'instagram', id: 'social-instagram', label: 'Instagram', placeholder: 'https://instagram.com/...' },
    { key: 'x', id: 'social-x', label: 'Twitter / X', placeholder: 'https://x.com/...' },
    { key: 'website', id: 'social-website', label: 'Website', placeholder: 'https://yourwebsite.com' },
]