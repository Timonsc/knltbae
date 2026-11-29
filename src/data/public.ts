// Turns public lookup profiles (src/data/api.ts) into the site's Dataset, in
// "level" mode, and tracks levels across visits so the bae can announce
// changes. Pure functions: storage lives in src/data/lookup.ts.

import type { PublicProfile } from "./api.ts";
import type { Dataset, Discipline, Match, Player, RatingPoint } from "./types.ts";

/** Level snapshots per member number from earlier visits, oldest first. */
export type LevelLog = Record<string, RatingPoint[]>;

export interface LevelChange {
  memberId: string;
  name: string;
  discipline: Discipline;
  from: number;
  to: number;
}

const MAX_POINTS = 40;

/** Adds today's levels to the log and reports what changed since the last visit. */
export function recordLevels(log: LevelLog, profiles: PublicProfile[], today: string): { log: LevelLog; changes: LevelChange[] } {
  const next: LevelLog = { ...log };
  const changes: LevelChange[] = [];
  for (const p of profiles) {
    const point: RatingPoint = { date: today };
    if (p.levels.singles != null) point.singles = p.levels.singles;
    if (p.levels.doubles != null) point.doubles = p.levels.doubles;
    const points = [...(log[p.memberId] ?? [])];
    const last = points[points.length - 1];
    if (last && last.singles === point.singles && last.doubles === point.doubles) continue;
    for (const d of ["singles", "doubles"] as const) {
      const from = last?.[d];
      const to = point[d];
      if (from != null && to != null && from !== to) changes.push({ memberId: p.memberId, name: p.name, discipline: d, from, to });
    }
    if (last?.date === today) points.pop();
    points.push(point);
    next[p.memberId] = points.slice(-MAX_POINTS);
  }
  return { log: next, changes };
}

export function toDataset(me: PublicProfile, friends: PublicProfile[], log: LevelLog): Dataset {
  const profiles = [me, ...friends.filter((f) => f.memberId !== me.memberId)];
  const players: Player[] = profiles.map((p) => ({
    id: p.memberId,
    name: p.name,
    ...(p.club ? { club: p.club } : {}),
    rating: { ...p.levels },
    history: log[p.memberId] ?? [],
    record: p.record,
  }));
  const matches: Match[] = profiles.flatMap((p) =>
    p.matches.map((m) => ({
      id: `${p.memberId}:${m.id}`,
      date: m.date,
      playerId: p.memberId,
      discipline: m.discipline,
      event: m.event,
      ...(m.round ? { round: m.round } : {}),
      ...(m.partner ? { partner: m.partner } : {}),
      opponents: m.opponents,
      score: m.score,
      won: m.won,
    })),
  );
  matches.sort((a, b) => b.date.localeCompare(a.date));
  const generatedAt = profiles.map((p) => p.fetchedAt).sort().pop() ?? new Date().toISOString();
  return { generatedAt, source: "toernooi.nl", ratingKind: "level", me: me.memberId, players, matches };
}
