import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MIN_PASSWORD } from '@/features/auth/lib/password-policy'

vi.mock('server-only', () => ({}))
vi.mock('@/features/auth/lib/password-policy', () => ({ MIN_PASSWORD: 8 }))
const m = vi.hoisted(() => ({ uid: vi.fn(), createClient: vi.fn(), from: vi.fn(), auth: { updateUser: vi.fn(), reauthenticate: vi.fn() } }))
vi.mock('@/lib/supabase/server', () => ({ createClient: m.createClient }))
vi.mock('@/lib/auth/session', () => ({ getCurrentUserId: m.uid }))

import { changePassword, getMyProfile, getUser, listThemeClips, sendReauthCode, updateProfile } from './queries'
import { EMPTY_PROFILE_FORM, type ProfileForm } from './profile-form'

const BASE = 'http://127.0.0.1:54321'
const UID = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const CLIP = '33333333-3333-4333-8333-333333333333'
const own = (name = 'a.jpg', uid = UID) => `${BASE}/storage/v1/object/public/profile-images/${uid}/${name}`
const form = (o: Partial<ProfileForm> = {}): ProfileForm => ({ ...EMPTY_PROFILE_FORM, penName: 'Mali', ...o })

/** chain ที่ใครเรียกเมธอดอะไรก็ได้ แล้ว await ได้ผลลัพธ์ที่กำหนด + บันทึกการเรียก */
type Call = [string, unknown[]]
function chain(result: unknown, calls: Call[]) {
  const c: unknown = new Proxy(function () {}, {
    get: (_t, p) => (p === 'then' ? (res: (v: unknown) => unknown) => Promise.resolve(result).then(res)
      : (...a: unknown[]) => (calls.push([String(p), a]), c)),
  })
  return c
}
let queues: Record<string, unknown[]>
let log: Record<string, Call[][]>
const used = (t: string) => log[t] ?? []
const has = (t: string, i: number, method: string, ...args: unknown[]) =>
  used(t)[i]?.some(([n, a]) => n === method && JSON.stringify(a) === JSON.stringify(args))

