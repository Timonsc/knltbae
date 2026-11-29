import { type Dataset, type Match, type Player, ratingDelta } from "./types.ts";
import type { ZoneId } from "../world/club.ts";

export type Mood = "happy" | "wow" | "sad" | "wink";

export interface Line {
  text: string;
  mood: Mood;
  zone?: ZoneId;
}

export const fmtRating = (r: number | null | undefined, digits = 2) => (r == null ? "-" : r.toFixed(digits));
export const fmtDelta = (d: number, digits = 2) => (d > 0 ? "+" : d < 0 ? "−" : "±") + Math.abs(d).toFixed(digits);
export const firstName = (name: string) => name.split(" ")[0];

export function daysAgo(date: string, now = new Date()): number {
  return Math.floor((now.getTime() - new Date(date).getTime()) / 86400000);
}

export function when(date: string): string {
  const d = daysAgo(date);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 7) return `${d} days ago`;
  if (d < 14) return "last week";
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// Builds the bae's playlist: newest events first, then some banter.
export function buildLines(data: Dataset): Line[] {
  const me = data.players.find((p) => p.id === data.me);
  const byId = new Map(data.players.map((p) => [p.id, p]));
  const lines: Line[] = [];
  if (!me) return [{ text: "Hmm, I can't find your profile in the data. Did the scraper run?", mood: "sad" }];
  const my = data.matches.filter((m) => m.playerId === me.id);
  const theirs = data.matches.filter((m) => m.playerId !== me.id);

  lines.push({
    text: `Hey ${firstName(me.name)}! Welcome back to the club. I've been glued to the scoreboard for you.`,
    mood: "wink",
  });

  const last = my[0];
  if (last) lines.push(myMatchLine(last));

  // Streak.
  let streak = 0;
  for (const m of my) {
    if (m.won) streak++;
    else break;
  }
  if (streak >= 3) lines.push({ text: `${streak} wins in a row?! Somebody's on fire. Careful, the clay might melt.`, mood: "wow", zone: "matches" });

  // Recent friend news (max 4).
  for (const m of theirs.slice(0, 4)) {
    const p = byId.get(m.playerId);
    if (p) lines.push(friendLine(p, m));
  }

  // Biggest mover in the last 30 days.
  const mover = biggestMover(data);
  if (mover && byId.get(mover.id)) {
    const p = byId.get(mover.id)!;
    const who = p.id === me.id ? "YOU are" : `${firstName(p.name)} is`;
    lines.push({
      text:
        mover.delta < 0
          ? `Biggest glow-up this month: ${who} ${Math.abs(mover.delta).toFixed(2)} better in ${mover.disc}. Hot.`
          : `Rough month for ${p.id === me.id ? "you" : firstName(p.name)}: ${mover.disc} rating ${fmtDelta(mover.delta)}. Hugs needed.`,
      mood: mover.delta < 0 ? "wow" : "sad",
      zone: p.id === me.id ? "rating" : "friends",
    });
  }

  // Rivalry: closest friend in singles.
  const rival = closestRival(me, data.players);
  if (rival) {
    const diff = (me.rating.singles ?? 0) - (rival.rating.singles ?? 0);
    lines.push({
      text:
        diff > 0
          ? `${firstName(rival.name)} is just ${diff.toFixed(2)} ahead of you in singles. Close enough to smell their deodorant.`
          : `You're ${Math.abs(diff).toFixed(2)} ahead of ${firstName(rival.name)} in singles. Don't let them catch up, babe.`,
      mood: "wink",
      zone: "friends",
    });
  }

  lines.push({
    text: "Remember: in KNLTB ratings LOWER is BETTER. 1 is a legend, 9 is... enthusiastic.",
    mood: "happy",
    zone: "rating",
  });
  lines.push({ text: "Tap a spot in the club to dig in. Pinch or scroll to zoom, drag to look around!", mood: "happy" });
  return lines;
}

function discLabel(m: Match): string {
  return m.discipline === "singles" ? "singles" : "doubles";
}

function myMatchLine(m: Match): Line {
  const d = ratingDelta(m);
  const opp = m.opponents.join(" & ");
  const r = d == null ? "" : ` Your ${discLabel(m)} rating ${d < 0 ? "improved" : "slipped"} ${Math.abs(d).toFixed(2)} to ${fmtRating(m.ratingAfter)}.`;
  if (m.won) {
    return {
      text: `You beat ${opp} ${m.score} ${when(m.date)}!${r}${d != null && d < 0 ? " Lower is better... and so is your backhand." : ""}`,
      mood: "wow",
      zone: "matches",
    };
  }
  return {
    text: `Tough one against ${opp} (${m.score}) ${when(m.date)}.${r} Shake it off, I still think you're a 1.`,
    mood: "sad",
    zone: "matches",
  };
}

function friendLine(p: Player, m: Match): Line {
  const d = ratingDelta(m);
  const name = firstName(p.name);
  const opp = m.opponents.join(" & ");
  const rating = d == null ? "" : ` (${discLabel(m)} ${fmtDelta(d)} → ${fmtRating(m.ratingAfter)})`;
  if (m.won)
    return { text: `${name} won ${m.score} against ${opp} at ${m.event} ${when(m.date)}${rating}. Should we be worried?`, mood: "wow", zone: "feed" };
  return { text: `${name} lost to ${opp} ${when(m.date)}${rating}. Don't tell them I told you.`, mood: "wink", zone: "feed" };
}

function biggestMover(data: Dataset): { id: string; delta: number; disc: string } | null {
  let best: { id: string; delta: number; disc: string } | null = null;
  for (const p of data.players) {
    for (const disc of ["singles", "doubles"] as const) {
      const sum = data.matches
        .filter((m) => m.playerId === p.id && m.discipline === disc && daysAgo(m.date) <= 30)
        .reduce((a, m) => a + (ratingDelta(m) ?? 0), 0);
      if (!best || Math.abs(sum) > Math.abs(best.delta)) best = { id: p.id, delta: sum, disc };
    }
  }
  return best && Math.abs(best.delta) > 0.005 ? best : null;
}

function closestRival(me: Player, players: Player[]): Player | null {
  const mine = me.rating.singles;
  if (mine == null) return null;
  let best: Player | null = null;
  for (const p of players) {
    if (p.id === me.id || p.rating.singles == null) continue;
    if (!best || Math.abs(p.rating.singles - mine) < Math.abs(best.rating.singles! - mine)) best = p;
  }
  return best;
}

export function zoneIntro(zone: ZoneId, data: Dataset): Line {
  const me = data.players.find((p) => p.id === data.me);
  switch (zone) {
    case "matches":
      return { text: "Center court, baby. Here's every match you played, with what it did to your rating.", mood: "wink" };
    case "rating":
      return {
        text: `Your numbers: singles ${fmtRating(me?.rating.singles)}, doubles ${fmtRating(me?.rating.doubles)}. Up on the chart means better.`,
        mood: "happy",
      };
    case "friends":
      return { text: "The terrace crew! Tap a friend to see their matches. I know all the gossip.", mood: "wink" };
    case "feed":
      return { text: "Fresh off the scoreboard: everything that happened lately, newest first.", mood: "wow" };
  }
}
