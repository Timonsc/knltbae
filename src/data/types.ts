// The contract between the scraper (writes public/data/data.json) and the site.
// The public lookup (src/data/public.ts) builds the same shape from the
// lookup Worker's data.
// KNLTB ratings: a LOWER number is BETTER. Decimal ratings get stronger towards
// 0; public playing levels are whole numbers from 1 (strongest) to 9.

export type Discipline = "singles" | "doubles";

// "rating": decimal ratings with per-match changes (logged-in Mijn KNLTB).
// "level": whole playing levels only (public toernooi.nl lookup): no
// per-match changes, so no delta chips or rating chart.
export type RatingKind = "rating" | "level";

export interface RatingPoint {
  date: string; // ISO date
  singles?: number;
  doubles?: number;
}

export interface Player {
  id: string;
  name: string;
  club?: string;
  rating: { singles: number | null; doubles: number | null };
  history: RatingPoint[]; // oldest first
  record?: { career: WinLoss | null; thisYear: WinLoss | null }; // level mode
}

export interface WinLoss {
  won: number;
  lost: number;
}

export interface Match {
  id: string;
  date: string; // ISO date
  playerId: string; // whose perspective this row is from
  discipline: Discipline;
  event: string; // tournament / competition name
  round?: string;
  partner?: string;
  opponents: string[];
  score: string; // e.g. "6-4 3-6 10-7"
  won: boolean | null; // null = walkover/unknown
  ratingBefore?: number;
  ratingAfter?: number;
  firstSeen?: string; // ISO date of the scrape that first saw this match
}

export interface Dataset {
  generatedAt: string;
  source: string;
  ratingKind: RatingKind;
  me: string; // player id
  players: Player[];
  matches: Match[]; // newest first
}

export function ratingDelta(m: Match): number | null {
  if (m.ratingBefore == null || m.ratingAfter == null) return null;
  return m.ratingAfter - m.ratingBefore;
}
