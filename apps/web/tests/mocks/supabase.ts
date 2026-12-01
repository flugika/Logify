import { vi } from 'vitest'

/**
 * Chainable Supabase mock (plan section 3.2).
 *
 *   const sb = createSupabaseMock()
 *   sb.on('from:articles', { data: { id: 'a1' } })        // next terminal call on from('articles')
 *   sb.on('rpc:notif_list', { data: { items: [] } })
 *   sb.setUser({ id: 'u1' })                                // auth.getUser()
 *   ...call code under test with sb.client...
 *   expect(sb.ops('from:articles')).toContainEqual(['is', 'deleted_at', null])   // assert the FILTERS, not just "was called"
 *
 * Responses are consumed in order; the last one repeats. No script => { data: null, error: null }.
 */
export type SbResult = { data?: unknown; error?: { message: string; code?: string } | null; count?: number | null }
export type Op = [method: string, ...args: unknown[]]
export type SbResponse = { data: unknown; error: NonNullable<SbResult['error']> | null; count: number | null }

/** Query-builder methods the mock accepts. Add new ones here; a typo then fails typecheck. */
type ChainMethod =
    | 'select' | 'insert' | 'update' | 'upsert' | 'delete'
    | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'is' | 'in'
    | 'contains' | 'containedBy' | 'overlaps' | 'textSearch' | 'match' | 'not' | 'or' | 'filter'
    | 'order' | 'limit' | 'range' | 'abortSignal' | 'returns' | 'overrideTypes' | 'throwOnError' | 'csv'

export type SbBuilder = PromiseLike<SbResponse> &
    Record<ChainMethod, (...args: unknown[]) => SbBuilder> &
    Record<'single' | 'maybeSingle', () => Promise<SbResponse>>

export function createSupabaseMock() {
    const scripts = new Map<string, SbResult[]>()
    const log = new Map<string, Op[][]>() // key -> one op list per chain
    let user: { id: string;[k: string]: unknown } | null = null
    let authError: { message: string } | null = null

    const next = (key: string): SbResult => {
        const q = scripts.get(key)
        if (!q || q.length === 0) return { data: null, error: null }
        return q.length > 1 ? q.shift()! : q[0]
    }

    const chain = (key: string): SbBuilder => {
        const ops: Op[] = []
        log.set(key, [...(log.get(key) ?? []), ops])
        const settle = (): SbResponse => {
            const r = next(key)
            return { data: r.data ?? null, error: r.error ?? null, count: r.count ?? null }
        }
        // A Proxy cannot be typed structurally, so the cast lives here, in one place.
        const proxy: SbBuilder = new Proxy({} as SbBuilder, {
            get(_t, prop: string) {
                if (prop === 'then') {
                    // awaiting the builder directly (no .single()) resolves the scripted result
                    return (res?: (v: SbResponse) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(settle()).then(res, rej)
                }
                return (...args: unknown[]) => {
                    ops.push([prop, ...args])
                    if (prop === 'single' || prop === 'maybeSingle') return Promise.resolve(settle())
                    return proxy
                }
            },
        })
        return proxy
    }

    const client = {
        from: vi.fn((table: string) => chain(`from:${table}`)),
        rpc: vi.fn((name: string, args?: unknown) => {
            const c = chain(`rpc:${name}`)
                ; (log.get(`rpc:${name}`)!.at(-1) as Op[]).push(['args', args])
            return c
        }),
        auth: {
            getUser: vi.fn(async () => ({ data: { user }, error: authError })),
            getSession: vi.fn(async () => ({ data: { session: user ? { user } : null }, error: authError })),
        },
        channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() })),
        removeChannel: vi.fn(),
    }

    return {
        client,
        /** queue a scripted result for 'from:<table>' or 'rpc:<name>' */
        on(key: string, result: SbResult) { scripts.set(key, [...(scripts.get(key) ?? []), result]); return this },
        setUser(u: typeof user, err: typeof authError = null) { user = u; authError = err },
        /** ops of the most recent chain for key, e.g. [['select','*'],['eq','id','a1'],['maybeSingle']] */
        ops(key: string): Op[] { return log.get(key)?.at(-1) ?? [] },
        /** every chain started for key */
        allOps(key: string): Op[][] { return log.get(key) ?? [] },
        reset() { scripts.clear(); log.clear(); user = null; authError = null },
    }
}
export type SupabaseMock = ReturnType<typeof createSupabaseMock>