beforeEach(() => {
  queues = {}; log = {}
  m.uid.mockReset().mockResolvedValue(UID)
  m.from.mockReset().mockImplementation((t: string) => {
    const calls: Call[] = []
    ;(log[t] ??= []).push(calls)
    const q = queues[t]
    return chain(q && q.length ? q.shift() : { data: null, error: null }, calls)
  })
  m.auth.updateUser.mockReset().mockResolvedValue({ error: null })
  m.auth.reauthenticate.mockReset().mockResolvedValue({ error: null })
  m.createClient.mockReset().mockImplementation(async () => ({ from: m.from, auth: m.auth }))
  process.env.NEXT_PUBLIC_SUPABASE_URL = BASE
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('updateProfile — validation', () => {
  it('UT-PQ-01: valid form updates users row scoped to the caller id', async () => {
    expect(await updateProfile(form())).toEqual({ ok: true })
    expect(has('users', 0, 'eq', 'id', UID)).toBe(true)
    const upd = used('users')[0].find(([n]) => n === 'update')![1][0] as Record<string, unknown>
    expect(upd).toMatchObject({ pen_name: 'Mali', tagline: null, bio: null, theme_clip_id: null })
  })
  it.each([[''], ['   ']])('UT-PQ-02: empty pen name %j → invalid_input', async (penName) => {
    expect(await updateProfile(form({ penName }))).toEqual({ ok: false, error: 'invalid_input' })
    expect(m.createClient).not.toHaveBeenCalled()
  })
  it.each([
    ['penName', 40, 41], ['tagline', 50, 51], ['bio', 500, 501],
  ] as const)('UT-PQ-03: %s limit %i inclusive, %i rejected', async (k, ok, bad) => {
    expect((await updateProfile(form({ [k]: 'x'.repeat(ok) }))).ok).toBe(true)
    expect(await updateProfile(form({ [k]: 'x'.repeat(bad) }))).toEqual({ ok: false, error: 'invalid_input' })
  })
  it('UT-PQ-04: values are trimmed before length checks and storing', async () => {
    expect((await updateProfile(form({ penName: `  ${'x'.repeat(40)}  ` }))).ok).toBe(true)
    const upd = used('users')[0].find(([n]) => n === 'update')![1][0] as Record<string, unknown>
    expect(upd.pen_name).toBe('x'.repeat(40))
  })
  it.each(['facebook', 'instagram', 'x', 'website'] as const)('SEC-PQ-05: %s only accepts http(s) or empty', async (k) => {
    for (const ok of ['', 'https://a.com/x', 'http://a.com']) expect((await updateProfile(form({ [k]: ok }))).ok, ok).toBe(true)
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'ftp://a.com', 'file:///etc/passwd', 'not a url', '//a.com', 'a.com'])
      expect(await updateProfile(form({ [k]: bad })), bad).toEqual({ ok: false, error: 'invalid_input' })
  })
  it('SEC-PQ-06: validation runs before auth; guest with valid form → unauthenticated', async () => {
    m.uid.mockResolvedValue(null)
    expect(await updateProfile(form())).toEqual({ ok: false, error: 'unauthenticated' })
    expect(await updateProfile(form({ penName: '' }))).toEqual({ ok: false, error: 'invalid_input' })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('SEC-PQ-07: extra fields on the form never become columns (mass assignment)', async () => {
    await updateProfile({ ...form(), role: 'admin', follower_count: 99, id: OTHER } as never)
    const upd = used('users')[0].find(([n]) => n === 'update')![1][0] as Record<string, unknown>
    expect(Object.keys(upd).sort()).toEqual(['bio', 'facebook_url', 'instagram_url', 'pen_name', 'tagline', 'theme_clip_id', 'website_url', 'x_url'])
  })
  // F-NEW-31 (P3): pen name ที่เป็นแค่ zero-width space ผ่าน trim()+length>0 → ชื่อที่มองไม่เห็นบนโปรไฟล์/การ์ด
  it('UT-PQ-08: invisible-only pen name is rejected', async () => {
    expect(await updateProfile(form({ penName: '\u200B\u200B' }))).toEqual({ ok: false, error: 'invalid_input' })
  })
})

describe('updateProfile — images (storage URL ownership)', () => {
  it('SEC-PQ-10: own folder in our bucket is accepted for avatar and cover', async () => {
    expect((await updateProfile(form(), { avatarPath: own(), coverPath: own('c.webp') })).ok).toBe(true)
  })
  it('UT-PQ-11: null (remove) and undefined (unchanged) are accepted', async () => {
    expect((await updateProfile(form(), { avatarPath: null, coverPath: undefined })).ok).toBe(true)
    const upd = used('users')[0].find(([n]) => n === 'update')![1][0] as Record<string, unknown>
    expect(upd.avatar_path).toBeNull(); expect('cover_path' in upd).toBe(false)
  })
  it.each([
    ['another user folder', own('a.jpg', OTHER)],
    ['external url', 'https://evil.com/a.jpg'],
    ['other bucket', `${BASE}/storage/v1/object/public/book-covers/${UID}/a.jpg`],
    ['no trailing folder slash', `${BASE}/storage/v1/object/public/profile-images/${UID}`],
    ['uid prefix collision', `${BASE}/storage/v1/object/public/profile-images/${UID}x/a.jpg`],
    ['private object path', `${BASE}/storage/v1/object/${'profile-images'}/${UID}/a.jpg`],
    ['empty string', ''],
    ['javascript url', 'javascript:alert(1)'],
  ])('SEC-PQ-12: rejects %s', async (_n, url) => {
    expect(await updateProfile(form(), { avatarPath: url })).toEqual({ ok: false, error: 'invalid_input' })
    expect(await updateProfile(form(), { coverPath: url })).toEqual({ ok: false, error: 'invalid_input' })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('SEC-PQ-13: fails closed when NEXT_PUBLIC_SUPABASE_URL is unset', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    expect(await updateProfile(form(), { avatarPath: own() })).toEqual({ ok: false, error: 'invalid_input' })
  })
  // F-NEW-29 (P2): เช็กแค่ startsWith(prefix ของโฟลเดอร์ตัวเอง) → "<uid>/../<อีกคน>/x.jpg" ผ่าน และเบราว์เซอร์/Storage normalize ไปชี้ไฟล์ของคนอื่น
  // (books/actions.ts กันด้วย regex ชื่อไฟล์ ^[\w-]+\.(webp|jpe?g|png)$ จึงไม่มีช่องนี้)
  it('SEC-PQ-14: path traversal out of own folder is rejected', async () => {
    for (const evil of [own(`../${OTHER}/a.jpg`), own(`%2e%2e/${OTHER}/a.jpg`), own('..%2f' + OTHER + '/a.jpg')])
      expect(await updateProfile(form(), { avatarPath: evil }), evil).toEqual({ ok: false, error: 'invalid_input' })
  })
})

describe('updateProfile — theme clip', () => {
  it('SEC-PQ-20: malformed clip id rejected without any query', async () => {
    expect(await updateProfile(form({ themeClipId: "x'; drop" }))).toEqual({ ok: false, error: 'invalid_input' })
    expect(m.from).not.toHaveBeenCalled()
  })
  it('IT-PQ-21: empty clip id clears the song without validation queries', async () => {
    expect((await updateProfile(form({ themeClipId: '' }))).ok).toBe(true)
    expect(used('music_clips')).toHaveLength(0)
  })
  it('IT-PQ-22: unchanged clip passes even if it is no longer playable (no music_clips query)', async () => {
    queues.users = [{ data: { theme_clip_id: CLIP }, error: null }, { error: null }]
    expect((await updateProfile(form({ themeClipId: CLIP }))).ok).toBe(true)
    expect(used('music_clips')).toHaveLength(0)
  })
  it('SEC-PQ-23: a different clip must exist and be selectable (active, approved, embeddable, available)', async () => {
    queues.users = [{ data: { theme_clip_id: null }, error: null }, { error: null }]
    queues.music_clips = [{ data: { id: CLIP }, error: null }]
    expect((await updateProfile(form({ themeClipId: CLIP }))).ok).toBe(true)
    for (const [f, v] of [['status', 'active'], ['track.status', 'approved'], ['track.embeddable', true], ['track.availability', 'available']] as const)
      expect(has('music_clips', 0, 'eq', f, v), f).toBe(true)
    expect(has('music_clips', 0, 'eq', 'id', CLIP)).toBe(true)
  })
  it('SEC-PQ-24: clip not found / query error → invalid_input and no update', async () => {
    queues.users = [{ data: null, error: null }]
    queues.music_clips = [{ data: null, error: null }]
    expect(await updateProfile(form({ themeClipId: CLIP }))).toEqual({ ok: false, error: 'invalid_input' })
    expect(used('users')).toHaveLength(1)
    queues.users = [{ data: null, error: null }]
    queues.music_clips = [{ data: { id: CLIP }, error: { message: 'x' } }]
    expect(await updateProfile(form({ themeClipId: CLIP }))).toEqual({ ok: false, error: 'invalid_input' })
  })
})

describe('updateProfile — DB errors', () => {
  it.each([['P0001'], ['23514']])('IT-PQ-30: trigger/check violation %s → invalid_input', async (code) => {
    queues.users = [{ error: { code, message: 'x' } }]
    expect(await updateProfile(form())).toEqual({ ok: false, error: 'invalid_input' })
  })
  it('IT-PQ-31: other errors → update_failed and the raw error is only logged', async () => {
    queues.users = [{ error: { code: '42P01', message: 'secret table detail' } }]
    const r = await updateProfile(form())
    expect(r).toEqual({ ok: false, error: 'update_failed' })
    expect(JSON.stringify(r)).not.toContain('secret')
    expect(console.error).toHaveBeenCalled()
  })
})

describe('listThemeClips', () => {
  const rawClip = (id: string) => ({ id, status: 'active', is_default: false, start_ms: 0, end_ms: 1, label: null, track: { title: 't', artist: null, thumb_url: null, provider_track_id: 'v', duration_sec: 1, embeddable: true, availability: 'available', status: 'approved' } })
  it('SEC-LC-01: guest gets [] without a query', async () => {
    m.uid.mockResolvedValue(null)
    expect(await listThemeClips()).toEqual([])
    expect(m.from).not.toHaveBeenCalled()
  })
  it('IT-LC-02: filters playable clips, orders by popularity, caps at 200', async () => {
    queues.music_clips = [{ data: [rawClip('a'), null, { id: 'bad', track: null }, rawClip('b')], error: null }]
    const r = await listThemeClips()
    expect(r.map((c) => c.id)).toEqual(['a', 'b'])
    expect(has('music_clips', 0, 'order', 'use_count', { ascending: false })).toBe(true)
    expect(has('music_clips', 0, 'limit', 200)).toBe(true)
    for (const [f, v] of [['status', 'active'], ['track.status', 'approved'], ['track.embeddable', true], ['track.availability', 'available']] as const)
      expect(has('music_clips', 0, 'eq', f, v), f).toBe(true)
  })
  it('IT-LC-03: null data → []; error → throws list_failed (UI shows retry) and logs', async () => {
    queues.music_clips = [{ data: null, error: null }]
    expect(await listThemeClips()).toEqual([])
    queues.music_clips = [{ data: null, error: { message: 'x' } }]
    await expect(listThemeClips()).rejects.toThrow('list_failed')
    expect(console.error).toHaveBeenCalled()
  })
})

describe('sendReauthCode', () => {
  it('SEC-RC-01: guest → unauthenticated, no auth call', async () => {
    m.uid.mockResolvedValue(null)
    expect(await sendReauthCode()).toEqual({ ok: false, error: 'unauthenticated' })
    expect(m.auth.reauthenticate).not.toHaveBeenCalled()
  })
  it('IT-RC-02: success / failure mapping', async () => {
    expect(await sendReauthCode()).toEqual({ ok: true })
    m.auth.reauthenticate.mockResolvedValue({ error: { message: 'smtp' } })
    expect(await sendReauthCode()).toEqual({ ok: false, error: 'password_failed' })
  })
})

describe('changePassword', () => {
  const good = 'x'.repeat(MIN_PASSWORD)

  it.each([[undefined], [null], [123], [{}], ['x'.repeat(MIN_PASSWORD - 1)], ['']])('SEC-CP-01: invalid/short password %j → password_too_short without auth call', async (pw) => {
    expect(await changePassword(pw as never)).toEqual({ ok: false, error: 'password_too_short' })
    expect(m.auth.updateUser).not.toHaveBeenCalled()
  })
  it('UT-CP-02: boundary — exactly MIN_PASSWORD and exactly 72 chars are accepted; 73 → invalid_input', async () => {
    expect((await changePassword(good)).ok).toBe(true)
    expect((await changePassword('x'.repeat(72))).ok).toBe(true)
    expect(await changePassword('x'.repeat(73))).toEqual({ ok: false, error: 'invalid_input' })
  })
  // F-NEW-30 (P3): คอมเมนต์บอก "bcrypt ตัดที่ 72 ไบต์" แต่โค้ดนับ UTF-16 unit — รหัสผ่านภาษาไทย 25 ตัว = 75 ไบต์ ผ่านการเช็กแล้วโดนตัด/ถูก GoTrue ปฏิเสธเป็น password_failed ที่ไม่บอกเหตุผล
  it('UT-CP-03: limit is enforced in bytes, not characters', async () => {
    expect(await changePassword('ก'.repeat(25))).toEqual({ ok: false, error: 'invalid_input' })
  })
  it('SEC-CP-04: guest → unauthenticated', async () => {
    m.uid.mockResolvedValue(null)
    expect(await changePassword(good)).toEqual({ ok: false, error: 'unauthenticated' })
    expect(m.auth.updateUser).not.toHaveBeenCalled()
  })
  it('IT-CP-05: nonce is sent only when provided', async () => {
    await changePassword(good)
    expect(m.auth.updateUser).toHaveBeenLastCalledWith({ password: good })
    await changePassword(good, '123456')
    expect(m.auth.updateUser).toHaveBeenLastCalledWith({ password: good, nonce: '123456' })
    await changePassword(good, '')
    expect(m.auth.updateUser).toHaveBeenLastCalledWith({ password: good })
  })
  it.each([['reauthentication_needed'], ['reauthentication_not_valid']])('IT-CP-06: %s → reauth_required (UI asks for the emailed code)', async (code) => {
    m.auth.updateUser.mockResolvedValue({ error: { code, message: 'x' } })
    expect(await changePassword(good)).toEqual({ ok: false, error: 'reauth_required' })
  })
  it('SEC-CP-07: other errors → password_failed and the password is never logged', async () => {
    const pw = 'S3cret-Pass-Value'
    m.auth.updateUser.mockResolvedValue({ error: { code: 'weak_password', message: 'weak' } })
    expect(await changePassword(pw)).toEqual({ ok: false, error: 'password_failed' })
    expect(JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls)).not.toContain(pw)
  })
})

describe('getUser / getMyProfile', () => {
  const row = { id: UID, username: 'mali', pen_name: 'Mali', theme_clip: null }

  it('IT-GU-01: public lookup by username excluding soft-deleted users', async () => {
    queues.users = [{ data: row, error: null }]
    const u = await getUser('mali')
    expect(u).toMatchObject({ username: 'mali', theme_clip: null })
    expect(has('users', 0, 'eq', 'username', 'mali')).toBe(true)
    expect(has('users', 0, 'is', 'deleted_at', null)).toBe(true)
  })
  it('SEC-GU-02: selected columns never include private fields', async () => {
    queues.users = [{ data: row, error: null }]
    await getUser('mali')
    const cols = String(used('users')[0].find(([n]) => n === 'select')![1][0])
    for (const bad of ['email', 'role', 'deleted_at', 'phone', 'password']) expect(cols, bad).not.toMatch(new RegExp(`(^|[ ,])${bad}([ ,]|$)`))
  })
  it('IT-GU-03: maps embedded theme clip; not found → null; DB error → throws', async () => {
    const t = { id: 'c', status: 'active', is_default: false, start_ms: 0, end_ms: 1, label: null, track: { title: 'T', artist: null, thumb_url: null, provider_track_id: 'v', duration_sec: 1, embeddable: true, availability: 'available', status: 'approved' } }
    queues.users = [{ data: { ...row, theme_clip: t }, error: null }]
    expect((await getUser('mali'))?.theme_clip).toMatchObject({ id: 'c', video_id: 'v', playable: true })
    queues.users = [{ data: null, error: null }]
    expect(await getUser('ghost')).toBeNull()
    queues.users = [{ data: null, error: new Error('db') }]
    await expect(getUser('x')).rejects.toThrow('db')
  })
  it('SEC-GM-04: getMyProfile — guest → null without a query; logged-in is scoped to own id', async () => {
    m.uid.mockResolvedValue(null)
    expect(await getMyProfile()).toBeNull()
    expect(m.from).not.toHaveBeenCalled()
    m.uid.mockResolvedValue(UID)
    queues.users = [{ data: row, error: null }]
    expect(await getMyProfile()).toMatchObject({ id: UID })
    expect(has('users', 0, 'eq', 'id', UID)).toBe(true)
    expect(has('users', 0, 'is', 'deleted_at', null)).toBe(true)
  })
  it('IT-GM-05: getMyProfile — missing row → null; error → throws', async () => {
    queues.users = [{ data: null, error: null }]
    expect(await getMyProfile()).toBeNull()
    queues.users = [{ data: null, error: new Error('db') }]
    await expect(getMyProfile()).rejects.toThrow('db')
  })
})
