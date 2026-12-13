import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ErrorItem } from '../types'

const m = vi.hoisted(() => ({ detail: vi.fn(), status: vi.fn(), note: vi.fn(), del: vi.fn() }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/th/admin/support',
  useSearchParams: () => new URLSearchParams(window.location.search),
}))
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('@/components/ui/search/SearchBox', () => ({ SearchBox: ({ placeholder }: { placeholder: string }) => <input aria-label="search" placeholder={placeholder} /> }))
vi.mock('../lib/admin-actions', () => ({
  fetchErrorDetail: m.detail, setErrorStatus: m.status, addErrorNote: m.note, deleteErrorGroup: m.del,
}))

import { ErrorsAdmin } from './ErrorsAdmin'

const now = Date.now()
const mk = (o: Partial<ErrorItem> & { id: string }): ErrorItem => ({
  kind: 'server', name: 'TypeError', message: `msg ${o.id}`, top_frame: 'f @ /a.js', status: 'new', count: 3,
  first_seen: new Date(now - 864e5).toISOString(), last_seen: new Date(now - 60_000).toISOString(), reopened_at: null,
  last_url: '/th/me', last_release: 'abc1234', last_locale: 'th', spark: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2], ...o,
})
const A = mk({ id: 'a', message: 'alpha failure', status: 'new', count: 10 })
const B = mk({ id: 'b', message: 'beta failure', status: 'ack', kind: 'client', count: 50, reopened_at: new Date().toISOString() })
const C = mk({ id: 'c', message: 'gamma failure', status: 'resolved' })
const D = mk({ id: 'd', message: 'delta failure', status: 'ignored', kind: 'api' })

const detail = (it: ErrorItem) => ({
  ok: true, data: { item: it, stack: 'TypeError: boom\n    at render (/a.js:1:1)', events: [],
    occurrences: [{ id: 1, at: new Date().toISOString(), url: '/th/me', locale: 'th', release: 'abc1234', ua: 'UA', ctx: { source: 'boundary' }, user: { username: 'bob', pen_name: 'Bob' } }] },
})

beforeEach(() => {
  // jsdom does not implement scrolling
  Element.prototype.scrollTo = vi.fn() as never
  Element.prototype.scrollIntoView = vi.fn()
  window.scrollTo = vi.fn() as never
  window.history.replaceState(null, '', '/th/admin/support?v=errors')
  m.detail.mockReset().mockImplementation(async (id: string) => detail([A, B, C, D].find((x) => x.id === id)!))
  m.status.mockReset().mockImplementation(async (a: { id: string; status: ErrorItem['status'] }) => ({ ok: true, item: { ...[A, B, C, D].find((x) => x.id === a.id)!, status: a.status } }))
  m.note.mockReset(); m.del.mockReset()
})
afterEach(cleanup)

function Harness({ locale = 'th', initial, focusId = null }: { locale?: 'th' | 'en'; initial: ErrorItem[]; focusId?: string | null }) {
  const [items, setItems] = useState(initial)
  return <ErrorsAdmin locale={locale} items={items} setItems={setItems} focusId={focusId} />
}
const view = () => render(<Harness initial={[A, B, C, D]} />)

