import { User } from "../profile/types";
import { LangMix } from "./lib/detect-lang";

// ชื่อ field อิงตาม supabase/migrations/*_init_schema.sql
export type TipTapNode = {
    type: string
    text?: string
    marks?: {
        type: string;
        attrs?: Record<string, unknown>
    }[]
    content?: TipTapNode[]
}

export type ArticleAuthor = Pick<
    User,
    'id' | 'username' | 'pen_name' | 'tagline' | 'avatar_path'
>

export type Article = {
    id: string;
    slug: string;
    title: string;
    lang: string
    lang_mix: LangMix
    author: ArticleAuthor;
    category: string;
    moods: string[] // slug;
    // ตัวแรก = primary
    excerpt: string;
    content: TipTapNode;
    reading_minutes: number
    clip_id: string | null;
    book_id: string | null;
    editors_pick: boolean
    like_count: number;
    save_count: number;
    share_count: number;
    view_count?: number;
    reads_completed: number;
    published_at: string;
    cover_path?: string | null;
    hook_start_ms: number | null;
    hook_end_ms: number | null;
    music?: { title: string; artist: string | null } | null;
}