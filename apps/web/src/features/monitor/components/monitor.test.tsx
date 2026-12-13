import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ApiSummary, TailLine } from '../types'
import type { ErrorItem } from '@/features/errors/types'

const m = vi.hoisted(() => ({ tail: vi.fn(), api: vi.fn(), detail: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => '/th/admin/support', useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('next/link', () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }))
vi.mock('@/components/ui/search/SearchBox', () => ({ SearchBox: () => <input aria-label="search" /> }))
vi.mock('../lib/actions', () => ({ fetchErrorTail: m.tail, fetchApiSummary: m.api }))
vi.mock('@/features/errors/lib/admin-actions', () => ({ fetchErrorDetail: m.detail, setErrorStatus: vi.fn(), addErrorNote: vi.fn(), deleteErrorGroup: vi.fn() }))

import { ApiPanel } from './ApiPanel'
import { LogStream } from './LogStream'
import { MonitorConsole } from './MonitorConsole'

const now = Date.now()
const line = (id: number, o: Partial<TailLine> = {}): TailLine => ({
  id, at: new Date(now - 1000 * (10 - id)).toISOString(), group_id: `g${id}`, kind: 'server', name: 'TypeError', message: `boom ${id}`,
  url: '/th/me', locale: 'th', release: 'abc', status: 'new', count: 1, fp: `fp${id}`.padEnd(8, '0'), ...o,
})
const summary = (o: Partial<ApiSummary> = {}): ApiSummary => ({
  window_minutes: 60, bin_minutes: 1, generated_at: new Date().toISOString(),
  totals: { n: 1200, s2xx: 1100, s3xx: 20, s4xx: 60, s5xx: 20, avg_ms: 120, p50_ms: 80, p95_ms: 900, p99_ms: 2100, max_ms: 4000 },
  by_status: [{ status: 200, n: 1100 }, { status: 404, n: 60 }, { status: 500, n: 20 }, { status: 304, n: 20 }],
  routes: [
    { route: '/api/fast', method: 'GET', n: 1000, e4xx: 0, e5xx: 0, avg_ms: 20, p50_ms: 15, p95_ms: 60, max_ms: 200 },
    { route: '/api/slow', method: 'POST', n: 100, e4xx: 10, e5xx: 20, avg_ms: 1800, p50_ms: 1500, p95_ms: 3000, max_ms: 4000 },
  ],
  timeline: [{ t: new Date(now - 60000).toISOString(), n: 600, s2: 550, s3: 10, s4: 30, s5: 10 }, { t: new Date(now).toISOString(), n: 600, s2: 550, s3: 10, s4: 30, s5: 10 }],
  slow: [{ at: new Date(now).toISOString(), route: '/api/slow', method: 'POST', status: 200, ms: 3100 }],
  alerts: [{ type: '5xx_rate', route: '/api/slow', method: 'POST', n: 100, rate: 0.2 }], ...o,
})
const item = (id: string, status: ErrorItem['status'] = 'new'): ErrorItem => ({
  id, kind: 'server', name: 'TypeError', message: `msg ${id}`, top_frame: null, status, count: 2, first_seen: new Date().toISOString(), last_seen: new Date().toISOString(),
  reopened_at: null, last_url: '/th/me', last_release: 'abc', last_locale: 'th', spark: new Array(14).fill(0),
})

beforeEach(() => {
  Element.prototype.scrollTo = vi.fn() as never
  Element.prototype.scrollIntoView = vi.fn()
  window.scrollTo = vi.fn() as never
  window.history.replaceState(null, '', '/th/admin/support?v=errors')
  m.tail.mockReset().mockResolvedValue({ ok: true, lines: [line(1), line(2, { kind: 'client', message: 'dom blew up', count: 5 })] })
  m.api.mockReset().mockResolvedValue({ ok: true, data: summary() })
  m.detail.mockReset().mockResolvedValue({ ok: false, error: 'failed' })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('LogStream', () => {
  it('MON-UI-01 renders lines (time, kind tag, url, message, ×count) and the prompt', async () => {
    render(<LogStream locale="en" onOpen={() => {}} />)
    await waitFor(() => expect(screen.getByText(/boom 1/)).toBeTruthy())
    expect(screen.getByText('dom blew up')).toBeTruthy()
    expect(screen.getByText('×5')).toBeTruthy()
    expect(screen.getByText('SRV')).toBeTruthy(); expect(screen.getByText('CLI')).toBeTruthy()
    expect(m.tail).toHaveBeenCalledWith(0)
  })
  it('MON-UI-02 text and kind filters narrow the stream', async () => {
    render(<LogStream locale="en" onOpen={() => {}} />)
    await waitFor(() => screen.getByText(/boom 1/))
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('search message, page or id'), 'dom')
    expect(screen.queryByText(/boom 1/)).toBeNull(); expect(screen.getByText('dom blew up')).toBeTruthy()
    await user.clear(screen.getByLabelText('search message, page or id'))
    await user.click(screen.getByRole('button', { name: '--server' }))
    expect(screen.queryByText('dom blew up')).toBeNull(); expect(screen.getByText(/boom 1/)).toBeTruthy()
  })
  it('MON-UI-03 clicking a line opens its group', async () => {
    const onOpen = vi.fn()
    render(<LogStream locale="en" onOpen={onOpen} />)
    await waitFor(() => screen.getByText(/boom 1/))
    await userEvent.setup().click(screen.getByText(/boom 1/))
    expect(onOpen).toHaveBeenCalledWith('g1')
  })
  it('MON-UI-04 polls with the last seen id every 5s and appends only new lines; pause stops polling', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<LogStream locale="en" onOpen={() => {}} />)
    await waitFor(() => screen.getByText(/boom 1/))
    m.tail.mockResolvedValue({ ok: true, lines: [line(3, { message: 'late one' })] })
    await act(async () => { await vi.advanceTimersByTimeAsync(5100) })
    expect(m.tail).toHaveBeenLastCalledWith(2)
    expect(screen.getByText('late one')).toBeTruthy(); expect(screen.getByText(/boom 1/)).toBeTruthy()
    const calls = m.tail.mock.calls.length
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(screen.getByRole('button', { name: 'Pause' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(11000) })
    expect(m.tail.mock.calls.length).toBe(calls)
  })
  it('MON-UI-05 empty / not-ready / error states', async () => {
    m.tail.mockResolvedValue({ ok: true, lines: [] })
    const a = render(<LogStream locale="en" onOpen={() => {}} />)
    await waitFor(() => expect(screen.getByText(/No errors on record/)).toBeTruthy())
    a.unmount()
    m.tail.mockResolvedValue({ ok: false, error: 'not_ready' })
    render(<LogStream locale="en" onOpen={() => {}} />)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('20261207000000_api_monitoring'))
  })
})

