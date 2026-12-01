// apps/web/src/features/notifications/hooks/useNotifications.test.tsx   P1   UT-UNT-01..   (dom project; Supabase client is the boundary)
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNotifications } from './useNotifications'

type Item = { id: string; at: string; read: boolean }
const h = vi.hoisted(() => ({
    rpc: vi.fn(), removeChannel: vi.fn(), channel: vi.fn(),
    channels: [] as { name: string; filterArgs: unknown[]; onChange: () => void; status: (s: string) => void }[],
}))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: h.rpc, channel: h.channel, removeChannel: h.removeChannel }) }))
// the real registry maps DB rows to display items (covered by registry.test.ts): rows are already items here
vi.mock('../lib/registry', () => ({ toItems: (rows: unknown[]) => rows }))

const item = (id: string, read = false, at = `2026-11-0${id}T00:00:00Z`): Item => ({ id, at, read })
const page = (items: Item[], unread = 2, has_more = false) => ({ data: { items, unread, has_more }, error: null })
let vis: 'visible' | 'hidden' = 'visible'
const setVis = (v: 'visible' | 'hidden') => { vis = v; document.dispatchEvent(new Event('visibilitychange')) }
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
const listCalls = () => h.rpc.mock.calls.filter((c) => c[0] === 'notif_list')
const hook = (o: Partial<Parameters<typeof useNotifications>[0]> = {}) => renderHook(() => useNotifications({ userId: 'u1', ...o }))

beforeEach(() => {
    vi.useFakeTimers(); vis = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis })
    h.channels.length = 0; h.rpc.mockReset(); h.removeChannel.mockReset(); h.channel.mockReset()
    h.rpc.mockImplementation(async (name: string) => (name === 'notif_list' ? page([item('1'), item('2', true)], 1, true) : { data: null, error: null }))
    h.channel.mockImplementation((name: string) => {
        const ch = { name, filterArgs: [] as unknown[], onChange: () => { }, status: (() => { }) as (s: string) => void }
        h.channels.push(ch)
        const api = { on: (...a: unknown[]) => { ch.filterArgs = a.slice(0, 2); ch.onChange = a[2] as () => void; return api }, subscribe: (cb: (s: string) => void) => { ch.status = cb; return api } }
        return api
    })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('initial load', () => {
    it('UT-UNT-01 loads the first page through the notif_list RPC (page size 8, no cursor, all notifications)', async () => {
        const { result } = hook(); await settle()
        expect(h.rpc).toHaveBeenCalledWith('notif_list', { p_limit: 8, p_before: null, p_unread: false })
        expect(result.current).toMatchObject({ items: [item('1'), item('2', true)], unread: 1, hasMore: true, loaded: true, loading: false })
    })
    it('UT-UNT-02 pageSize and unreadOnly are passed to the RPC; initialUnread shows before the first response', async () => {
        const { result } = hook({ pageSize: 20, unreadOnly: true, initialUnread: 5 })
        expect(result.current.unread).toBe(5); expect(result.current.loaded).toBe(false)
        await settle(); expect(h.rpc).toHaveBeenCalledWith('notif_list', { p_limit: 20, p_before: null, p_unread: true })
    })
    it('UT-UNT-03 enabled = false: no request, no realtime channel', async () => {
        hook({ enabled: false }); await tick(130_000)
        expect(h.rpc).not.toHaveBeenCalled(); expect(h.channel).not.toHaveBeenCalled()
    })
    it('UT-UNT-04 an RPC error or empty data still ends the loading state (loaded = true, empty list)', async () => {
        h.rpc.mockResolvedValue({ data: null, error: new Error('x') })
        const a = hook(); await settle(); expect(a.result.current).toMatchObject({ items: [], loaded: true, loading: false })
        h.rpc.mockResolvedValue({ data: null, error: null })
        const b = hook(); await settle(); expect(b.result.current).toMatchObject({ items: [], loaded: true })
    })
    it('UT-UNT-05 a response without fields falls back to empty / 0 / false', async () => {
        h.rpc.mockResolvedValue({ data: {}, error: null })
        const { result } = hook(); await settle(); expect(result.current).toMatchObject({ items: [], unread: 0, hasMore: false, loaded: true })
    })
    it('UT-UNT-06 when two refreshes overlap only the newest answer is used (a slow old response cannot overwrite it)', async () => {
        let first!: (v: unknown) => void
        h.rpc.mockImplementationOnce(() => new Promise((r) => { first = r }))
        const { result } = hook()
        h.rpc.mockResolvedValueOnce(page([item('9')], 7))
        await act(async () => { await result.current.refresh() })
        expect(result.current.items).toEqual([item('9')])
        await act(async () => { first(page([item('1')], 1)); await Promise.resolve() })
        expect(result.current.items).toEqual([item('9')]); expect(result.current.unread).toBe(7)
    })
})

