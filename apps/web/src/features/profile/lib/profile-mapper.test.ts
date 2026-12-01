// apps/web/src/features/profile/lib/profile-mapper.test.ts  ·  UT-PMAP-01..03 (P2)
import { describe, it, expect } from 'vitest'
import { userToForm, formToUpdate } from './profile-mapper'
import { EMPTY_PROFILE_FORM, type ProfileForm } from './profile-form'
import type { User } from '../types'

const PEN = 'Chukiat'
const THAI_HELLO = '\u0e2a\u0e27\u0e31\u0e2a\u0e14\u0e35' // non-ASCII sample, kept as escapes so test output stays English

const user = (o: Record<string, unknown> = {}) => ({ pen_name: PEN, ...o }) as unknown as User
const form = (o: Partial<ProfileForm> = {}): ProfileForm => ({ ...EMPTY_PROFILE_FORM, penName: PEN, ...o })

describe('userToForm', () => {
  it('null/undefined fields become empty strings', () => {
    expect(userToForm(user({ pen_name: null }))).toEqual(EMPTY_PROFILE_FORM)
  })
  it('maps each column to the right form field', () => {
    const f = userToForm(user({
      tagline: 't', bio: 'b', facebook_url: 'fb', instagram_url: 'ig', x_url: 'x', website_url: 'w', theme_clip_id: 'c',
    }))
    expect(f).toEqual({ penName: PEN, tagline: 't', bio: 'b', facebook: 'fb', instagram: 'ig', x: 'x', website: 'w', themeClipId: 'c' })
  })
})

describe('formToUpdate', () => {
  it('empty values become null, except pen_name', () => {
    expect(formToUpdate(form())).toEqual({
      pen_name: PEN, tagline: null, bio: null, facebook_url: null, instagram_url: null,
      x_url: null, website_url: null, theme_clip_id: null,
    })
  })
  it('never includes columns that must not be editable via the form (mass-assignment guard)', () => {
    const keys = Object.keys(formToUpdate(form({ bio: 'b' }), { avatarPath: 'a', coverPath: 'c' }))
    for (const k of ['id', 'username', 'follower_count', 'following_count', 'links', 'twitter_url', 'youtube_url', 'deleted_at']) {
      expect(keys, `unexpected key: ${k}`).not.toContain(k)
    }
  })
  it('image paths: undefined means no key (unchanged)', () => {
    const o = formToUpdate(form(), {})
    expect('avatar_path' in o).toBe(false)
    expect('cover_path' in o).toBe(false)
  })
  it('image paths: null clears the image, a string sets it, and each side can be sent alone', () => {
    const a = formToUpdate(form(), { avatarPath: null })
    expect(a).toHaveProperty('avatar_path')
    expect((a as Record<string, unknown>).avatar_path).toBeNull()
    expect('cover_path' in a).toBe(false)
    const b = formToUpdate(form(), { coverPath: 'https://x/y.jpg' })
    expect((b as Record<string, unknown>).cover_path).toBe('https://x/y.jpg')
    expect('avatar_path' in b).toBe(false)
  })
  it('round trip: userToForm -> formToUpdate keeps the values unchanged', () => {
    const f = userToForm(user({ tagline: 't', bio: THAI_HELLO, x_url: 'https://x.com/a' }))
    const u = formToUpdate(f) as Record<string, unknown>
    expect(u.tagline).toBe('t')
    expect(u.bio).toBe(THAI_HELLO)
    expect(u.x_url).toBe('https://x.com/a')
  })
})
