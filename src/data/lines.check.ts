// Executable check of the bae's lines: node src/data/lines.check.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { Dataset } from "./types.ts";
import { Cheers, buildLines, cheerLines } from "./lines.ts";

const sample = JSON.parse(readFileSync(new URL("../../public/data/data.json", import.meta.url), "utf8")) as Dataset;
const now = new Date(sample.generatedAt);
const level: Dataset = {
  ...sample,
  ratingKind: "level",
  players: sample.players.map((p) => ({ ...p, rating: { singles: 6, doubles: 5 }, history: [], record: { career: null, thisYear: { won: 4, lost: 2 } } })),
  matches: sample.matches.map(({ ratingBefore: _b, ratingAfter: _a, ...m }) => m),
};

for (const d of [sample, level]) {
  const pool = cheerLines(d, now);
  assert.ok(pool.length >= 8, `${d.ratingKind}: a decent pool (${pool.length})`);
  for (const l of [...pool, ...buildLines(d)]) {
    assert.doesNotMatch(l.text, /undefined|NaN|null|—/, l.text);
  }
  // Ratings are lower-is-better (towards 0): projections never go below 0 or the wrong way.
  for (const l of pool) {
    const m = /around (\d+\.\d+)/.exec(l.text);
    if (m) assert.ok(Number(m[1]) >= 0 && Number(m[1]) < sample.players[0].rating.singles!, l.text);
  }
}
assert.ok(cheerLines(sample, now).some((l) => /went from .* since/.test(l.text)), "sample data has an improving trend line");

// Round-robin: every line comes up once before any repeats, zone picks included.
const n = cheerLines(sample, now).length;
const c = new Cheers(sample, () => 0.5, now);
const seen = new Set<string>();
for (let i = 0; i < n; i++) seen.add(c.next(i % 3 === 0 ? "rating" : undefined)!.text);
assert.equal(seen.size, n);
assert.equal(c.next("rating")?.zone, "rating");
assert.equal(new Cheers({ ...sample, me: "nobody" }).next(), undefined);
console.log("lines ok");
