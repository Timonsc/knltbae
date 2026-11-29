// The contract between the lookup Worker (worker/) and the site: public,
// logged-out data from www.toernooi.nl. Unlike the owner's data.json there
// are no decimal ratings here, only the integer KNLTB playing levels (1-9,
// lower is better).

import type { Discipline, WinLoss } from "./types.ts";

export type { WinLoss };

export interface SearchHit {
  memberId: string; // KNLTB member number ("bondsnummer")
  name: string;
  place?: string; // club or city, as toernooi.nl shows it
}

export interface PublicMatch {
  id: string;
  date: string; // ISO date
  discipline: Discipline; // mixed doubles counts as doubles, like KNLTB ratings
  event: string; // tournament name
  round?: string; // draw and round, e.g. "HE-B · Kwartfinale"
  partner?: string;
  partnerId?: string;
  opponents: string[];
  opponentIds: string[]; // member numbers, when known
  score: string; // from this player's perspective, e.g. "6-4 3-6 10-7"
  won: boolean | null; // null = unknown
}

export interface PublicProfile {
  memberId: string;
  name: string;
  club?: string;
  levels: { singles: number | null; doubles: number | null };
  record: { career: WinLoss | null; thisYear: WinLoss | null };
  matches: PublicMatch[]; // newest first
  fetchedAt: string; // ISO timestamp of the upstream fetch
}

export interface ApiError {
  error: string;
}
