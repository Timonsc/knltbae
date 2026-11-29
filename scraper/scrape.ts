// Scrapes Mijn KNLTB (https://mijnknltb.toernooi.nl, a Tournament Software
// site) for your profile and your friends' profiles, then writes the
// dataset the site renders.
//
//   KNLTB_USERNAME / KNLTB_PASSWORD  your KNLTB login (required)
//   KNLTB_ME        your profile URL or id (optional; auto-detected after login)
//   KNLTB_FRIENDS   comma-separated profile URLs or ids (optional; favourites
//                   on the site are also picked up when found)
//   PREVIOUS_DATA   path to the previously published data.json (optional);
//                   used to keep rating history and derive rating deltas.
//
// Usage: node scraper/scrape.ts [out.json] [--dump]
//   --dump  saves the HTML of every visited page to scraper/debug/ so the
//           selectors below can be checked against the real markup.
//
// The extraction is deliberately heuristic (text patterns + the platform's
// usual class names) and logs what it found, so a markup change shows up as
// a loud, specific failure instead of silently empty data.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "playwright";
import type { Dataset, Discipline, Match, Player, RatingPoint } from "../src/data/types.ts";

const BASE = "https://mijnknltb.toernooi.nl";
const args = process.argv.slice(2);
const OUT = args.find((a) => !a.startsWith("--")) ?? "public/data/data.json";
const DUMP = args.includes("--dump");
const env = (k: string) => process.env[k]?.trim() || undefined;

let dumpN = 0;
async function dump(page: Page, label: string): Promise<void> {
  if (!DUMP) return;
  mkdirSync("scraper/debug", { recursive: true });
  const f = `scraper/debug/${String(++dumpN).padStart(2, "0")}-${label.replace(/[^a-z0-9]+/gi, "_")}.html`;
  writeFileSync(f, await page.content());
  console.log(`  dumped ${f} (${page.url()})`);
}

function profileUrl(idOrUrl: string): string {
  if (idOrUrl.startsWith("http")) return idOrUrl.replace(/\/$/, "");
  return `${BASE}/player-profile/${idOrUrl}`;
}
function profileId(url: string): string {
  return url.match(/player-profile\/([0-9a-f-]{36})/i)?.[1] ?? url;
}

async function acceptCookies(page: Page): Promise<void> {
  if (!page.url().includes("cookiewall")) return;
  const btn = page.locator(".js-accept-basic, button:has-text('Akkoord'), button:has-text('Accept')").first();
  await btn.click();
  await page.waitForLoadState("domcontentloaded");
}

async function goto(page: Page, url: string, label: string): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await acceptCookies(page);
  await dump(page, label);
}

