import { type Dataset, type Match, type Player, ratingDelta } from "./types.ts";
import type { LevelChange } from "./public.ts";
import type { ZoneId } from "../world/club.ts";

export type Mood = "happy" | "wow" | "sad" | "sly";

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
// `changes` are level changes since the last visit (public lookup only).
// `cheers` supplies the encouraging lines mixed in, so the idle chatter that
// continues from the same pool doesn't repeat them right away.
export function buildLines(data: Dataset, changes: LevelChange[] = [], cheers = new Cheers(data)): Line[] {
  const me = data.players.find((p) => p.id === data.me);
  const byId = new Map(data.players.map((p) => [p.id, p]));
  const lines: Line[] = [];
  if (!me) return [{ text: "Hmm, I can't find your profile in the data. Did the scraper run?", mood: "sad" }];
  const levels = data.ratingKind === "level";
  const my = data.matches.filter((m) => m.playerId === me.id);
  const theirs = data.matches.filter((m) => m.playerId !== me.id);

  lines.push({
    text: levels
      ? `Hey ${firstName(me.name)}! I looked you up on toernooi.nl and built you a club. Let's see what you've been up to.`
      : `Hey ${firstName(me.name)}! Welcome back to the club. I've been glued to the scoreboard for you.`,
    mood: "sly",
  });
  for (const c of changes) lines.push(levelChangeLine(c, c.memberId === me.id));

  const last = my[0];
  if (last) lines.push(myMatchLine(last));
  const results = cheers.next("matches");
  if (results) lines.push(results);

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
  if (rival && levels) lines.push(levelRivalLine(me, rival));
  else if (rival) {
    const diff = (me.rating.singles ?? 0) - (rival.rating.singles ?? 0);
    lines.push({
      text:
        diff > 0
          ? `${firstName(rival.name)} is just ${diff.toFixed(2)} ahead of you in singles. Close enough to smell their deodorant.`
          : `You're ${Math.abs(diff).toFixed(2)} ahead of ${firstName(rival.name)} in singles. Don't let them catch up, babe.`,
      mood: "sly",
      zone: "friends",
    });
  }

  const future = cheers.next("rating");
  if (future) lines.push(future);

  if (levels)
    lines.push({
      text: "Heads up: public results only show whole levels, not the decimal ratings. I'll tell you when a level changes, so come back after your next tournament!",
      mood: "happy",
      zone: "rating",
    });
  lines.push({
    text: `Remember: in KNLTB ${levels ? "levels" : "ratings"} LOWER is BETTER. ${levels ? "1 is a legend" : "Close to 0 is a legend"}, 9 is... enthusiastic.`,
    mood: "happy",
    zone: "rating",
  });
  lines.push({ text: "Tap a spot in the club to dig in. Pinch or scroll to zoom, drag to look around!", mood: "happy" });
  return lines;
}

// ---- Cheers: encouraging (and slightly flirty) lines about your results,
// how you looked on court, your rating and your chances. Built from the data
// as one pool, shuffled, then handed out round-robin: between playlist lines,
// after zone intros and as idle chatter.

export class Cheers {
  private pool: Line[];
  private i = 0;

  constructor(data: Dataset, rand: () => number = Math.random, now = new Date()) {
    this.pool = cheerLines(data, now);
    for (let i = this.pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [this.pool[i], this.pool[j]] = [this.pool[j], this.pool[i]];
    }
  }

  // The next line, preferring one about `zone` among those not yet said this
  // round (falls back to the next line).
  next(zone?: ZoneId): Line | undefined {
    const n = this.pool.length;
    if (!n) return undefined;
    let at = this.i;
    if (zone) {
      const k = this.pool.slice(this.i).findIndex((l) => l.zone === zone);
      if (k >= 0) at = this.i + k;
    }
    // Swap the pick to the cursor so the skipped line comes up later.
    [this.pool[this.i], this.pool[at]] = [this.pool[at], this.pool[this.i]];
    const line = this.pool[this.i];
    this.i = (this.i + 1) % n;
    return line;
  }
}

