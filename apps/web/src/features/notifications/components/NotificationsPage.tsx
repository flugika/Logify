'use client'
import { useEffect, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { getNotificationPrefs, setNotificationPref, type Pref } from '../lib/actions'
import { useNotifications } from '../hooks/useNotifications'
import { NOTIF_TYPES, type NotifType } from '../lib/registry'
import { NotificationList } from './NotificationList'
import { PushToggle } from './PushToggle'
import { RefreshButton } from './RefreshButton'

export function NotificationsPage({ locale, userId, initialUnread }: { locale: Locale; userId: string; initialUnread: number }) {
  const c = getT(locale).noti
  const [unreadOnly, setUnreadOnly] = useState(false)
  const n = useNotifications({ userId, initialUnread, pageSize: 20, unreadOnly })
  const [prefs, setPrefs] = useState<Record<string, Pref>>({})

  useEffect(() => { void getNotificationPrefs().then((l) => setPrefs(Object.fromEntries(l.map((p) => [p.type, p])))) }, [])

  const get = (t: NotifType): Pref => prefs[t] ?? { type: t, in_app: true, push: true }
  async function toggle(t: NotifType, k: 'in_app' | 'push') {
    const cur = get(t), next = { ...cur, [k]: !cur[k] }
    setPrefs((p) => ({ ...p, [t]: next }))
    if (!(await setNotificationPref(t, next.in_app, next.push))) setPrefs((p) => ({ ...p, [t]: cur }))
  }

  const tab = (on: boolean, label: string, set: boolean) => (
    <button type="button" role="tab" aria-selected={on} onClick={() => setUnreadOnly(set)}
      className={`rounded-full px-3.5 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${on ? 'bg-text text-[rgb(var(--bg))]' : 'text-text/70 hover:bg-text/[.07]'}`}>
      {label}
    </button>
  )

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8">
      <header className="mb-4 flex items-center gap-2">
        <h1 className="mr-auto font-serif text-2xl font-bold">{c.title}</h1>
        <RefreshButton onRefresh={n.refresh} busy={n.loading} label={c.refresh} busyLabel={c.refreshing} doneLabel={c.refreshed} />
        {n.unread > 0 && <button type="button" onClick={n.markAll} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-text/75 hover:bg-text/[.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">{c.markAll}</button>}
      </header>

      <div role="tablist" aria-label={c.title} className="mb-3 flex gap-1.5">
        {tab(!unreadOnly, c.tabAll, false)}
        {tab(unreadOnly, n.unread ? `${c.tabUnread} (${n.unread})` : c.tabUnread, true)}
      </div>

      <NotificationList items={n.items} loaded={n.loaded} locale={locale} unreadOnly={unreadOnly} onRead={n.markRead} />
      {n.hasMore && (
        <button type="button" onClick={n.loadMore} disabled={n.loading} className="mx-auto mt-3 block rounded-xl px-4 py-2 text-sm font-medium text-text/80 ring-1 ring-text/15 hover:bg-text/[.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50">
          {c.loadMore}
        </button>
      )}

      <section className="mt-10 space-y-4" aria-labelledby="notif-prefs">
        <PushToggle locale={locale} />
        <h2 id="notif-prefs" className="font-serif text-lg font-bold">{c.prefs.title}</h2>
        <table className="w-full text-sm">
          <thead className="text-xs text-text/60">
            <tr><th scope="col" className="py-1 text-left font-medium"><span className="sr-only">{c.prefs.title}</span></th>
              <th scope="col" className="w-20 py-1 font-medium">{c.prefs.inApp}</th><th scope="col" className="w-20 py-1 font-medium">{c.prefs.push}</th></tr>
          </thead>
          <tbody>
            {NOTIF_TYPES.map((t) => (
              <tr key={t} className="border-t border-text/10">
                <th scope="row" className="py-2.5 pr-2 text-left font-normal">{c.types[t]}</th>
                {(['in_app', 'push'] as const).map((k) => (
                  <td key={k} className="text-center">
                    <input type="checkbox" checked={get(t)[k]} onChange={() => toggle(t, k)} aria-label={`${c.types[t]}: ${k === 'in_app' ? c.prefs.inApp : c.prefs.push}`} className="h-4 w-4 accent-[rgb(var(--c-accent))]" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
