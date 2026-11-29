import { type Color, P, hex, mix, shade } from "../engine/color.ts";
import type { Ground, StackInstance } from "../engine/renderer.ts";
import { hash2, mulberry32 } from "../engine/rng.ts";
import { type StackModel, bake } from "../engine/voxel.ts";
import * as M from "./models.ts";

export const WORLD = 128; // meters per side of the club grounds
const RES = 2; // ground texels per meter
// The baked ground texture covers the whole island around the club.
const G0 = -112; // world coordinate of the texture's first texel (both axes)
const GSIZE = 352; // meters per side

// Direction towards the sun (normalised later). Shadows fall to the NE,
// which reads as "down-right-ish" in the north-up overview.
export const SUN = (() => {
  const x = -0.5;
  const y = -0.55;
  const z = 0.75;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
})();

export type ZoneId = "matches" | "rating" | "friends" | "feed";

export interface Zone {
  id: ZoneId;
  title: string;
  subtitle: string;
  rect: [number, number, number, number]; // x0, y0, x1, y1 tap area
  anchor: [number, number, number]; // label position
  view: { x: number; y: number; z: number; yaw: number; viewHalf: number; pitch?: number };
}

export interface Court {
  cx: number;
  cy: number;
  kind: "clay" | "smash" | "hard" | "turf";
}

export interface Club {
  ground: Ground;
  stacks: StackInstance[];
  zones: Zone[];
  courts: Court[];
}

interface Placed {
  built: M.Built;
  inst: StackInstance;
  shadow: boolean;
}

