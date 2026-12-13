'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { toItems, type NotifItem, type NotifRow } from '../lib/registry'

type Page = { items: NotifItem[]; unread: number; hasMore: boolean }

/**
 * เรียก Supabase RPC จากเบราว์เซอร์ตรง ๆ (ไม่ผ่าน server action) จึงไม่มี POST เข้าหน้าเว็บเรา
 * สิทธิ์ถูกบังคับที่ DB (notif_* ผูกกับ auth.uid()) ไม่ต้องเชื่อฝั่ง client
 * - โหลดครั้งเดียว แล้ว Realtime เป็นตัวอัปเดต · polling เป็นแค่ตัวสำรองตอน Realtime หลุด
 * - แท็บถูกซ่อน = ตัด Realtime ทิ้ง (แผนฟรีของ Supabase จำกัดจำนวน connection)
 */
export function useNotifications(o: { userId: string; initialUnread?: number; pageSize?: number; unreadOnly?: boolean; enabled?: boolean }) {
  const { userId, pageSize = 8, unreadOnly = false, enabled = true } = o
  const [items, setItems] = useState<NotifItem[]>([])
  const [unread, setUnread] = useState(o.initialUnread ?? 0)
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const seq = useRef(0)
  const lastAt = useRef(0)

  const fetchPage = useCallback(async (before?: string | null): Promise<Page> => {
    const { data, error } = await createClient().rpc('notif_list', { p_limit: pageSize, p_before: before ?? null, p_unread: unreadOnly })
    if (error || !data) throw error ?? new Error('empty')
    const d = data as { items?: unknown[]; unread?: number; has_more?: boolean }
    return { items: toItems((d.items ?? []) as NotifRow[]), unread: d.unread ?? 0, hasMore: !!d.has_more }
  }, [pageSize, unreadOnly])

  const refresh = useCallback(async () => {
    const my = ++seq.current
    setLoading(true)
    try {
      const r = await fetchPage()
      if (my !== seq.current) return
      lastAt.current = Date.now()
      setItems(r.items); setUnread(r.unread); setHasMore(r.hasMore); setLoaded(true)
    } catch { if (my === seq.current) setLoaded(true) }
    finally { if (my === seq.current) setLoading(false) }
  }, [fetchPage])

  const loadMore = useCallback(async () => {
    const last = items[items.length - 1]
    if (!last || loading) return
    setLoading(true)
    try {
      const r = await fetchPage(last.at)
      setItems((cur) => [...cur, ...r.items.filter((n) => !cur.some((c) => c.id === n.id))])
      setHasMore(r.hasMore); setUnread(r.unread)
    } catch { /* ลองใหม่ได้ด้วยการกดอีกครั้ง */ }
    finally { setLoading(false) }
  }, [items, loading, fetchPage])

  const markRead = useCallback(async (id: string) => {
    const target = items.find((n) => n.id === id)
    if (target && !target.read) {
      setItems((cur) => cur.map((n) => (n.id === id ? { ...n, read: true } : n)))
      setUnread((u) => Math.max(0, u - 1))
    }
    await createClient().rpc('notif_mark_read', { p_ids: [id] })
  }, [items])

  const markAll = useCallback(async () => {
    setItems((cur) => cur.map((n) => ({ ...n, read: true })))
    setUnread(0)
    await createClient().rpc('notif_mark_all_read')
  }, [])

  useEffect(() => { if (enabled) void refresh() }, [enabled, refresh])

  useEffect(() => {
    if (!enabled) return
    const sb = createClient()
    let ch: ReturnType<typeof sb.channel> | null = null
    let live = false
    let t: ReturnType<typeof setTimeout> | undefined
    const soon = () => { clearTimeout(t); t = setTimeout(() => void refresh(), 400) }
    const start = () => {
      if (ch) return
      ch = sb.channel(`notif:${userId}:${Math.random().toString(36).slice(2, 8)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` }, soon)
        .subscribe((s) => { live = s === 'SUBSCRIBED' })
    }
    const stop = () => { if (ch) { void sb.removeChannel(ch); ch = null; live = false } }
    const onVis = () => {
      if (document.visibilityState === 'visible') { start(); if (Date.now() - lastAt.current > 60_000) soon() }
      else stop()
    }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVis)
    const poll = setInterval(() => { if (document.visibilityState === 'visible' && !live) void refresh() }, 120_000)
    return () => { clearTimeout(t); clearInterval(poll); document.removeEventListener('visibilitychange', onVis); stop() }
  }, [enabled, userId, refresh])

  return { items, unread, hasMore, loading, loaded, refresh, loadMore, markRead, markAll }
}