async function login(page: Page, user: string, pass: string): Promise<void> {
  console.log("logging in…");
  await goto(page, BASE, "home");
  // The site links to KNLTB's identity provider for login.
  const link = page.locator("a[href*='login' i], a:has-text('Inloggen'), a:has-text('Log in')").first();
  if (await link.count()) await link.click();
  else await page.goto(`${BASE}/user`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("domcontentloaded");
  await acceptCookies(page);
  await dump(page, "login-form");
  const userField = page.locator("input[type=email], input[name*='user' i], input[name*='email' i], input#Username").first();
  const passField = page.locator("input[type=password]").first();
  await userField.fill(user);
  await passField.fill(pass);
  await Promise.all([
    page.waitForURL((u) => u.hostname === new URL(BASE).hostname, { timeout: 45_000 }),
    passField.press("Enter"),
  ]);
  await acceptCookies(page);
  await dump(page, "after-login");
  console.log(`  logged in, now at ${page.url()}`);
}

// Finds your own profile and favourites from the logged-in user area.
async function discover(page: Page): Promise<{ me: string | null; friends: string[] }> {
  const found = new Set<string>();
  let me: string | null = null;
  for (const path of ["/user", "/user/profile", "/user/favorites", "/favorites"]) {
    try {
      await goto(page, BASE + path, `discover${path}`);
    } catch {
      continue;
    }
    const links = await page.$$eval("a[href*='/player-profile/']", (as) => as.map((a) => (a as HTMLAnchorElement).href));
    const ids = [...new Set(links.map((h) => h.match(/player-profile\/([0-9a-f-]{36})/i)?.[1]).filter(Boolean))] as string[];
    if (path.startsWith("/user") && !path.includes("fav") && ids.length && !me) me = ids[0];
    else ids.forEach((id) => found.add(id));
  }
  if (me) found.delete(me);
  return { me, friends: [...found] };
}

interface Scraped {
  player: Player;
  matches: Match[];
}

const RATING_RE = /(\d\.\d{2,4})/;

async function scrapePlayer(page: Page, idOrUrl: string): Promise<Scraped> {
  const url = profileUrl(idOrUrl);
  const id = profileId(url);
  await goto(page, url, `profile-${id.slice(0, 8)}`);
  const info = await page.evaluate(() => {
    const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    const name =
      text(document.querySelector(".media__title, .profile__name, h2.media__title, h1")) || document.title.split("|")[0].trim();
    const club = text(document.querySelector(".media__subheading, .profile__club, .media__subtitle"));
    return { name, club, body: document.body.innerText };
  });
  // Ratings are shown as "Enkel … 6.4213" / "Dubbel … 6.1534" (dynamic rating).
  const near = (label: RegExp) => {
    const m = info.body.match(new RegExp(label.source + "[\\s\\S]{0,60}?" + RATING_RE.source, "i"));
    return m ? Number(m[1]) : null;
  };
  const singles = near(/enkel|single/);
  const doubles = near(/dubbel|double/);
  console.log(`  ${info.name}: singles ${singles ?? "?"} doubles ${doubles ?? "?"}`);

  // Matches live on a separate tab.
  const matchesHref = await page
    .locator("a[href*='/matches' i], a[href*='wedstrijden' i], a:has-text('Wedstrijden')")
    .first()
    .getAttribute("href")
    .catch(() => null);
  if (matchesHref) await goto(page, new URL(matchesHref, BASE).href, `matches-${id.slice(0, 8)}`);
  const raw = await page.evaluate(() => {
    const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, " ").trim() ?? "";
    return [...document.querySelectorAll(".match")].map((m) => {
      // Walk up to find the nearest date / event heading for this match.
      let header = "";
      let el: Element | null = m;
      while (el && !header) {
        let sib = el.previousElementSibling;
        while (sib && !header) {
          if (/h\d|header|title/i.test(sib.tagName + " " + sib.className)) header = text(sib);
          sib = sib.previousElementSibling;
        }
        el = el.parentElement;
      }
      const rows = [...m.querySelectorAll(".match__row")].map((r) => ({
        won: r.classList.contains("has-won"),
        names: [...new Set([...r.querySelectorAll(".match__row-title-value-content, .nav-link__value, a")].map((a) => text(a)).filter(Boolean))],
      }));
      const sets = [...m.querySelectorAll(".match__result .points")].map((p) =>
        [...p.querySelectorAll(".points__cell")].map((c) => text(c)),
      );
      return {
        header,
        title: text(m.querySelector(".match__header-title, .match__header")),
        footer: text(m.querySelector(".match__footer")),
        rows,
        sets,
        all: text(m),
      };
    });
  });
  const name = info.name;
  const matches: Match[] = [];
  for (const r of raw) {
    const date = parseDate(`${r.footer} ${r.header} ${r.all}`);
    if (!date || r.rows.length < 2) continue;
    const mine = r.rows.findIndex((row) => row.names.some((n) => sameName(n, name)));
    if (mine < 0) continue;
    const other = r.rows[1 - mine] ?? r.rows[0];
    const partner = r.rows[mine].names.find((n) => !sameName(n, name));
    const discipline: Discipline = r.rows[mine].names.length > 1 ? "doubles" : "singles";
    const score = r.sets
      .map((s) => (mine === 0 ? s : [...s].reverse()).join("-"))
      .filter((s) => /\d-\d/.test(s))
      .join(" ");
    const anyWon = r.rows.some((row) => row.won);
    matches.push({
      id: `${id.slice(0, 8)}-${date}-${other.names.join("+")}`.replace(/\s+/g, ""),
      date,
      playerId: id,
      discipline,
      event: r.title || r.header || "Match",
      partner,
      opponents: other.names,
      score,
      won: anyWon ? r.rows[mine].won : null,
    });
  }
  console.log(`  ${matches.length} matches (${raw.length} match blocks on page)`);
  const today = new Date().toISOString().slice(0, 10);
  return {
    player: {
      id,
      name,
      club: info.club || undefined,
      rating: { singles, doubles },
      history: [{ date: today, singles: singles ?? undefined, doubles: doubles ?? undefined }],
    },
    matches,
  };
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mrt: 3, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dec: 12,
};
function parseDate(s: string): string | null {
  let m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return iso(+m[3], +m[2], +m[1]);
  m = s.match(/(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})/i);
  if (m && MONTHS[m[2].toLowerCase()]) return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
  m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  return null;
}
function iso(y: number, mo: number, d: number): string {
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  return norm(a) === norm(b) || norm(a).includes(norm(b)) || norm(b).includes(norm(a));
}