export function buildClub(): Club {
  const rng = mulberry32(20261129);
  const placed: Placed[] = [];
  const bakeCache = new Map<string, StackModel>();

  const place = (key: string, built: M.Built, x: number, y: number, yaw = 0, shadow = true, z = 0): StackInstance => {
    const ck = `${key}@${yaw.toFixed(3)}`;
    let model = bakeCache.get(ck);
    if (!model) {
      const c = Math.cos(-yaw);
      const s = Math.sin(-yaw);
      model = bake(built.vm, {
        voxel: built.voxel,
        ao: built.ao,
        sunX: SUN.x * c - SUN.y * s,
        sunY: SUN.x * s + SUN.y * c,
      });
      bakeCache.set(ck, model);
    }
    const inst: StackInstance = { model, x, y, z, yaw };
    placed.push({ built, inst, shadow });
    return inst;
  };

  // ---- Layout -----------------------------------------------------------
  const courts: Court[] = [
    { cx: 19, cy: 86, kind: "clay" },
    { cx: 53, cy: 86, kind: "smash" },
    { cx: 71, cy: 86, kind: "hard" },
    { cx: 89, cy: 86, kind: "turf" },
  ];
  const n = GSIZE * RES;
  const ground = new Uint32Array(n * n);
  for (let ty = 0; ty < n; ty++)
    for (let tx = 0; tx < n; tx++) ground[tx + ty * n] = terrain(G0 + (tx + 0.5) / RES, G0 + (ty + 0.5) / RES);

  // Paint over world rect [x0, x1) x [y0, y1); `f` gets texel and world coords.
  const paint = (x0: number, y0: number, x1: number, y1: number, f: (tx: number, ty: number, x: number, y: number) => Color | null) => {
    for (let ty = Math.max(0, Math.floor((y0 - G0) * RES)); ty < Math.min(n, Math.ceil((y1 - G0) * RES)); ty++)
      for (let tx = Math.max(0, Math.floor((x0 - G0) * RES)); tx < Math.min(n, Math.ceil((x1 - G0) * RES)); tx++) {
        const c = f(tx, ty, G0 + (tx + 0.5) / RES, G0 + (ty + 0.5) / RES);
        if (c !== null) ground[tx + ty * n] = c;
      }
  };
  // Mown lawn with stripes around the facilities, its ragged edge fading
  // into the island's wild grass.
  paint(-20, -20, WORLD + 20, WORLD + 20, (tx, ty, x, y) => {
    const e = lawnEdge(x, y);
    if (e > 1.5 || (e > 0 && hash2(tx * 5, ty * 3) < e / 1.5)) return null;
    const stripe = Math.floor((tx + ty * 0.15) / 10) % 2;
    const h = hash2(tx, ty);
    const c = stripe ? P.grassA : P.grassB;
    return h > 0.93 ? shade(c, 1.08) : h < 0.05 ? shade(c, 0.92) : c;
  });
  // Dirt trails from the club into the woods, down to the beaches.
  paint(G0, G0, G0 + GSIZE, G0 + GSIZE, (tx, ty, x, y) => {
    const d = trailDist(x, y);
    if (d > 1.4 || coast(x, y) > -4 || lawnEdge(x, y) < -1) return null;
    if (d > 0.9 && hash2(tx * 3, ty * 7) > (1.4 - d) * 2) return null; // ragged verge
    const h = hash2(tx * 7, ty * 3);
    return h > 0.94 ? P.stone : h < 0.3 ? hex("#b8925e") : hex("#c9a46a");
  });

  // Grey stone flagging (ishidatami) in staggered courses.
  const bricks = (tx: number, ty: number): Color => {
    const row = Math.floor(ty / 2);
    const off = row % 2 ? 2 : 0;
    const joint = (tx + off) % 4 === 0 || ty % 2 === 0;
    const h = hash2(Math.floor((tx + off) / 4), row);
    const base = h > 0.8 ? P.stoneDark : h < 0.2 ? hex("#cdc8bb") : P.stone;
    return joint ? shade(base, 0.82) : base;
  };
  // Weathered boardwalk planks.
  const planks = (tx: number, ty: number): Color => {
    if ((tx + 4) % 8 === 0 || (tx + 4) % 8 === 7) return P.woodDark;
    return ty % 2 === 0 ? shade(P.wood, 0.85) : hash2(tx, ty) > 0.9 ? shade(P.wood, 1.08) : P.wood;
  };
  const paving = (tx: number, ty: number): Color => {
    const c = (Math.floor(tx / 2) + Math.floor(ty / 2)) % 2 ? hex("#e7dccb") : hex("#d9ccb8");
    return hash2(tx, ty) > 0.95 ? shade(c, 0.94) : c;
  };

  // Entrance path from the south, the terrace, and the court promenade.
  // The entrance path runs south through the woods to the beach, and a pier
  // carries on out to sea.
  let shore = 0;
  while (coast(60, shore) < 0) shore -= 0.5;
  paint(58, shore + 6, 62, 33, bricks);
  paint(58, shore - 30, 62, shore + 6, planks);
  paint(40, 18, 58, 22, bricks);
  paint(45, 32, 75, 61, paving);
  paint(4, 61, 102, 66, bricks);
  paint(99, 61, 104, 116, bricks);
  paint(4, 104, 104, 108, bricks);

  // Koi pond with a stone rim.
  paint(98, 14, 124, 48, (tx, ty, wx, wy) => {
    const d = pondD(wx, wy);
    if (d < 0.78) {
      const k = hash2(Math.floor(tx / 2), Math.floor(ty / 2));
      if (d < 0.6 && k > 0.985) return k > 0.993 ? P.white : P.orange; // koi
      if (hash2(tx, ty) > 0.975) return P.foam;
      return d < 0.4 ? hex("#2a9db8") : hex("#3cb8c4");
    }
    if (d < 1) return hash2(Math.floor(tx / 2), Math.floor(ty / 2)) > 0.5 ? P.stone : P.stoneDark;
    return null;
  });

  // A stream spills out of the pond and winds east through the woods to the
  // sea: clear water, pebbly banks and lush wet grass.
  paint(118, 10, G0 + GSIZE, 60, (tx, ty, x, y) => {
    const s = streamDist(x, y);
    if (s === null || pondD(x, y) < 0.78 || coast(x, y) > 0.5) return null;
    const w = streamWidth(x);
    if (s < w) return s < w * 0.45 ? hex("#2a9db8") : hash2(tx, ty) > 0.97 ? P.foam : hex("#3cb8c4");
    if (s < w + 0.7) return hash2(Math.floor(tx / 2), Math.floor(ty / 2)) > 0.5 ? P.stone : P.stoneDark;
    if (s < w + 2.2 && coast(x, y) < -8) return hash2(tx * 3, ty) > 0.5 ? hex("#3a9a44") : hex("#349040");
    return null;
  });

  // Courts.
  for (const c of courts) paintCourt(paint, c);

  // ---- Objects ------------------------------------------------------------
  const club = M.clubhouse();
  place("clubhouse", club, 60, 40);
  // Terrace parasols.
  const colors = [P.vermilion, P.sakura, P.teal, P.yellow, P.purple];
  let pi = 0;
  for (let x = 48; x <= 72; x += 6) place(`parasol${pi % 5}`, M.parasol(colors[pi % 5]), x, 54 + (pi++ % 2) * 2.5);

  // Nets, fences, stands, umpire chair.
  const netB = M.net();
  for (const c of courts) place("net", netB, c.cx, c.cy);
  const fenceLong = M.fence(36);
  const fenceShort = M.fence(18);
  // Block of courts 2-4 (x 44..98, y 68..104).
  for (let i = 0; i < 4; i++) {
    const x = 44 + i * 18;
    place("fenceL", fenceLong, x, 86, Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    const cx = 53 + i * 18;
    place("fenceS", fenceShort, cx, 68);
    place("fenceS", fenceShort, cx, 104);
  }
  // Center court: low fences at the ends, stands on the sides.
  place("fenceS", fenceShort, 19, 68);
  place("fenceS", fenceShort, 19, 104);
  const stands = M.bleachers(36);
  place("stands", stands, 7.5, 86, Math.PI);
  place("stands", stands, 30.5, 86, 0);
  place("umpire", M.umpireChair(), 26.4, 86, -Math.PI / 2);

  // Scoreboard north of the courts, facing south.
  place("scoreboard", M.scoreboard(), 71, 111);
  place("notice", M.noticeBoard(), 70, 26, 0);

  // Carp streamers, torii, lanterns, balls, benches.
  place("koiA", M.koinobori([P.ink, P.vermilion, hex("#3d7fd9")]), 52, 24);
  place("koiB", M.koinobori([P.vermilion, P.pink, P.orange]), 66, 24);
  place("torii", M.torii(), 60, 30);
  const lantern = M.stoneLantern();
  for (const [x, y] of [[56.5, 12], [63.5, 12], [56.5, 20], [63.5, 20], [96, 22], [100, 44], [124, 26], [124, 37]] as const)
    place("lantern", lantern, x, y);
  place("balls", M.ballPyramid(), 36, 63.5);
  place("balls", M.ballPyramid(), 104.5, 64);
  const benchB = M.bench();
  for (const x of [48, 66, 84]) place("bench", benchB, x + 5, 66.8);
  for (const y of [74, 98]) place("benchR", benchB, 101.5, y, Math.PI / 2);

  const occupied = (x: number, y: number) =>
    (x > 2 && x < 106 && y > 60 && y < 116) || // courts block + promenade
    (x > 43 && x < 77 && y > 12 && y < 62) || // clubhouse + terrace + entrance
    (x > 55 && x < 65 && y < 34) || // entrance path, also through the woods
    (x > 94 && x < 126 && y > 12 && y < 50); // pond
  // Free ground at least `m` meters from paths, the stream and the pier.
  const clear = (x: number, y: number, m: number) =>
    trailDist(x, y) > m && (streamDist(x, y) ?? 99) > streamWidth(x) + m && !(x > 58 - m && x < 62 + m && y < 34);
  const palms = Array.from({ length: 4 }, (_, i) => M.palm(200 + i));
  const sakuras = Array.from({ length: 5 }, (_, i) => M.sakura(100 + i));
  const pines = Array.from({ length: 3 }, (_, i) => M.pine(150 + i));
  const cedars = Array.from({ length: 4 }, (_, i) => M.cedar(700 + i));
  const camphors = Array.from({ length: 3 }, (_, i) => M.camphor(720 + i));
  const maples = Array.from({ length: 3 }, (_, i) => M.maple(740 + i));
  const bamboos = Array.from({ length: 3 }, (_, i) => M.bamboo(760 + i));
  const ferns = Array.from({ length: 4 }, (_, i) => M.fern(780 + i));
  const hydrangeas = Array.from({ length: 2 }, (_, i) => M.hydrangea(800 + i));
  const rocks = Array.from({ length: 3 }, (_, i) => M.rock(250 + i));
  const yawOf = () => Math.floor(rng() * 4) * (Math.PI / 2);
  const pickOf = (key: string, list: M.Built[], x: number, y: number) => {
    const k = Math.floor(rng() * list.length);
    place(`${key}${k}`, list[k], x, y, yawOf());
  };
  // Specimen trees on the lawn: cherries, maples and the odd shady camphor.
  const tree = (x: number, y: number) => {
    const t = rng();
    if (t < 0.55) pickOf("sakura", sakuras, x, y);
    else if (t < 0.75) pickOf("maple", maples, x, y);
    else if (t < 0.9) pickOf("pine", pines, x, y);
    else pickOf("camphor", camphors, x, y);
  };
  // Woodland: dark cedar stands and camphors with pines, cherries and maples
  // mixed in; a second noise field picks which kind dominates where.
  const woodTree = (x: number, y: number) => {
    const mixF = woods(x * 1.7 + 500, y * 1.7 - 300);
    const t = rng();
    if (mixF > 0.6) {
      if (t < 0.6) pickOf("cedar", cedars, x, y);
      else if (t < 0.8) pickOf("camphor", camphors, x, y);
      else pickOf("pine", pines, x, y);
    } else if (mixF > 0.35) {
      if (t < 0.4) pickOf("camphor", camphors, x, y);
      else if (t < 0.6) pickOf("cedar", cedars, x, y);
      else if (t < 0.75) pickOf("maple", maples, x, y);
      else if (t < 0.9) pickOf("sakura", sakuras, x, y);
      else pickOf("pine", pines, x, y);
    } else {
      if (t < 0.35) pickOf("sakura", sakuras, x, y);
      else if (t < 0.6) pickOf("pine", pines, x, y);
      else if (t < 0.8) pickOf("maple", maples, x, y);
      else pickOf("camphor", camphors, x, y);
    }
  };

  // On the lawn: scattered specimen trees and flowering bushes.
  for (let i = 0; i < 60; i++) {
    const x = 8 + rng() * 112;
    const y = 6 + rng() * 116;
    if (!occupied(x, y) && lawnEdge(x, y) < -3 && clear(x, y, 3)) tree(x, y);
  }
  for (let i = 0; i < 40; i++) {
    const x = 8 + rng() * 112;
    const y = 4 + rng() * 120;
    if (occupied(x, y) || lawnEdge(x, y) > 0 || !clear(x, y, 1)) continue;
    if (rng() < 0.3) pickOf("hydrangea", hydrangeas, x, y);
    else {
      const fl = rng() > 0.4;
      const k = Math.floor(rng() * 4);
      place(`bush${k}${fl}`, M.bush(300 + k, fl), x, y);
    }
  }
  // Flower beds along the terrace, hydrangeas around the pond, and a bamboo
  // grove screening the back of the clubhouse.
  for (let x = 46; x <= 74; x += 4) place(`bed${x % 3}`, M.bush(400 + (x % 3), true), x, 61.6);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.4;
    const x = 111 + Math.cos(a) * 14.5 * (1 + 0.1 * Math.sin(i * 3));
    const y = 31 + Math.sin(a) * 17;
    if (clear(x, y, 1.5)) pickOf("hydrangea", hydrangeas, x, y);
  }
  for (const [x, y] of [[44, 16], [40, 22], [79, 15], [82, 21], [38, 30]] as const) pickOf("bamboo", bamboos, x, y);
  // A ring of woodland just past the lawn, so the club sits in a clearing
  // with trees overhanging its edges.
  for (let i = 0; i < 420; i++) {
    const x = -34 + rng() * (WORLD + 68);
    const y = -34 + rng() * (WORLD + 68);
    const le = lawnEdge(x, y);
    if (le < 2.5 || le > 20 || coast(x, y) > -11 || occupied(x, y) || !clear(x, y, 3)) continue;
    if (rng() < 0.75 - le * 0.025) woodTree(x, y);
    else if (rng() < 0.4) pickOf("fern", ferns, x, y);
  }
  // Reeds and ferns along the stream banks.
  for (let x = 128; x < 230; x += 2.5) {
    const sy = streamY(x);
    if (coast(x, sy) > -9) break;
    const side = rng() < 0.5 ? -1 : 1;
    const y = sy + side * (streamWidth(x) + 1.2 + rng() * 2);
    if (rng() < 0.6) pickOf("fern", ferns, x + rng(), y);
    else if (rng() < 0.2) pickOf("bamboo", bamboos, x, sy + side * (streamWidth(x) + 4));
  }

  // The wild island around the club: woods of pine and cherry, meadows with
  // flowers, palms fringing the beach and rocks in the surf.
  for (let i = 0; i < 3400; i++) {
    const x = G0 + 4 + rng() * (GSIZE - 8);
    const y = G0 + 4 + rng() * (GSIZE - 8);
    const sd = coast(x, y);
    const le = lawnEdge(x, y);
    if (sd > -3 || le < 0.5 || occupied(x, y) || !clear(x, y, 1)) continue;
    if (sd > -11) {
      if (rng() < 0.2) place(`palm${i % 4}`, palms[i % 4], x, y, yawOf());
      else if (rng() < 0.04) place(`rock${i % 3}`, rocks[i % 3], x, y, yawOf());
      continue;
    }
    const big = le > 3 && clear(x, y, 3); // room for a canopy
    // Woods thicken towards the club so it sits in a clearing.
    const f = Math.max(woods(x, y), le < 16 ? 0.62 - le * 0.012 : 0);
    if (f > 0.5) {
      if (big && rng() < Math.min(0.85, (f - 0.45) * 3)) woodTree(x, y);
      else if (rng() < 0.3) pickOf("fern", ferns, x, y);
    } else if (bamboo(x, y) && big && rng() < 0.5) pickOf("bamboo", bamboos, x, y);
    else if (big && rng() < 0.035) woodTree(x, y);
    else if (rng() < 0.03) place(`bushW${i % 4}`, M.bush(300 + (i % 4), f < 0.3), x, y);
    else if (rng() < 0.02) pickOf("hydrangea", hydrangeas, x, y);
    else if (rng() < 0.05) pickOf("fern", ferns, x, y);
  }
  for (let i = 0; i < 20; i++) {
    const a = rng() * Math.PI * 2;
    const r = islandRadius(a) + 1 + rng() * 4;
    if (Math.abs(ISLAND[0] + Math.cos(a) * r - 60) < 8) continue; // keep the pier clear
    place(`rock${i % 3}`, rocks[i % 3], ISLAND[0] + Math.cos(a) * r, ISLAND[1] + Math.sin(a) * r, yawOf());
  }

  // Out at sea: a torii standing in the water at the end of the pier, palms
  // on the small islands and a volcano on the horizon.
  place("torii", M.torii(), 60, shore - 34, 0, false);
  place("volcano", M.volcano(), VOLCANO[0], VOLCANO[1], 0, false);
  ISLETS.forEach(([x, y, r], i) => {
    if (r > 10) place(`hill${i}`, M.isletHill(600 + i), x, y, 0, false);
    for (let j = 0; j < Math.max(1, Math.min(4, Math.floor(r / 5))); j++) {
      const a = j * 2.4 + i;
      place(`palm${(i + j) % 4}`, palms[(i + j) % 4], x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35, 0, false);
    }
  });

  bakeShadows(ground, n, placed);

  const zones: Zone[] = [
    {
      id: "matches",
      title: "CENTER COURT",
      subtitle: "YOUR MATCHES",
      rect: [3, 68, 35, 104],
      anchor: [19, 86, 9],
      view: { x: 19, y: 86, z: 0.5, yaw: 0, viewHalf: 9 },
    },
    {
      id: "rating",
      title: "CLUBHOUSE",
      subtitle: "YOUR RATING",
      rect: [48, 30, 72, 48],
      anchor: [60, 40, 15],
      view: { x: 60, y: 42, z: 6.5, yaw: Math.PI - 0.55, viewHalf: 13 },
    },
    {
      id: "friends",
      title: "TERRACE",
      subtitle: "FRIENDS",
      rect: [44, 48, 76, 61],
      anchor: [60, 55, 6],
      view: { x: 60, y: 53, z: 1, yaw: Math.PI + 0.35, viewHalf: 9, pitch: 0.5 },
    },
    {
      id: "feed",
      title: "SCOREBOARD",
      subtitle: "LATEST NEWS",
      rect: [60, 105, 82, 117],
      anchor: [71, 111, 11],
      view: { x: 71, y: 106, z: 5.5, yaw: 0, viewHalf: 10 },
    },
  ];

  return {
    ground: { x0: G0, y0: G0, size: GSIZE, res: RES, n, tex: ground, outside: terrain },
    stacks: placed.map((p) => p.inst),
    zones,
    courts,
  };
}

