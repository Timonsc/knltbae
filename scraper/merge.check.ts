// Executable check of merge(): node scraper/merge.check.ts
import assert from "node:assert/strict";
import type { Dataset, Match, Player } from "../src/data/types.ts";
import { merge, type Scraped } from "./merge.ts";

const mk = (id: string, date: string, extra: Partial<Match> = {}): Match => ({
  id, date, playerId: "p1", discipline: "singles", event: "e", opponents: ["x"], score: "6-0", won: true, ...extra,
});
const player = (id: string, singles: number | null, date: string): Player => ({
  id, name: id, rating: { singles, doubles: null }, history: [{ date, singles: singles ?? undefined }],
});
const prev: Dataset = {
  generatedAt: "", source: "mijnknltb.toernooi.nl", ratingKind: "rating", me: "p1",
  players: [
    { ...player("p1", 6, "2026-01-01"), history: [{ date: "2026-01-01", singles: 6 }] },
    { ...player("p2", 7, "2026-01-01") },
  ],
  matches: [mk("old", "2025-06-01", { firstSeen: "2025-06-01" }), { ...mk("f", "2026-01-01"), playerId: "p2" }],
};

// Existing player: change goes to the match first seen after the baseline; old match untouched.
let out = merge(prev, [{ player: player("p1", 5.9, "2026-02-01"), matches: [mk("old", "2025-06-01"), mk("new", "2026-01-20")] } satisfies Scraped], "p1", ["p2"]);
const byId = (d: Dataset, id: string) => d.matches.find((m) => m.id === id)!;
assert.equal(byId(out, "new").ratingAfter, 5.9);
assert.equal(byId(out, "new").ratingBefore, 6);
assert.equal(byId(out, "old").ratingAfter, undefined);
assert.ok(out.players.some((p) => p.id === "p2") && byId(out, "f"));

// Late rating (null parse) keeps the chain; removed friend is dropped.
out = merge(prev, [{ player: player("p1", null, "2026-02-01"), matches: [mk("old", "2025-06-01")] }], "p1", []);
assert.equal(out.players.length, 1);
assert.equal(out.players[0].rating.singles, 6);

// New player: whole history is baseline, not pending.
const first = merge(null, [{ player: player("p1", 6, "2026-01-01"), matches: [mk("a", "2024-01-01")] }], "p1", []);
assert.equal(byId(first, "a").firstSeen, "2024-01-01");
out = merge(first, [{ player: player("p1", 5.95, "2026-02-01"), matches: [mk("a", "2024-01-01")] }], "p1", []);
assert.equal(byId(out, "a").ratingAfter, undefined);
console.log("merge ok");
