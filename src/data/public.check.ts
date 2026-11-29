// Executable check of the public lookup -> Dataset mapping: node src/data/public.check.ts
import assert from "node:assert/strict";
import type { PublicProfile } from "./api.ts";
import { recordLevels, toDataset } from "./public.ts";

const profile = (memberId: string, singles: number | null, doubles: number | null, extra: Partial<PublicProfile> = {}): PublicProfile => ({
  memberId,
  name: `Player ${memberId}`,
  levels: { singles, doubles },
  record: { career: { won: 3, lost: 1 }, thisYear: null },
  matches: [],
  fetchedAt: "2026-06-01T10:00:00.000Z",
  ...extra,
});

// First visit: a baseline, no changes. Null levels are left out of the point.
let r = recordLevels({}, [profile("1", 8, null)], "2026-06-01");
assert.deepEqual(r.changes, []);
assert.deepEqual(r.log, { "1": [{ date: "2026-06-01", singles: 8 }] });

// Same levels later: nothing new is stored.
const same = recordLevels(r.log, [profile("1", 8, null)], "2026-06-05");
assert.deepEqual(same, { log: r.log, changes: [] });

// A level change is reported once and appended.
r = recordLevels(r.log, [profile("1", 7, 6)], "2026-06-10");
assert.deepEqual(r.changes, [{ memberId: "1", name: "Player 1", discipline: "singles", from: 8, to: 7 }]);
assert.deepEqual(r.log["1"], [{ date: "2026-06-01", singles: 8 }, { date: "2026-06-10", singles: 7, doubles: 6 }]);
// A second change on the same day replaces that day's point.
r = recordLevels(r.log, [profile("1", 6, 6)], "2026-06-10");
assert.equal(r.log["1"].length, 2);
assert.equal(r.log["1"][1].singles, 6);

// Dataset: level mode, me first, friends deduplicated, matches newest first with per-player ids.
const match = (id: string, date: string) => ({ id, date, discipline: "singles" as const, event: "Open", opponents: ["X"], opponentIds: [], score: "6-0", won: true });
const d = toDataset(
  profile("1", 7, 6, { matches: [match("a", "2026-05-01")] }),
  [profile("2", 5, 5, { matches: [match("a", "2026-05-20")], fetchedAt: "2026-06-02T09:00:00.000Z" }), profile("1", 7, 6)],
  r.log,
);
assert.equal(d.ratingKind, "level");
assert.equal(d.me, "1");
assert.deepEqual(d.players.map((p) => p.id), ["1", "2"]);
assert.deepEqual(d.matches.map((m) => m.id), ["2:a", "1:a"]);
assert.equal(d.players[0].history.length, 2);
assert.deepEqual(d.players[1].history, []);
assert.deepEqual(d.players[0].record, { career: { won: 3, lost: 1 }, thisYear: null });
assert.equal(d.generatedAt, "2026-06-02T09:00:00.000Z");
console.log("public ok");