type Painter = (x0: number, y0: number, x1: number, y1: number, f: (tx: number, ty: number, x: number, y: number) => Color | null) => void;

function paintCourt(paint: Painter, c: Court): void {
  // Run-off area 18 x 36 m; court 10.97 x 23.77 m.
  const outer: Record<Court["kind"], [Color, Color]> = {
    clay: [P.clay, P.clayDark],
    smash: [P.smash, shade(P.smash, 0.92)],
    hard: [P.hardBlueOut, shade(P.hardBlueOut, 0.94)],
    turf: [P.turf, shade(P.turf, 0.93)],
  };
  const inner: Partial<Record<Court["kind"], Color>> = { hard: P.hardBlue };
  const [a, b] = outer[c.kind];
  const hw = 10.97 / 2;
  const sw = 8.23 / 2;
  const hl = 23.77 / 2;
  const svc = 6.4;
  paint(c.cx - 9, c.cy - 18, c.cx + 9, c.cy + 18, (tx, ty, wx, wy) => {
      // Texel center in court-relative meters.
      const x = wx - c.cx;
      const y = wy - c.cy;
      const h = hash2(tx * 3, ty * 5);
      let col = h > 0.8 ? b : a;
      if (inner[c.kind] && Math.abs(x) < hw + 0.6 && Math.abs(y) < hl + 1.2) col = inner[c.kind]!;
      // Lines are one texel wide: test whether a line passes through it.
      const near = (v: number, target: number) => Math.abs(v - target) < 0.5 / RES + 1e-6;
      const ax = Math.abs(x);
      const ay = Math.abs(y);
      const inLen = ay <= hl + 0.25;
      const line =
        (inLen && (near(ax, hw) || near(ax, sw))) ||
        (ax <= hw + 0.25 && near(ay, hl)) ||
        (ax <= sw + 0.25 && near(ay, svc)) ||
        (ay <= svc && near(x, 0)) ||
        (near(x, 0) && ay >= hl - 0.6 && ay <= hl);
      if (line) col = c.kind === "clay" ? P.line : P.white;
      return col;
  });
}

