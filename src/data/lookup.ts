// Browser side of the public lookup: calls the lookup Worker, remembers who
// "me" and the friends are (URL params first, so links are shareable, then
// localStorage), and keeps the level log between visits.

import type { ApiError, PublicProfile, SearchHit } from "./api.ts";
import { type LevelChange, type LevelLog, recordLevels, toDataset } from "./public.ts";
import type { Dataset } from "./types.ts";

/** Lookup Worker base URL; empty disables the lookup. Dev defaults to `wrangler dev`. */
export const API_URL = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:8787" : "")).replace(/\/+$/, "");
export const MAX_FRIENDS = 8;
const MEMBER_ID = /^\d{4,12}$/;
const PICKS_KEY = "knltbae.picks";
const LOG_KEY = "knltbae.levels";

export interface Picks {
  me: string;
  friends: string[];
}

// Storage can be blocked (private mode, previews): picks then live only in the URL.
function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not persisted; fine.
  }
}

function clean(p: Partial<Picks> | null): Picks | null {
  if (!p || typeof p.me !== "string" || !MEMBER_ID.test(p.me)) return null;
  const friends = Array.isArray(p.friends) ? p.friends.filter((f) => typeof f === "string" && MEMBER_ID.test(f) && f !== p.me) : [];
  return { me: p.me, friends: [...new Set(friends)].slice(0, MAX_FRIENDS) };
}

/** `?me=<id>&friends=<id>,<id>` wins over what this browser saved. */
export function readPicks(): Picks | null {
  const q = new URLSearchParams(location.search);
  if (q.has("me")) return clean({ me: q.get("me") ?? "", friends: (q.get("friends") ?? "").split(",").filter(Boolean) });
  return clean(load<Picks>(PICKS_KEY));
}

/** Saves the picks in this browser and in the address bar (null clears both). */
export function savePicks(p: Picks | null): void {
  save(PICKS_KEY, p);
  const url = new URL(location.href);
  url.searchParams.delete("me");
  url.searchParams.delete("friends");
  if (p) {
    url.searchParams.set("me", p.me);
    if (p.friends.length) url.searchParams.set("friends", p.friends.join(","));
  }
  history.replaceState(null, "", url.toString().replace(/%2C/g, ","));
}

async function api<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path);
  } catch {
    throw new Error("The lookup service is unreachable.");
  }
  const body = (await res.json().catch(() => null)) as T | ApiError | null;
  if (!res.ok || body == null) throw new Error((body as ApiError | null)?.error ?? `Lookup failed (HTTP ${res.status}).`);
  return body as T;
}

export const isMemberId = (s: string) => MEMBER_ID.test(s.trim());

/** Search by name, or by member number (then it is a direct profile lookup). */
export async function searchPlayers(q: string): Promise<SearchHit[]> {
  const term = q.trim();
  if (isMemberId(term)) {
    try {
      const p = await fetchProfile(term);
      return [{ memberId: p.memberId, name: p.name, ...(p.club ? { place: p.club } : {}) }];
    } catch (e) {
      if (/not found/i.test((e as Error).message)) return [];
      throw e;
    }
  }
  return api<SearchHit[]>(`/api/search?q=${encodeURIComponent(term)}`);
}

export const fetchProfile = (id: string) => api<PublicProfile>(`/api/player/${id}`);

/** Runs `fn` over `items` with at most `n` in flight, keeping the order. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]).then(
        (value) => ({ status: "fulfilled", value }) as const,
        (reason) => ({ status: "rejected", reason }) as const,
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
  return out;
}

export interface PublicLoad {
  data: Dataset;
  changes: LevelChange[];
  failed: string[]; // friends that could not be loaded
}

/** Fetches me and the friends (a few at a time, to go easy on toernooi.nl). */
export async function loadPublic(picks: Picks): Promise<PublicLoad> {
  const ids = [picks.me, ...picks.friends];
  const results = await pool(ids, 3, fetchProfile);
  const first = results[0];
  if (first.status === "rejected") throw first.reason;
  const friends = results.slice(1).flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const failed = ids.slice(1).filter((_, i) => results[i + 1].status === "rejected");
  const today = new Date().toISOString().slice(0, 10);
  const { log, changes } = recordLevels(load<LevelLog>(LOG_KEY) ?? {}, [first.value, ...friends], today);
  save(LOG_KEY, log);
  return { data: toDataset(first.value, friends, log), changes, failed };
}
