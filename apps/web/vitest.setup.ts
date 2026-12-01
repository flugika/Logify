import { vi } from 'vitest'
import '@testing-library/jest-dom/vitest'

/* ---------- Next.js runtime boundary (mock boundaries only, plan rule 3) ---------- */
vi.mock('server-only', () => ({}))

vi.mock('next/navigation', () => ({
    // Real redirect()/notFound() throw; keep that so code after them never runs in tests.
    redirect: vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`) }),
    permanentRedirect: vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`) }),
    notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND') }),
    useRouter: vi.fn(() => ({
        push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(),
    })),
    usePathname: vi.fn(() => '/'),
    useSearchParams: vi.fn(() => new URLSearchParams()),
}))

vi.mock('next/headers', () => ({
    // Next 15: both are async
    cookies: vi.fn(async () => ({
        get: vi.fn(() => undefined), getAll: vi.fn(() => []), has: vi.fn(() => false),
        set: vi.fn(), delete: vi.fn(),
    })),
    headers: vi.fn(async () => new Headers()),
}))

vi.mock('next/cache', () => ({
    revalidatePath: vi.fn(),
    revalidateTag: vi.fn(),
    unstable_cache: vi.fn((fn: unknown) => fn),
}))

/* ---------- Fake env: never point tests at a real project ---------- */
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
process.env.SHARE_SIGN_SECRET = 'test-share-secret-test-share-secret'

/* ---------- Browser APIs missing in jsdom (guarded: this file also runs in node) ---------- */
if (typeof window !== 'undefined') {
    window.matchMedia ??= ((query: string) => ({
        matches: false, media: query, onchange: null,
        addEventListener: vi.fn(), removeEventListener: vi.fn(),
        addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia

    class NoopObserver {
        observe() { } unobserve() { } disconnect() { }
        takeRecords() { return [] }
    }
    globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver
    globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver

    HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve())
    HTMLMediaElement.prototype.pause = vi.fn()
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never
    Element.prototype.scrollIntoView ??= vi.fn()
    window.scrollTo = vi.fn() as never
}