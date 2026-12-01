import { ThemeClip } from "./lib/theme-clip";

export type UserRole = 'user' | 'admin' | 'moderator'

export type User = {
    id: string;
    username: string;
    pen_name: string;
    tagline: string | null;
    bio: string | null;
    avatar_path?: string | null;
    cover_path?: string | null;
    follower_count: number;
    following_count?: number;
    role?: UserRole;

    // Social Media Links
    facebook_url?: string | null;
    instagram_url?: string | null;
    x_url?: string | null;
    website_url?: string | null;
    links?: Record<string, unknown>[];
    theme_clip_id?: string | null;
    theme_clip?: ThemeClip | null;
}