describe('ApiPanel', () => {
  it('MON-UI-10 shows totals, status codes, routes (slow/fail flags) and the slow log', async () => {
    render(<ApiPanel locale="en" />)
    await waitFor(() => expect(screen.getByText('/api/fast')).toBeTruthy())
    expect(screen.getByText('1,200')).toBeTruthy()
    expect(screen.getByText('Not Found')).toBeTruthy(); expect(screen.getByText('Internal Error')).toBeTruthy()
    const row = screen.getByText('/api/slow', { selector: '.mon-route' }).closest('tr')!
    expect(within(row).getByText('SLOW')).toBeTruthy(); expect(within(row).getByText('FAIL')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('POST /api/slow is returning 5xx at 20%')
    expect(screen.getByText('Slow requests (≥ 1.5s)')).toBeTruthy()
    expect(m.api).toHaveBeenCalledWith(60)
  })
  it('MON-UI-11 changing the window reloads; sorting by p95 puts the slowest route first', async () => {
    render(<ApiPanel locale="en" />)
    await waitFor(() => screen.getByText('/api/fast'))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '24 hours' }))
    await waitFor(() => expect(m.api).toHaveBeenLastCalledWith(1440))
    await waitFor(() => screen.getByText('/api/fast'))
    const order = () => screen.getAllByText(/^\/api\//, { selector: '.mon-route' }).map((e) => e.textContent)
    expect(order()).toEqual(['/api/fast', '/api/slow'])
    await user.click(screen.getByRole('button', { name: /^p95/ }))
    expect(order()).toEqual(['/api/slow', '/api/fast'])
  })
  it('MON-UI-12 no traffic shows how to wrap a route; not-ready explains the migration; errors can retry', async () => {
    m.api.mockResolvedValue({ ok: true, data: summary({ totals: { n: 0, s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0, avg_ms: null, p50_ms: null, p95_ms: null, p99_ms: null, max_ms: 0 } }) })
    const a = render(<ApiPanel locale="en" />)
    await waitFor(() => expect(screen.getByText(/withApiMetrics\(handler/)).toBeTruthy())
    a.unmount()
    m.api.mockResolvedValue({ ok: false, error: 'not_ready' })
    const b = render(<ApiPanel locale="en" />)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('20261207000000_api_monitoring'))
    b.unmount()
    m.api.mockResolvedValueOnce({ ok: false, error: 'failed' })
    render(<ApiPanel locale="en" />)
    await waitFor(() => screen.getByRole('button', { name: 'Try again' }))
    m.api.mockResolvedValue({ ok: true, data: summary() })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByText('/api/fast')).toBeTruthy())
  })
})

describe('MonitorConsole', () => {
  it('MON-UI-20 status line shows health + counts; default view is logs', async () => {
    render(<MonitorConsole locale="en" initial={[item('a'), item('b', 'ack'), item('c', 'resolved')]} />)
    await waitFor(() => expect(screen.getByText('DEGRADED')).toBeTruthy())
    expect(screen.getByText('1,200')).toBeTruthy()
    await waitFor(() => screen.getByText(/boom 1/))
  })
  it('MON-UI-21 switching views writes ?mv= and mounts the matching panel', async () => {
    render(<MonitorConsole locale="en" initial={[item('a')]} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'api' }))
    expect(window.location.search).toContain('mv=api')
    await waitFor(() => expect(screen.getByText('/api/fast')).toBeTruthy())
    await user.click(screen.getByRole('button', { name: 'logs' }))
    expect(window.location.search).not.toContain('mv=')
  })
  it('MON-UI-22 clicking a log line jumps to the groups view with that group opened', async () => {
    m.tail.mockResolvedValue({ ok: true, lines: [line(1, { group_id: 'a', message: 'from log' })] })
    m.detail.mockResolvedValue({ ok: true, data: { item: item('a'), stack: 'S', occurrences: [], events: [] } })
    render(<MonitorConsole locale="en" initial={[item('a')]} />)
    await waitFor(() => screen.getByText('from log'))
    await userEvent.setup().click(screen.getByText('from log'))
    await waitFor(() => expect(m.detail).toHaveBeenCalledWith('a'))
    expect(window.location.search).toContain('mv=groups')
  })
  it('MON-UI-23 idle when the summary is unavailable (migration not run)', async () => {
    m.api.mockResolvedValue({ ok: false, error: 'not_ready' })
    render(<MonitorConsole locale="en" initial={[]} />)
    await waitFor(() => expect(screen.getByText('No API data yet')).toBeTruthy())
    expect(screen.getByText('NO TRAFFIC')).toBeTruthy()
  })
})