describe('loadMore / markRead / markAll', () => {
    it('UT-UNT-07 loadMore asks for items older than the last one, appends them without duplicates, updates unread / hasMore', async () => {
        const { result } = hook(); await settle()
        h.rpc.mockResolvedValueOnce(page([item('2', true), item('3')], 4, false))
        await act(async () => { await result.current.loadMore() })
        expect(h.rpc).toHaveBeenLastCalledWith('notif_list', { p_limit: 8, p_before: item('2').at, p_unread: false })
        expect(result.current.items.map((i) => i.id)).toEqual(['1', '2', '3']); expect(result.current).toMatchObject({ unread: 4, hasMore: false, loading: false })
    })
    it('UT-UNT-08 loadMore does nothing on an empty list, and a failed page request is swallowed (can be retried)', async () => {
        h.rpc.mockResolvedValue(page([], 0)); const a = hook(); await settle(); const n = h.rpc.mock.calls.length
        await act(async () => { await a.result.current.loadMore() }); expect(h.rpc.mock.calls.length).toBe(n)
        h.rpc.mockReset(); h.rpc.mockResolvedValueOnce(page([item('1')], 1, true))
        const b = hook(); await settle()
        h.rpc.mockRejectedValueOnce(new Error('net'))
        await act(async () => { await b.result.current.loadMore() }); expect(b.result.current.items).toHaveLength(1); expect(b.result.current.loading).toBe(false)
    })
    it('UT-UNT-09 markRead is optimistic: the item is read at once and notif_mark_read is called with the id', async () => {
        const { result } = hook(); await settle()
        await act(async () => { await result.current.markRead('1') })
        expect(result.current.items[0].read).toBe(true); expect(h.rpc).toHaveBeenCalledWith('notif_mark_read', { p_ids: ['1'] })
    })
    // F-B9-02 (found while writing this test): `was` is set inside the setItems updater, which React runs later (during render),
    // so `if (was) setUnread(...)` reads it too early and the badge is never decremented here; it only catches up when the realtime
    // refresh arrives. Fix: look the item up in `items` before calling setItems (or derive unread from the list).
    it.fails('UT-UNT-09b markRead also lowers the unread counter immediately (and never below 0)', async () => {
        const { result } = hook(); await settle()
        await act(async () => { await result.current.markRead('1') }); expect(result.current.unread).toBe(0)
        await act(async () => { await result.current.markRead('1') }); expect(result.current.unread).toBe(0)
    })
    it('UT-UNT-10 marking an already-read or unknown item does not change the unread counter', async () => {
        const { result } = hook(); await settle()
        await act(async () => { await result.current.markRead('2') }); expect(result.current.unread).toBe(1)
        await act(async () => { await result.current.markRead('nope') }); expect(result.current.unread).toBe(1)
    })
    it('UT-UNT-11 markAll marks every item read, zeroes the counter and calls notif_mark_all_read', async () => {
        const { result } = hook(); await settle()
        await act(async () => { await result.current.markAll() })
        expect(result.current.items.every((i) => i.read)).toBe(true); expect(result.current.unread).toBe(0)
        expect(h.rpc).toHaveBeenCalledWith('notif_mark_all_read')
    })
})

describe('realtime + polling', () => {
    it('UT-UNT-12 subscribes to this user\'s notifications rows only (filter recipient_id=eq.<id>) on a per-user channel', async () => {
        hook(); await settle()
        expect(h.channels).toHaveLength(1); expect(h.channels[0].name).toMatch(/^notif:u1:[a-z0-9]+$/)
        expect(h.channels[0].filterArgs).toEqual(['postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'recipient_id=eq.u1' }])
    })
    it('UT-UNT-13 a burst of change events causes ONE refresh, 400 ms after the last event', async () => {
        hook(); await settle(); const before = listCalls().length
        act(() => { h.channels[0].onChange(); h.channels[0].onChange() }); await tick(200); act(() => h.channels[0].onChange())
        await tick(399); expect(listCalls().length).toBe(before)
        await tick(1); expect(listCalls().length).toBe(before + 1)
    })
    it('UT-UNT-14 hidden tab: the channel is removed; back to visible: it re-subscribes, and refreshes only if the data is older than 60 s', async () => {
        hook(); await settle()
        act(() => setVis('hidden')); expect(h.removeChannel).toHaveBeenCalledTimes(1)
        const n = listCalls().length
        act(() => setVis('visible')); await tick(500); expect(h.channels).toHaveLength(2); expect(listCalls().length).toBe(n)
        act(() => setVis('hidden')); await tick(61_000); act(() => setVis('visible')); await tick(500)
        expect(h.channels).toHaveLength(3); expect(listCalls().length).toBe(n + 1)
    })
    it('UT-UNT-15 the polling fallback runs every 2 minutes ONLY while realtime is not connected and the tab is visible', async () => {
        hook(); await settle(); const n = listCalls().length
        await tick(120_000); expect(listCalls().length).toBe(n + 1)            // realtime never reported SUBSCRIBED -> poll
        act(() => h.channels[0].status('SUBSCRIBED')); await tick(120_000); expect(listCalls().length).toBe(n + 1)
        act(() => h.channels[0].status('CLOSED')); await tick(120_000); expect(listCalls().length).toBe(n + 2)
        vis = 'hidden'; await tick(120_000); expect(listCalls().length).toBe(n + 2)
    })
    it('UT-UNT-16 unmount removes the channel, the visibility listener and every timer', async () => {
        const { unmount } = hook(); await settle(); act(() => h.channels[0].onChange())
        unmount(); expect(h.removeChannel).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0)
        const n = h.rpc.mock.calls.length; act(() => setVis('visible')); await tick(200_000); expect(h.rpc.mock.calls.length).toBe(n)
    })
    it('UT-UNT-17 a tab that starts hidden does not open a channel until it becomes visible', async () => {
        vis = 'hidden'; hook(); await settle(); expect(h.channel).not.toHaveBeenCalled()
        act(() => setVis('visible')); expect(h.channel).toHaveBeenCalledTimes(1)
    })
})
