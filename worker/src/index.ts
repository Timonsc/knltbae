// KNLTBae lookup Worker: a small, cached, CORS-restricted proxy that lets the
// static site look up public (logged-out) KNLTB player data on
// www.toernooi.nl, which sends no CORS headers itself.
//
//   GET /api/search?q=<name>       -> SearchHit[]
//   GET /api/player/<memberNumber> -> PublicProfile

import type { ApiError } from "../../src/data/api.ts";
import { Toernooi, UpstreamError } from "./toernooi.ts";

interface Env {
  CACHE: KVNamespace;
  /** Optional rate limiter, counted only on cache misses (upstream fetches). */
  LIMITER?: RateLimit;
  /** Comma-separated origins allowed to call the API; localhost is always allowed. */
  ALLOWED_ORIGINS?: string;
}

/** Results are cached this long (KV; the Cache API is a no-op on workers.dev). */
const CACHE_TTL = 30 * 60;
const MAX_HITS = 20;
const MEMBER_ID = /^\d{4,12}$/;

let client: Toernooi | null = null;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    const cors = corsHeaders(origin, env);
    if (origin && !cors) return json({ error: "origin not allowed" }, 403);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors ?? {} });
    if (req.method !== "GET") return json({ error: "method not allowed" }, 405, cors);

    let key: string;
    let load: (t: Toernooi) => Promise<unknown>;
    const player = url.pathname.match(/^\/api\/player\/([^/]+)$/);
    if (url.pathname === "/api/search") {
      const q = (url.searchParams.get("q") ?? "").replace(/\s+/g, " ").trim();
      if (q.length < 2 || q.length > 60) return json({ error: "q must be 2-60 characters" }, 400, cors);
      key = `v1:search:${q.toLowerCase()}`;
      load = async (t) => (await t.search(q)).slice(0, MAX_HITS);
    } else if (player) {
      const id = player[1];
      if (!MEMBER_ID.test(id)) return json({ error: "member number must be 4-12 digits" }, 400, cors);
      key = `v1:player:${id}`;
      load = (t) => t.player(id);
    } else {
      return json({ error: "not found" }, 404, cors);
    }

    const cached = await env.CACHE.get(key);
    if (cached) return respond(cached, cors, "HIT");
    if (env.LIMITER) {
      const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
      const { success } = await env.LIMITER.limit({ key: ip });
      if (!success) return json({ error: "too many lookups, try again in a minute" }, 429, cors);
    }
    client ??= new Toernooi(env.CACHE);
    try {
      const result = await load(client);
      if (result == null) return json({ error: "player not found" }, 404, cors);
      const body = JSON.stringify(result);
      await env.CACHE.put(key, body, { expirationTtl: CACHE_TTL });
      return respond(body, cors, "MISS");
    } catch (e) {
      console.error(e);
      const message = e instanceof UpstreamError ? e.message : "lookup failed";
      return json({ error: message }, 502, cors);
    }
  },
} satisfies ExportedHandler<Env>;

function corsHeaders(origin: string | null, env: Env): Record<string, string> | null {
  if (!origin) return null;
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!local && !allowed.includes(origin)) return null;
  return { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Max-Age": "86400", Vary: "Origin" };
}

function respond(body: string, cors: Record<string, string> | null, cache: "HIT" | "MISS"): Response {
  return new Response(body, {
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300", "X-Cache": cache },
  });
}

function json(body: ApiError, status: number, cors?: Record<string, string> | null): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
}