function parseSets(score: string): [number, number][] {
  const sets: [number, number][] = [];
  for (const part of score.split(/\s+/)) {
    const m = /^(\d+)-(\d+)/.exec(part);
    if (m) sets.push([Number(m[1]), Number(m[2])]);
  }
  return sets;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function cheerLines(data: Dataset, now = new Date()): Line[] {
  const me = data.players.find((p) => p.id === data.me);
  if (!me) return [];
  const n = firstName(me.name);
  const levels = data.ratingKind === "level";
  const recent = data.matches.filter((m) => m.playerId === me.id && m.won != null).slice(0, 10);
  const lines: Line[] = [];
  const add = (text: string, mood: Mood, zone?: ZoneId) => lines.push({ text, mood, zone });

  // How you looked on court.
  add(`I watched your last match from the terrace, ${n}. That follow-through should come with a warning.`, "sly", "matches");
  add("Is it the tennis whites or the way you move to the net? Either way, I couldn't look away.", "sly", "matches");
  add("The way you bounce on your toes before a return... the whole terrace noticed. Okay, I noticed.", "sly", "matches");
  add(`You look really good out there when you're focused, ${n}. Just saying.`, "happy", "matches");
  add("That split step of yours? Textbook. Also kind of cute.", "sly", "matches");

  // Results.
  if (recent.length >= 3) {
    const w = recent.filter((m) => m.won).length;
    const t = recent.length;
    if (w / t >= 0.6) add(`${w} wins from your last ${t} matches. Confidence looks good on you.`, "wow", "matches");
    else if (w / t < 0.4) add(`${w} from your last ${t}, but results come and go. The way you keep showing up? That's what I like.`, "happy", "matches");
    else add(`${w} out of your last ${t}. Balanced, like a good backhand. The next streak has your name on it.`, "happy", "matches");
  }
  let dominant: { m: Match; diff: number } | null = null;
  for (const m of recent) {
    const sets = parseSets(m.score);
    if (m.won && sets.length === 2) {
      const diff = sets.reduce((a, [x, y]) => a + x - y, 0);
      if (diff >= 7 && (!dominant || diff > dominant.diff)) dominant = { m, diff };
    }
  }
  if (dominant) add(`${dominant.m.score} against ${dominant.m.opponents.join(" & ")}? Ruthless. I kind of love that about you.`, "wow", "matches");
  const decider = recent.find((m) => parseSets(m.score).length === 3);
  if (decider?.won)
    add(`Beating ${decider.opponents.join(" & ")} in a deciding set (${decider.score})? Nerves of steel. Very attractive quality.`, "wow", "matches");
  else if (decider)
    add(`You took ${decider.opponents.join(" & ")} all the way to a deciding set. That close means you're right on their level, babe.`, "happy", "matches");

  // Rating and future chances (lower is better).
  for (const disc of ["singles", "doubles"] as const) {
    const r = me.rating[disc];
    if (r == null) continue;
    if (levels) {
      if (r > 1) add(`Level ${r} in ${disc} for now. The way you play, level ${r - 1} feels like a when, not an if.`, "sly", "rating");
      continue;
    }
    const whole = Math.floor(r);
    if (whole >= 1 && r - whole >= 0.01)
      add(`Your ${disc} is ${fmtRating(r)}. Just ${(r - whole + 0.01).toFixed(2)} better and you're under ${whole}. I can already picture it.`, "sly", "rating");
    const trend = ratingTrend(me, disc, now);
    if (!trend) continue;
    if (trend.delta <= -0.02) {
      const proj = Math.max(0, r + (trend.delta / trend.days) * 180);
      const target = new Date(now.getTime() + 180 * 86400000);
      add(`Your ${disc} went from ${fmtRating(trend.from)} to ${fmtRating(r)} since ${trend.since}. I like where this is going.`, "wow", "rating");
      add(`Keep this pace and you'll be around ${fmtRating(proj)} in ${disc} by ${MONTHS[target.getMonth()]}. I'll be front row.`, "sly", "rating");
    } else if (trend.delta >= 0.02)
      add(`Your ${disc} rating drifted a bit since ${trend.since}. Ratings lag behind form, and your form looks great to me.`, "happy", "rating");
  }
  if (levels && me.record?.thisYear && me.record.thisYear.won > 0)
    add(`${me.record.thisYear.won} wins this year. That's a pretty good look on you, ${n}.`, "wow", "matches");

  add("Next tournament, I'm calling it: you go deep. Wear something nice, I'll be watching.", "sly", "rating");
  add(`Keep playing like this and your ${levels ? "level" : "rating"} will have to catch up with how good you look on court.`, "sly", "rating");
  return lines;
}

// Change over roughly the last three months: from the oldest point in that
// window (else the newest before it), if that spans at least two weeks.
function ratingTrend(p: Player, disc: "singles" | "doubles", now: Date): { from: number; delta: number; days: number; since: string } | null {
  const r = p.rating[disc];
  const pts = p.history.filter((h) => h[disc] != null);
  if (r == null || !pts.length) return null;
  const start = pts.find((h) => daysAgo(h.date, now) <= 90) ?? pts[pts.length - 1];
  const days = daysAgo(start.date, now);
  if (days < 14) return null;
  const d = new Date(start.date);
  return { from: start[disc]!, delta: r - start[disc]!, days, since: `${d.getDate()} ${MONTHS[d.getMonth()]}` };
}

function levelChangeLine(c: LevelChange, mine: boolean): Line {
  const who = mine ? "your" : `${firstName(c.name)}'s`;
  const better = c.to < c.from;
  return better
    ? { text: `Big news since your last visit: ${who} ${c.discipline} level went from ${c.from} to ${c.to}! Lower is better, so... champagne?`, mood: "wow", zone: mine ? "rating" : "friends" }
    : { text: `Psst. ${mine ? "Your" : `${firstName(c.name)}'s`} ${c.discipline} level slipped from ${c.from} to ${c.to}. It happens to the best of us.`, mood: "sad", zone: mine ? "rating" : "friends" };
}

function levelRivalLine(me: Player, rival: Player): Line {
  const diff = (me.rating.singles ?? 0) - (rival.rating.singles ?? 0);
  const name = firstName(rival.name);
  if (diff === 0)
    return { text: `You and ${name} are both level ${me.rating.singles} in singles. Sounds like a match someone should book.`, mood: "sly", zone: "friends" };
  return diff > 0
    ? { text: `${name} is level ${rival.rating.singles} in singles, ${diff === 1 ? "just one level" : `${diff} levels`} ahead of you. Time to train, babe.`, mood: "sly", zone: "friends" }
    : { text: `You're ${-diff === 1 ? "a level" : `${-diff} levels`} ahead of ${name} in singles. Don't let them catch up.`, mood: "sly", zone: "friends" };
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
    text: `Tough one against ${opp} (${m.score}) ${when(m.date)}.${r} Shake it off, in my eyes you're a solid zero. The good kind.`,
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
  return { text: `${name} lost to ${opp} ${when(m.date)}${rating}. Don't tell them I told you.`, mood: "sly", zone: "feed" };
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
      return data.ratingKind === "level"
        ? { text: "Center court, baby. Every tournament match I could find from this year and last.", mood: "sly" }
        : { text: "Center court, baby. Here's every match you played, with what it did to your rating.", mood: "sly" };
    case "rating":
      return data.ratingKind === "level"
        ? { text: `Your levels: singles ${me?.rating.singles ?? "-"}, doubles ${me?.rating.doubles ?? "-"}. Lower is better, 1 is legendary.`, mood: "happy" }
        : {
            text: `Your numbers: singles ${fmtRating(me?.rating.singles)}, doubles ${fmtRating(me?.rating.doubles)}. Up on the chart means better.`,
            mood: "happy",
          };
    case "friends":
      return { text: "The terrace crew! Tap a friend to see their matches. I know all the gossip.", mood: "sly" };
    case "feed":
      return { text: "Fresh off the scoreboard: everything that happened lately, newest first.", mood: "wow" };
  }
}