// Merges with the previous dataset: keeps rating history (and players or
// matches that were not scraped this run), and attributes each rating change
// to the matches in that discipline that have no rating info yet and are
// first seen on or after the last recorded change, since the site doesn't show
// per-match rating changes and results are often entered before the rating
// is recalculated.
function merge(prev: Dataset | null, next: Scraped[], me: string, failed: string[]): Dataset {
  const players: Player[] = [];
  const matches: Match[] = [];
  for (const { player: scrapedPlayer, matches: scraped } of next) {
    const old = prev?.players.find((p) => p.id === player.id);
    const oldHistory = old?.history ?? [];
    const history: RatingPoint[] = [...oldHistory];
    const rating = {
      singles: scrapedPlayer.rating.singles ?? old?.rating.singles ?? null,
      doubles: scrapedPlayer.rating.doubles ?? old?.rating.doubles ?? null,
    };
    const player: Player = { ...scrapedPlayer, rating };
    const today: RatingPoint = { date: scrapedPlayer.history[0].date, singles: rating.singles ?? undefined, doubles: rating.doubles ?? undefined };
    const lastH = history[history.length - 1];
    if (!lastH || lastH.singles !== today.singles || lastH.doubles !== today.doubles) {
      if (lastH?.date === today.date) history.pop();
      history.push(today);
    }
    const known = new Map((prev?.matches ?? []).filter((m) => m.playerId === player.id).map((m) => [m.id, m]));
    const seen = new Set(scraped.map((m) => m.id));
    const ms = [...scraped, ...[...known.values()].filter((m) => !seen.has(m.id))].map((m) => {
      const k = known.get(m.id);
      const firstSeen = k ? (k.firstSeen ?? k.date) : today.date;
      return k?.ratingAfter != null && m.ratingAfter == null
        ? { ...m, firstSeen, ratingBefore: k.ratingBefore, ratingAfter: k.ratingAfter }
        : { ...m, firstSeen };
    });
    for (const disc of ["singles", "doubles"] as const) {
      const before = old?.rating[disc];
      const after = player.rating[disc];
      if (before == null || after == null || before === after) continue;
      let since = oldHistory[0]?.date ?? "";
      for (let i = 1; i < oldHistory.length; i++) if (oldHistory[i][disc] !== oldHistory[i - 1][disc]) since = oldHistory[i].date;
      const pending = ms
        .filter((m) => m.discipline === disc && m.ratingAfter == null && (m.firstSeen ?? m.date) >= since)
        .sort((a, b) => a.date.localeCompare(b.date));
      if (!pending.length) continue;
      const step = (after - before) / pending.length;
      pending.forEach((m, i) => {
        m.ratingBefore = round(before + step * i);
        m.ratingAfter = round(before + step * (i + 1));
      });
    }
    matches.push(...ms);
    players.push({ ...player, history });
  }
  for (const p of prev?.players ?? []) {
    if (!failed.includes(p.id)) continue;
    players.push(p);
    matches.push(...prev!.matches.filter((m) => m.playerId === p.id));
  }
  matches.sort((a, b) => b.date.localeCompare(a.date));
  return { generatedAt: new Date().toISOString(), source: "mijnknltb.toernooi.nl", me, players, matches };
}
function round(x: number): number {
  return Math.round(x * 10000) / 10000;
}

async function main(): Promise<void> {
  const user = env("KNLTB_USERNAME");
  const pass = env("KNLTB_PASSWORD");
  if (!user || !pass) throw new Error("Set KNLTB_USERNAME and KNLTB_PASSWORD.");
  const prevPath = env("PREVIOUS_DATA");
  let prev: Dataset | null = null;
  if (prevPath && existsSync(prevPath)) {
    try {
      const p = JSON.parse(readFileSync(prevPath, "utf8")) as Dataset;
      if (p.source !== "sample") prev = p;
    } catch {
      console.warn("previous data unreadable; starting fresh");
    }
  }

  const browser = await chromium.launch();
  const page = await browser.newPage({ locale: "nl-NL" });
  try {
    await login(page, user, pass);
    const found = await discover(page);
    const me = env("KNLTB_ME") ? profileId(profileUrl(env("KNLTB_ME")!)) : found.me;
    if (!me) throw new Error("Could not find your profile. Set KNLTB_ME to your player-profile URL.");
    const friends = new Set([...(env("KNLTB_FRIENDS")?.split(",").map((s) => profileId(profileUrl(s.trim()))) ?? []), ...found.friends]);
    friends.delete(me);
    console.log(`me: ${me}; friends: ${friends.size}`);
    const results: Scraped[] = [];
    const failed: string[] = [];
    for (const id of [me, ...friends]) {
      try {
        results.push(await scrapePlayer(page, id));
      } catch (e) {
        console.error(`  failed for ${id}:`, e);
        if (id === me) throw e;
        failed.push(id);
      }
    }
    const meData = results[0];
    if (meData.player.rating.singles == null && meData.player.rating.doubles == null && meData.matches.length === 0)
      throw new Error("Found neither ratings nor matches on your profile. Run with --dump and check the selectors.");
    const data = merge(prev, results, me, failed);
    writeFileSync(OUT, JSON.stringify(data, null, 2) + "\n");
    console.log(`wrote ${OUT}: ${data.players.length} players, ${data.matches.length} matches`);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