function bakeShadows(g: Uint32Array, n: number, placed: Placed[]): void {
  const mask = new Uint8Array(n * n);
  const shx = -SUN.x / SUN.z;
  const shy = -SUN.y / SUN.z;
  for (const { built, inst, shadow } of placed) {
    if (!shadow) continue;
    const vm = built.vm;
    const v = built.voxel;
    const ca = Math.cos(inst.yaw);
    const sa = Math.sin(inst.yaw);
    for (let z = 0; z < vm.h; z++)
      for (let y = 0; y < vm.d; y++)
        for (let x = 0; x < vm.w; x++) {
          if (!vm.data[x + y * vm.w + z * vm.w * vm.d]) continue;
          const lu = (x + 0.5 - vm.w / 2) * v;
          const lv = (y + 0.5 - vm.d / 2) * v;
          const wz = inst.z + (z + 0.5) * v;
          const wx = inst.x + lu * ca - lv * sa + wz * shx;
          const wy = inst.y + lu * sa + lv * ca + wz * shy;
          const tx = Math.floor((wx - G0) * RES);
          const ty = Math.floor((wy - G0) * RES);
          if (tx >= 0 && ty >= 0 && tx < n && ty < n) mask[tx + ty * n] = 1;
        }
  }
  const tint = hex("#3a3a8c");
  for (let i = 0; i < n * n; i++) if (mask[i]) g[i] = mix(shade(g[i], 0.72), tint, 0.12);
}