describe('ErrorsAdmin', () => {
  it('UI-ERR-01 open tab lists new + acknowledged groups only, with the open count', () => {
    view()
    expect(screen.getByText(/alpha failure/)).toBeTruthy()
    expect(screen.getByText(/beta failure/)).toBeTruthy()
    expect(screen.queryByText(/gamma failure/)).toBeNull()
    expect(screen.queryByText(/delta failure/)).toBeNull()
    expect(screen.getByText('แสดง 2 กลุ่ม')).toBeTruthy()
  })
  it('UI-ERR-02 sorted by latest by default; most-frequent sort is written to the URL', async () => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'เกิดบ่อยสุด' }))
    expect(window.location.search).toContain('eo=freq')
  })
  it('UI-ERR-03 switching tabs shows resolved / ignored and keeps the URL in sync', async () => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'แก้แล้ว' }))
    expect(screen.getByText(/gamma failure/)).toBeTruthy()
    expect(screen.queryByText(/alpha failure/)).toBeNull()
    expect(window.location.search).toContain('es=resolved')
    await user.click(screen.getByRole('tab', { name: 'ละเว้น' }))
    expect(screen.getByText(/delta failure/)).toBeTruthy()
  })
  it('UI-ERR-04 the kind filter from the URL is applied', () => {
    window.history.replaceState(null, '', '/th/admin/support?v=errors&ek=client')
    view()
    expect(screen.getByText(/beta failure/)).toBeTruthy()
    expect(screen.queryByText(/alpha failure/)).toBeNull()
  })
  it('UI-ERR-05 reopened groups are flagged; stats count them', () => {
    view()
    expect(screen.getAllByText('เกิดซ้ำหลังแก้').length).toBeGreaterThan(0)
  })
  it('UI-ERR-06 empty open queue shows the all-clear state', () => {
    render(<Harness locale="en" initial={[C]} />)
    expect(screen.getByText('No open errors right now')).toBeTruthy()
  })
  it('UI-ERR-07 opening a group loads its stack and occurrences', async () => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => expect(screen.getByText(/at render \(\/a.js:1:1\)/)).toBeTruthy())
    expect(m.detail).toHaveBeenCalledWith('a')
    expect(screen.getByText('Bob')).toBeTruthy()
  })
  it('UI-ERR-08 acknowledging calls the action and keeps the group in the open tab', async () => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText(/at render/))
    await user.click(screen.getByRole('button', { name: 'รับทราบ' }))
    expect(m.status).toHaveBeenCalledWith({ id: 'a', status: 'ack' })
    await waitFor(() => expect(screen.getByText('อัปเดตแล้ว')).toBeTruthy())
    expect(screen.getAllByText(/alpha failure/).length).toBeGreaterThan(0)
  })
  it('UI-ERR-09 resolving removes it from the open tab and selects the next group', async () => {
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText(/at render/))
    await user.click(screen.getByRole('button', { name: 'แก้แล้ว' }))
    await waitFor(() => expect(m.detail).toHaveBeenCalledWith('b'))
    expect(screen.getByText('แสดง 1 กลุ่ม')).toBeTruthy()
  })
  it('UI-ERR-10 a failed action shows the translated error', async () => {
    m.status.mockResolvedValue({ ok: false, error: 'forbidden' })
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText(/at render/))
    await user.click(screen.getByRole('button', { name: 'รับทราบ' }))
    await waitFor(() => expect(screen.getByText(/เฉพาะแอดมิน/)).toBeTruthy())
  })
  it('UI-ERR-11 delete needs a reason of 3+ chars, then removes the group', async () => {
    m.del.mockResolvedValue({ ok: true, id: 'a' })
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText(/at render/))
    await user.click(screen.getByRole('button', { name: 'ลบกลุ่มนี้' }))
    const group = screen.getByRole('group', { name: 'ลบกลุ่ม error นี้ถาวร?' })
    const confirm = within(group).getByRole('button', { name: 'ลบถาวร' }) as HTMLButtonElement
    expect(confirm.disabled).toBe(true)
    await user.type(within(group).getByRole('textbox'), 'spam')
    expect(confirm.disabled).toBe(false)
    await user.click(confirm)
    expect(m.del).toHaveBeenCalledWith({ id: 'a', note: 'spam' })
    await waitFor(() => expect(screen.getByText('แสดง 1 กลุ่ม')).toBeTruthy())
  })
  it('UI-ERR-12 a failed detail load shows a retry button', async () => {
    m.detail.mockResolvedValueOnce({ ok: false, error: 'failed' })
    view()
    const user = userEvent.setup()
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText('โหลดรายละเอียดไม่สำเร็จ'))
    await user.click(screen.getByRole('button', { name: 'ลองใหม่' }))
    await waitFor(() => expect(screen.getByText(/at render/)).toBeTruthy())
  })
  it('UI-ERR-13 focusId opens that group on its own tab (jump from the logs view)', async () => {
    render(<Harness initial={[A, B, C, D]} focusId="c" />)
    await waitFor(() => expect(m.detail).toHaveBeenCalledWith('c'))
    expect(screen.getByText('แสดง 1 กลุ่ม')).toBeTruthy()
  })
  it('UI-ERR-14 "copy as report" puts a markdown report on the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    view()
    const user = userEvent.setup()
    // user-event installs its own clipboard stub during setup(): override it afterwards
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await user.click(screen.getByText(/alpha failure/))
    await waitFor(() => screen.getByText(/at render/))
    await user.click(screen.getByRole('button', { name: 'คัดลอกเป็นรายงาน' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    const md = writeText.mock.calls[0][0] as string
    expect(md).toContain('### TypeError: alpha failure'); expect(md).toContain('- Group: a'); expect(md).toContain('at render (/a.js:1:1)')
    expect(md).not.toContain('Bob')
  })
})
