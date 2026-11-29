import type { Dataset, Match, Player, RatingPoint } from "../src/data/types.ts";

export interface Scraped {
  player: Player;
  matches: Match[];
}

// Merges with the previous dataset: keeps rating history (and players or
// matches that were not scraped this run), and attributes each rating change
// to the matches in that discipline that have no rating info yet and are
// first seen on or after the last recorded change, since the site doesn't show
// per-match rating changes and results are often entered before the rating
// is recalculated.
export function merge(prev: Dataset | null, next: Scraped[], me: string, failed: string[]): Dataset {
  const players: Player[] = [];
  const matches: Match[] = [];
  for (const { player: scrapedPlayer, matches: scraped } of next) {
    const old = prev?.players.find((p) => p.id === scrapedPlayer.id);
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
      const firstSeen = k ? (k.firstSeen ?? k.date) : old ? today.date : m.date;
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
  return { generatedAt: new Date().toISOString(), source: "mijnknltb.toernooi.nl", ratingKind: "rating", me, players, matches };
}
function round(x: number): number {
  return Math.round(x * 10000) / 10000;
}