// The main island: an irregular blob around the club, centred on ISLAND.
const ISLAND: [number, number] = [64, 60];
function islandRadius(a: number): number {
  return 138 + 16 * Math.sin(2 * a + 0.7) + 11 * Math.sin(3 * a + 2.1) + 6 * Math.sin(5 * a + 0.3) + 3 * Math.sin(9 * a + 1);
}

// Signed distance-ish (m) to the main island's coastline. Negative is land.
function coast(x: number, y: number): number {
  const dx = x - ISLAND[0];
  const dy = y - ISLAND[1];
  return Math.hypot(dx, dy) - islandRadius(Math.atan2(dy, dx)) + 0.8 * Math.sin(x * 0.21 + y * 0.07) + 0.6 * Math.sin(y * 0.33 - x * 0.11);
}

// Small islands dotted around the horizon [x, y, radius], and the volcano.
const ISLETS: [number, number, number][] = [
  [300, 150, 14],
  [140, 330, 18],
  [-105, 255, 12],
  [-200, 30, 20],
  [-95, -165, 16],
  [150, -215, 22],
  [295, -50, 12],
];
const VOLCANO: [number, number] = [-40, 520];

function landDist(x: number, y: number): number {
  let d = coast(x, y);
  for (const [ix, iy, r] of ISLETS) d = Math.min(d, Math.hypot(x - ix, y - iy) - r + 1.5 * Math.sin(Math.atan2(y - iy, x - ix) * 5));
  return Math.min(d, Math.hypot(x - VOLCANO[0], y - VOLCANO[1]) - 130);
}

