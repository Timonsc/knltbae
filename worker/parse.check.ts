// Executable check of the toernooi.nl parsers: node worker/parse.check.ts
// Fixtures are fictional, hand-anonymized copies of real page markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMatches, parseProfile, parseSearch, profileCode } from "./src/parse.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

assert.equal(profileCode("12345678"), "YmFzZTY0OjEyMzQ1Njc4");

// Search: only KNLTB players with a real member number; empty places dropped.
assert.deepEqual(parseSearch(fixture("search.html")), [
  { memberId: "12345678", name: "Alex de Vries", place: "Gelebaldorp" },
  { memberId: "87654321", name: "Sanne Jansen" },
]);

// Profile header, levels and the "Totaal" win/loss record.
assert.deepEqual(parseProfile(fixture("profile.html")), {
  memberId: "12345678",
  name: "Alex de Vries",
  club: "tv de gele bal",
  levels: { singles: 7, doubles: 6 },
  record: { career: { won: 42, lost: 31 }, thisYear: { won: 5, lost: 2 } },
});
assert.equal(parseProfile("<html><body><h1>Pagina niet gevonden</h1></body></html>"), null);

const ms = parseMatches(fixture("tournaments.html"), "12345678");
const summary = ms.map((m) => [m.date, m.discipline, m.won, m.score, m.round, m.partner ?? null, m.opponents.join(" & ")]);
assert.deepEqual(summary, [
  // Player on team 2: scores are flipped to their perspective.
  ["2026-06-19", "singles", true, "6-4 6-3", "HE 7 · Kwartfinale", null, "Daan Mulder"],
  // Bye skipped; doubles with partner found through the H2H member IDs, super tiebreak kept.
  ["2026-06-14", "doubles", false, "6-4 3-6 8-10", "GD 7 · Kwartfinale", "Sanne Jansen", "Fleur Visser & Noor Smit"],
  // Opponents retired; no date in the footer, so the tournament start date is used.
  ["2026-06-13", "doubles", true, "3-1 ret.", "GD 7 · Verliezersronde", "Sanne Jansen", "Joost Bakker & Lotte Bakker"],
  // "Niet gespeeld" and the padel tournament skipped. No H2H link: the status tag marks the player's row; partner unknown.
  ["2025-10-04", "doubles", false, "6-7 2-6", "HD 6 · Ronde 1", null, "Ruben Kok & Tim Kok"],
]);
assert.equal(ms[0].event, "Open Gelebaldorp 2026");
assert.deepEqual(ms[1].opponentIds, ["22222222", "33333333"]);
assert.equal(ms[1].partnerId, "87654321");
assert.equal(new Set(ms.map((m) => m.id)).size, ms.length, "match ids are unique");
assert.deepEqual(parseMatches(fixture("tournaments.html"), "12345678"), ms, "parsing is deterministic");
console.log("parse ok");
