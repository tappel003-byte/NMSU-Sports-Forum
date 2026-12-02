import type { Context } from 'hono';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  CHAT: DurableObjectNamespace;
  UPLOADS?: R2Bucket;
  /** Workers AI (live site only): reads media guide photos into a draft roster. */
  AI?: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  SITE_NAME: string;
  MAIL_FROM: string;
  RESEND_API_KEY?: string;
  BOOTSTRAP_TOKEN?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  CFBD_API_KEY?: string;
  CFBD_BASE?: string;
  /** CollegeBasketballData.com base URL (tests point this at a local stand-in). Uses CFBD_API_KEY. */
  CBBD_BASE?: string;
  ESPN_BASE?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
}

export interface SessionUser {
  id: number;
  username: string;
  role: 'member' | 'moderator' | 'admin' | 'guest';
  status: 'active' | 'suspended';
  display_name: string | null;
  avatar_key: string | null;
  prefs: string;
  marked_read_at: number;
  created_at: number;
  trusted: number;
  email_verified?: number;
  joined_open?: number;
}

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser; sessionId: string } };
export type Ctx = Context<AppEnv>;