// Club facilities (x0, y0, x1, y1) the mown lawn surrounds.
const FACILITIES: [number, number, number, number][] = [
  [2, 60, 106, 117], // courts, promenade, scoreboard
  [43, 12, 77, 62], // clubhouse, terrace, entrance
  [94, 12, 127, 50], // koi pond
];

// Distance (m) past the lawn's wavy edge: negative on the lawn.
function lawnEdge(x: number, y: number): number {
  let d = Infinity;
  for (const [x0, y0, x1, y1] of FACILITIES) d = Math.min(d, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)));
  return d - (6 + 7 * woods(x * 2.3 + 100, y * 2.3 + 100));
}

function pondD(x: number, y: number): number {
  const u = x - 111;
  const v = y - 31;
  return (u * u) / (11 * 11) + (v * v) / (14 * 14) + 0.06 * Math.sin((x - G0) * RES * 0.3) * Math.cos((y - G0) * RES * 0.25);
}

// The stream's centerline, leaving the pond eastwards and meandering more
// as it goes.
const STREAM_X0 = 121;
function streamY(x: number): number {
  const t = Math.min(1, Math.max(0, (x - STREAM_X0) / 25));
  return 31 + t * (9 * Math.sin((x - STREAM_X0) * 0.055) + 3.5 * Math.sin(x * 0.14));
}
function streamWidth(x: number): number {
  return 1.2 + Math.min(1.3, Math.max(0, (x - STREAM_X0) / 60));
}
// Distance (m) from the stream's centerline, or null where there's no stream.
function streamDist(x: number, y: number): number | null {
  if (x < STREAM_X0 || coast(x, streamY(x)) > 2) return null;
  // Correct for the slope so the banks stay even on bends.
  const slope = (streamY(x + 0.5) - streamY(x - 0.5)) / 1;
  return Math.abs(y - streamY(x)) / Math.hypot(1, slope);
}

