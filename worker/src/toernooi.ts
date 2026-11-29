// Logged-out client for www.toernooi.nl. Every page there first redirects to
// a cookie wall; we answer it the way a visitor who opens the settings and
// keeps only the always-on "basic functionality" purpose would, then reuse
// that consent cookie. Uses only fetch, so it runs in the Worker and in Node.

import type { PublicMatch, PublicProfile, SearchHit } from "../../src/data/api.ts";
import { KNLTB_ORG, parseConsentForm, parseMatches, parseProfile, parseSearch, profileCode } from "./parse.ts";

export const ORIGIN = "https://www.toernooi.nl";
const USER_AGENT = "KNLTBae/0.1 (+https://github.com/Timonsc/knltbae)";
const CONSENT_KEY = "consent-cookie";
const CONSENT_TTL = 7 * 86400; // seconds; the site's own cookie lasts a year
/** How many calendar years of tournaments a lookup covers (this year and last). */
const YEARS = 2;

/** The subset of Workers KV used here, so Node can pass an in-memory store. */
export interface Store {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
}

export class UpstreamError extends Error {}

export class Toernooi {
  private cookie: string | null = null;
  private store: Store;

  constructor(store: Store) {
    this.store = store;
  }

  async search(q: string): Promise<SearchHit[]> {
    const html = await this.get(`/find/player?q=${encodeURIComponent(q)}`);
    return html ? parseSearch(html) : [];
  }

  /** A player's public profile and recent tournament matches; null if unknown. */
  async player(memberId: string): Promise<PublicProfile | null> {
    const code = profileCode(memberId);
    const base = `/player/${KNLTB_ORG}/${code}`;
    const overview = await this.get(base);
    const profile = overview ? parseProfile(overview) : null;
    if (!overview || !profile || profile.memberId !== memberId) return null;
    const pages = [overview];
    const year = new Date().getUTCFullYear();
    for (let y = year; y > year - YEARS; y--) {
      const html = await this.get(`${base}/tournaments/GetPlayerTournamentsByYear?AOrganizationCode=${KNLTB_ORG}&AMemberID=${code}&Year=${y}&IncludeOlderTournaments=False`);
      if (html) pages.push(html);
    }
    const byId = new Map<string, PublicMatch>();
    for (const page of pages) for (const m of parseMatches(page, memberId)) byId.set(m.id, m);
    const matches = [...byId.values()].sort((a, b) => b.date.localeCompare(a.date));
    return { ...profile, matches, fetchedAt: new Date().toISOString() };
  }

  /** GETs a page with the consent cookie; null on 404. */
  private async get(path: string, retried = false): Promise<string | null> {
    const cookie = await this.consent(retried);
    const res = await fetch(ORIGIN + path, { headers: { "User-Agent": USER_AGENT, Cookie: cookie }, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      const location = res.headers.get("Location") ?? "";
      if (location.includes("/cookiewall") && !retried) return this.get(path, true);
      throw new UpstreamError(`toernooi.nl redirected ${path} to ${location}`);
    }
    if (res.status === 404) {
      await res.body?.cancel();
      return null;
    }
    if (!res.ok) throw new UpstreamError(`toernooi.nl answered ${res.status} for ${path}`);
    return res.text();
  }

  private async consent(refresh: boolean): Promise<string> {
    if (!refresh) {
      this.cookie ??= await this.store.get(CONSENT_KEY);
      if (this.cookie) return this.cookie;
    }
    const jar = new Map<string, string>();
    const keep = (res: Response) => {
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(";");
        const eq = pair.indexOf("=");
        if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
    };
    const header = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const wall = await fetch(`${ORIGIN}/cookiewall/?returnurl=%2F`, { headers: { "User-Agent": USER_AGENT }, redirect: "manual" });
    keep(wall);
    const form = parseConsentForm(await wall.text());
    if (!form) throw new UpstreamError("toernooi.nl cookie wall form not found");
    // Open the settings and save without ticking any optional purpose: only
    // the always-on basic functionality (a disabled checkbox, not submitted).
    const body = new URLSearchParams({ ...form.fields, SettingsOpen: "true" });
    const saved = await fetch(new URL(form.action, ORIGIN), {
      method: "POST",
      headers: { "User-Agent": USER_AGENT, "Content-Type": "application/x-www-form-urlencoded", Cookie: header() },
      body,
      redirect: "manual",
    });
    await saved.body?.cancel();
    keep(saved);
    if (!/(^|&)c=1(&|$)/.test(jar.get("st") ?? "")) throw new UpstreamError("toernooi.nl did not accept the consent form");
    this.cookie = header();
    await this.store.put(CONSENT_KEY, this.cookie, { expirationTtl: CONSENT_TTL });
    return this.cookie;
  }
}
