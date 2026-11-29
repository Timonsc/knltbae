// Generates a realistic, entirely fictional dataset so the site works
// before the scraper has run. Usage: npm run sample-data
import { writeFileSync } from "node:fs";
import type { Dataset, Discipline, Match, Player } from "../src/data/types.ts";

let seed = 42;
const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];

const people = [
  { id: "me", name: "Alex de Vries", club: "TV De Gele Bal", s: 6.42, d: 6.15 },
  { id: "f1", name: "Sanne Jansen", club: "TV De Gele Bal", s: 5.88, d: 5.61 },
  { id: "f2", name: "Joost Bakker", club: "LTC Smashing", s: 6.95, d: 6.7 },
  { id: "f3", name: "Fleur Visser", club: "TV De Gele Bal", s: 4.71, d: 4.9 },
  { id: "f4", name: "Daan Mulder", club: "TC Netjes", s: 7.6, d: 7.25 },
  { id: "f5", name: "Noor Smit", club: "LTC Smashing", s: 6.1, d: 5.82 },
];
const strangers = [
  "R. Peters", "M. de Boer", "L. Hendriks", "T. van Dijk", "S. Bos", "K. Vos", "E. Meijer",
  "J. de Graaf", "B. Kok", "A. Jacobs", "W. van Leeuwen", "I. Dekker", "P. Brouwer", "Y. de Wit",
];
const events = [
  "Najaarscompetitie 2026", "Gele Bal Open 2026", "Herfst Smash Toernooi", "Clubkampioenschappen 2026",
  "Wintercompetitie 2026/27", "Haarlem Indoor Open",
];

const today = new Date("2026-11-28");
const iso = (d: Date) => d.toISOString().slice(0, 10);

const players: Player[] = [];
const matches: Match[] = [];
let mid = 1;

for (const p of people) {
  let s = p.s + 0.25;
  let d = p.d + 0.2;
  const history: Player["history"] = [];
  const start = new Date(today);
  start.setDate(start.getDate() - 180);
  history.push({ date: iso(start), singles: round(s), doubles: round(d) });
  const n = 10 + Math.floor(rnd() * 8);
  const days = Array.from({ length: n }, () => Math.floor(rnd() * 178)).sort((a, b) => a - b);
  for (const off of days) {
    const date = new Date(start);
    date.setDate(date.getDate() + off + 1);
    const discipline: Discipline = rnd() < 0.55 ? "singles" : "doubles";
    const won = rnd() < 0.55;
    const before = discipline === "singles" ? s : d;
    // Winning lowers (improves) the rating; magnitudes like the real thing.
    const delta = (won ? -1 : 1) * (0.01 + rnd() * 0.07) + (rnd() - 0.5) * 0.01;
    const after = before + delta;
    if (discipline === "singles") s = after;
    else d = after;
    history.push({ date: iso(date), singles: round(s), doubles: round(d) });
    const first = pick(strangers);
    const opp = discipline === "singles" ? [first] : [first, pick(strangers.filter((x) => x !== first))];
    matches.push({
      id: `m${mid++}`,
      date: iso(date),
      playerId: p.id,
      discipline,
      event: pick(events),
      round: pick(["Poule A", "Kwartfinale", "Halve finale", "Finale", "Ronde 1", "Ronde 2", undefined]),
      partner: discipline === "doubles" ? pick(people.filter((q) => q.id !== p.id)).name : undefined,
      opponents: opp,
      score: score(won),
      won,
      ratingBefore: round(before),
      ratingAfter: round(after),
    });
  }
  players.push({
    id: p.id,
    name: p.name,
    club: p.club,
    rating: { singles: round(s), doubles: round(d) },
    history,
  });
}

function score(won: boolean): string {
  const set = (w: boolean) => {
    const loser = Math.floor(rnd() * 5);
    return w ? `6-${loser}` : `${loser}-6`;
  };
  if (rnd() < 0.7) return `${set(won)} ${set(won)}`;
  const tb = `${10}-${Math.floor(rnd() * 8) + 2}`;
  return `${set(won)} ${set(!won)} ${won ? tb : tb.split("-").reverse().join("-")}`;
}

function round(x: number): number {
  return Math.round(x * 10000) / 10000;
}

matches.sort((a, b) => b.date.localeCompare(a.date));
const data: Dataset = {
  generatedAt: new Date().toISOString(),
  source: "sample",
  ratingKind: "rating",
  me: "me",
  players,
  matches,
};
const out = process.argv[2] ?? "public/data/data.json";
writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
console.log(`wrote ${out}: ${players.length} players, ${matches.length} matches`);
