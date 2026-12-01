import { User } from '../types';
import type { ProfileForm } from './profile-form'

export const userToForm = (u: User): ProfileForm => ({
    penName: u.pen_name || '',
    tagline: u.tagline || '',
    bio: u.bio || '',
    facebook: u.facebook_url || '',
    instagram: u.instagram_url || '',
    x: u.x_url || '',
    website: u.website_url || '',
    themeClipId: u.theme_clip_id || '',
})

/** undefined = ไม่เปลี่ยน, null = ลบรูป, string = URL ใหม่ */
export type ImagePaths = { avatarPath?: string | null; coverPath?: string | null }

export const formToUpdate = (n: ProfileForm, img?: ImagePaths) => ({
    pen_name: n.penName,
    tagline: n.tagline || null,
    bio: n.bio || null,
    facebook_url: n.facebook || null,
    instagram_url: n.instagram || null,
    x_url: n.x || null,
    website_url: n.website || null,
    theme_clip_id: n.themeClipId || null,
    ...(img?.avatarPath !== undefined && { avatar_path: img.avatarPath }),
    ...(img?.coverPath !== undefined && { cover_path: img.coverPath }),
})