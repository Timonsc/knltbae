// Pure parsers for public www.toernooi.nl pages (Tournament Software).
// Shared by the Worker and the Node checks, so no Worker or DOM globals here.

import { type HTMLElement, parse } from "node-html-parser";
import type { PublicMatch, SearchHit, WinLoss } from "../../src/data/api.ts";

/** The toernooi.nl organisation code of Tennis Nederland (the KNLTB). */
export const KNLTB_ORG = "BE22ED2B-EFB6-4868-A94C-F36C92A457F1";

/** Profile codes in /player/<org>/<code> URLs are base64("base64:" + member number). */
export function profileCode(memberId: string): string {
  return btoa(`base64:${memberId}`);
}

const clean = (s: string | undefined) =>
  (s ?? "")
    .replace(/&nbsp;| /g, " ")
    .replace(/\s+/g, " ")
    .trim();
const text = (el: HTMLElement | null | undefined) => clean(el?.text);

/** The cookie wall's consent form: where it posts and its hidden fields. */
export function parseConsentForm(html: string): { action: string; fields: Record<string, string> } | null {
  const form = parse(html).querySelector('form[action*="/cookiewall/Save"]');
  if (!form) return null;
  const fields: Record<string, string> = {};
  for (const input of form.querySelectorAll('input[type="hidden"]')) {
    const name = input.getAttribute("name");
    if (name) fields[name] = input.getAttribute("value") ?? "";
  }
  return { action: form.getAttribute("action")!, fields };
}

export function parseSearch(html: string): SearchHit[] {
  const root = parse(html);
  const hits: SearchHit[] = [];
  const seen = new Set<string>();
  for (const media of root.querySelectorAll(".media")) {
    const link = media.querySelector(`.media__title a[href^="/player/${KNLTB_ORG}/"]`);
    if (!link) continue;
    const memberId = text(media.querySelector(".media__title-aside")).replace(/[()]/g, "");
    if (!/^\d{4,12}$/.test(memberId) || seen.has(memberId)) continue;
    seen.add(memberId);
    const place = text(media.querySelector(".media__subheading"));
    hits.push({ memberId, name: text(link), ...(place ? { place } : {}) });
  }
  return hits;
}

export interface ProfilePage {
  memberId: string;
  name: string;
  club?: string;
  levels: { singles: number | null; doubles: number | null };
  record: { career: WinLoss | null; thisYear: WinLoss | null };
}

/** Parses a player's overview page; null when the page is not a player profile. */
export function parseProfile(html: string): ProfilePage | null {
  const root = parse(html);
  const h2 = root.querySelector("h2.media__title--large");
  if (!h2) return null;
  const memberId = text(h2.querySelector(".media__title-aside")).replace(/[()]/g, "");
  const name = h2.getAttribute("title") ? clean(h2.getAttribute("title")) : text(h2.querySelector(".nav-link__value"));
  if (!name || !/^\d+$/.test(memberId)) return null;
  const head = h2.parentNode ?? root;
  const club = text(head.querySelector(".media__subheading"));
  const level = (title: string) => {
    const v = Number(text(head.querySelector(`.tag-duo[title="${title}"] .tag-duo__title`)));
    return Number.isInteger(v) && v >= 1 && v <= 9 ? v : null;
  };
  // The "Totaal" stats tab: "Carrière" and "Dit jaar" rows read "won / lost (played)".
  const record: ProfilePage["record"] = { career: null, thisYear: null };
  for (const item of root.querySelectorAll("#tabStatsTotal .list__item")) {
    const label = text(item.querySelector(".list__label")).toLowerCase();
    const m = text(item.querySelector(".list__value-start")).match(/^(\d+)\s*\/\s*(\d+)/);
    if (!m) continue;
    const wl = { won: Number(m[1]), lost: Number(m[2]) };
    if (label.startsWith("carri")) record.career = wl;
    else if (label === "dit jaar") record.thisYear = wl;
  }
  return { memberId, name, ...(club ? { club } : {}), levels: { singles: level("Enkel"), doubles: level("Dubbel") }, record };
}