// Winding dirt trails from the club out to the beaches.
const TRAILS: [number, number][][] = [
  [[3, 63.5], [-12, 60], [-30, 67], [-48, 59], [-66, 63], [-90, 58]],
  [[71, 117], [67, 134], [77, 151], [70, 170], [76, 190], [72, 215]],
  [[126, 46], [140, 58], [134, 76], [152, 96], [168, 104], [200, 118]],
];
function trailDist(px: number, py: number): number {
  // A gentle wobble so trails aren't ruler-straight between bends.
  const x = px + 0.9 * Math.sin(py * 0.31);
  const y = py + 0.9 * Math.sin(px * 0.27);
  let best = Infinity;
  for (const pts of TRAILS)
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
    }
  return best;
}

// Bamboo groves: patches of a separate noise field.
function bamboo(x: number, y: number): boolean {
  return woods(x * 1.3 - 700, y * 1.3 + 400) > 0.8;
}

// Smooth 0..1 value noise; high values are woodland.
function woods(x: number, y: number): number {
  const s = 26;
  const gx = Math.floor(x / s);
  const gy = Math.floor(y / s);
  const fx = x / s - gx;
  const fy = y / s - gy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(gx, gy);
  const b = hash2(gx + 1, gy);
  const c = hash2(gx, gy + 1);
  const d = hash2(gx + 1, gy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Ground colour anywhere: wild grass, woods and meadows on land, beaches,
// and the sea with turquoise shallows and little wave crests.
function terrain(x: number, y: number): Color {
  const d = landDist(x, y);
  if (d > 0) {
    if (d < 0.9) return P.foam;
    if (d > 4 && hash2(Math.floor(x * 0.7), Math.floor(y * 2.2)) > 0.985) return P.foam;
    if (d < 6) return mix(P.seaShallow, P.seaMid, d / 6);
    if (d < 26) return mix(P.seaMid, P.seaDeep, (d - 6) / 20);
    return P.seaDeep;
  }
  const tx = Math.floor(x * RES);
  const ty = Math.floor(y * RES);
  const h = hash2(tx * 3, ty * 5);
  if (d > -2.2) return h > 0.4 ? hex("#e8cf98") : P.sand; // wet sand
  if (d > -7) return h > 0.96 ? P.white : h < 0.05 ? shade(P.sand, 0.93) : P.sand;
  if (d > -8.5 && hash2(tx * 7, ty * 3) < (d + 8.5) / 1.5) return P.sand; // ragged grass edge
  const f = woods(x, y);
  if (f > 0.5) {
    // Forest floor, darker deeper in the woods.
    const deep = Math.min(1, (f - 0.5) * 4);
    const c = h > 0.8 ? hex("#3e9a46") : h < 0.1 ? hex("#2f8040") : hex("#378c42");
    return mix(c, hex("#2a7039"), deep * 0.6);
  }
  if (f < 0.25 && h > 0.975) return [P.pink, P.white, P.yellow, P.sakura][Math.floor(hash2(tx, ty) * 4)]; // meadow flowers
  const g = hash2(Math.floor(x / 3), Math.floor(y / 3)) > 0.5 ? hex("#58c04c") : hex("#52b848");
  return h > 0.92 ? shade(g, 1.07) : h < 0.06 ? shade(g, 0.93) : g;
}