/** "do 18-6-2026" or "18-6-2026" -> "2026-06-18". */
function dutchDate(s: string): string | null {
  const m = s.match(/(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/**
 * KNLTB also runs padel and beach tennis, listed in the same profile without
 * a sport marker. The levels only cover tennis, so tournaments named after
 * another sport are left out (a name heuristic, the best the markup allows).
 */
const OTHER_SPORT = /padel|beach/i;

/**
 * Parses every match on a page that lists a player's tournaments (the
 * overview, the tournaments tab, or a GetPlayerTournamentsByYear partial),
 * from the perspective of `memberId`. Byes, unplayed matches and padel or
 * beach tennis tournaments are skipped.
 */
export function parseMatches(html: string, memberId: string): PublicMatch[] {
  const root = parse(html);
  const out: PublicMatch[] = [];
  // Each tournament is a .media header followed by draw dividers and match
  // groups, all siblings, so walk the elements in document order.
  let event = "";
  let eventId = "";
  let eventDate = "";
  let draw = "";
  for (const el of root.querySelectorAll(".media__title--medium, .module-divider, .match")) {
    if (el.classList.contains("media__title--medium")) {
      const a = el.querySelector("a");
      event = clean(a?.getAttribute("title")) || text(el);
      eventId = a?.getAttribute("href")?.match(/id=([0-9A-Fa-f-]+)/)?.[1] ?? event;
      const time = (el.parentNode ?? el).querySelector("time");
      eventDate = time?.getAttribute("datetime")?.slice(0, 10) ?? "";
      draw = "";
    } else if (el.classList.contains("module-divider")) {
      // h4 "Onderdeel: GD 7" then h5 with the draw name; keep the most specific.
      draw = text(el).replace(/^Onderdeel:\s*/i, "");
    } else if (!OTHER_SPORT.test(event)) {
      const m = parseMatch(el, memberId, { event, eventId, eventDate, draw });
      if (m) out.push(m);
    }
  }
  return out;
}

interface Ctx {
  event: string;
  eventId: string;
  eventDate: string;
  draw: string;
}

function parseMatch(el: HTMLElement, memberId: string, ctx: Ctx): PublicMatch | null {
  const rows = el.querySelectorAll(".match__row");
  if (rows.length !== 2) return null;
  const names = rows.map((r) => r.querySelectorAll(".match__row-title-value-content a").map((a) => text(a)).filter(Boolean));
  if (names.some((n) => n.length === 0)) return null; // bye
  // The H2H link carries the member numbers of both teams: T1 is the first row.
  const h2h = el.querySelector(".match__btn-h2h")?.getAttribute("href")?.replace(/&amp;/g, "&") ?? "";
  const ids = [1, 2].map((t) => [1, 2].map((p) => h2h.match(new RegExp(`T${t}P${p}MemberID=(\\d+)`))?.[1] ?? ""));
  // The W/V status tag sits on the profiled player's row.
  let mine = ids.findIndex((team) => team.includes(memberId));
  if (mine < 0) mine = rows.findIndex((r) => r.querySelector(".match__status"));
  if (mine < 0) return null;
  const theirs = 1 - mine;
  const message = text(rows[mine].querySelector(".match__message")) || text(rows[theirs].querySelector(".match__message"));
  if (/niet gespeeld/i.test(message)) return null;
  const status = text(rows[mine].querySelector(".match__status")).toUpperCase();
  const won = status === "W" ? true : status === "V" ? false : rows[mine].classList.contains("has-won") ? true : rows[theirs].classList.contains("has-won") ? false : null;

  const sets = el.querySelectorAll(".match__result .points").map((ul) => ul.querySelectorAll(".points__cell").map((li) => text(li)));
  let score = sets
    .filter((s) => s.length === 2 && s.every((v) => /^\d+$/.test(v)))
    .map((s) => `${s[mine]}-${s[theirs]}`)
    .join(" ");
  if (/opgave/i.test(message)) score = `${score} ret.`.trim();
  else if (/w\.?o\.?|walk/i.test(message) || (!score && message)) score = `${score} w.o.`.trim();

  const footer = el.querySelector(".match__footer-list-item");
  const date = dutchDate(text(footer)) ?? ctx.eventDate;
  if (!date) return null;
  const round = text(el.querySelector(".match__header-title-item"));
  const myIds = ids[mine];
  const myPos = myIds.indexOf(memberId);
  const doubles = names[mine].length > 1 || names[theirs].length > 1;
  const partnerIdx = doubles && myPos >= 0 ? 1 - myPos : -1;
  const opponentIds = ids[theirs].filter(Boolean);
  const idPart = [...ids[0], ...ids[1]].filter(Boolean).join(".") || names.flat().join(".");
  return {
    id: `${ctx.eventId}:${ctx.draw}:${round}:${idPart}`,
    date,
    discipline: doubles ? "doubles" : "singles",
    event: ctx.event,
    ...(ctx.draw || round ? { round: [ctx.draw, round].filter(Boolean).join(" · ") } : {}),
    ...(partnerIdx >= 0 && names[mine][partnerIdx] ? { partner: names[mine][partnerIdx] } : {}),
    ...(partnerIdx >= 0 && myIds[partnerIdx] ? { partnerId: myIds[partnerIdx] } : {}),
    opponents: names[theirs],
    opponentIds,
    score,
    won,
  };
}
