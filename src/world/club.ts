import { type Color, P, hex, mix, shade } from "../engine/color.ts";
import type { Ground, StackInstance } from "../engine/renderer.ts";
import { hash2, mulberry32 } from "../engine/rng.ts";
import { type StackModel, bake } from "../engine/voxel.ts";
import * as M from "./models.ts";

export const WORLD = 128; // meters per side of the club grounds
const RES = 2; // ground texels per meter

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
  const n = WORLD * RES;
  const ground = new Uint32Array(n * n);

  // Lawn with mowing stripes.
  for (let ty = 0; ty < n; ty++)
    for (let tx = 0; tx < n; tx++) {
      const stripe = Math.floor((tx + ty * 0.15) / 10) % 2;
      const h = hash2(tx, ty);
      let c = stripe ? P.grassA : P.grassB;
      if (h > 0.93) c = shade(c, 1.08);
      else if (h < 0.05) c = shade(c, 0.92);
      ground[tx + ty * n] = c;
    }

  const paint = (x0: number, y0: number, x1: number, y1: number, f: (tx: number, ty: number) => Color | null) => {
    for (let ty = Math.max(0, Math.floor(y0 * RES)); ty < Math.min(n, Math.ceil(y1 * RES)); ty++)
      for (let tx = Math.max(0, Math.floor(x0 * RES)); tx < Math.min(n, Math.ceil(x1 * RES)); tx++) {
        const c = f(tx, ty);
        if (c !== null) ground[tx + ty * n] = c;
      }
  };
  // Dutch brick paving ("klinkers") in a herringbone-ish pattern.
  const bricks = (tx: number, ty: number): Color => {
    const off = Math.floor(ty / 1) % 2 ? 1 : 0;
    const joint = (tx + off) % 3 === 0;
    const h = hash2(Math.floor((tx + off) / 3), ty);
    const base = h > 0.85 ? P.brickDark : h < 0.15 ? hex("#d98262") : P.brick;
    return joint ? shade(base, 0.85) : base;
  };
  const paving = (tx: number, ty: number): Color => {
    const c = (Math.floor(tx / 2) + Math.floor(ty / 2)) % 2 ? hex("#e7dccb") : hex("#d9ccb8");
    return hash2(tx, ty) > 0.95 ? shade(c, 0.94) : c;
  };

  // Entrance path from the south, the terrace, and the court promenade.
  paint(58, 0, 62, 33, bricks);
  paint(40, 18, 58, 22, bricks);
  paint(45, 32, 75, 61, paving);
  paint(4, 61, 102, 66, bricks);
  paint(99, 61, 104, 116, bricks);
  paint(4, 104, 104, 108, bricks);

  // Pond with a sandy rim.
  paint(98, 14, 124, 48, (tx, ty) => {
    const x = tx / RES - 111;
    const y = ty / RES - 31;
    const d = (x * x) / (11 * 11) + (y * y) / (14 * 14) + 0.06 * Math.sin(tx * 0.3) * Math.cos(ty * 0.25);
    if (d < 0.75) return hash2(tx, ty) > 0.97 ? P.white : d < 0.4 ? P.waterDeep : P.water;
    if (d < 1) return P.sand;
    return null;
  });

  // Courts.
  for (const c of courts) paintCourt(ground, n, c);

  // ---- Objects ------------------------------------------------------------
  const club = M.clubhouse();
  place("clubhouse", club, 60, 40);
  // Terrace parasols.
  const colors = [P.pink, P.teal, P.yellow, P.orange, P.purple];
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

  // Flags, bikes, balls, benches.
  place("flagP", M.flagpole(P.pink), 52, 24);
  place("flagT", M.flagpole(P.teal), 55, 24);
  place("flagY", M.flagpole(P.orange), 65, 24);
  place("bikes", M.bikeRack(), 49, 15);
  place("balls", M.ballPyramid(), 36, 63.5);
  place("balls", M.ballPyramid(), 104.5, 64);
  const benchB = M.bench();
  for (const x of [48, 66, 84]) place("bench", benchB, x + 5, 66.8);
  for (const y of [74, 98]) place("benchR", benchB, 101.5, y, Math.PI / 2);

  // Hedges and trees around the perimeter.
  const hedgeB = M.hedge(30);
  for (let x = 15; x < WORLD; x += 30) {
    if (x < 50 || x > 70) place("hedge", hedgeB, x, 2);
    place("hedge", hedgeB, x, 125.5);
  }
  for (let y = 15; y < WORLD; y += 30) {
    place("hedgeV", hedgeB, 1.5, y, Math.PI / 2);
    place("hedgeV", hedgeB, 126.5, y, Math.PI / 2);
  }
  const occupied = (x: number, y: number) =>
    (x > 2 && x < 106 && y > 60 && y < 116) || // courts block + promenade
    (x > 43 && x < 77 && y > 12 && y < 62) || // clubhouse + terrace + entrance
    (x > 56 && x < 64 && y < 34) ||
    (x > 96 && x < 126 && y > 12 && y < 50); // pond
  const treeModels = Array.from({ length: 6 }, (_, i) => M.tree(100 + i));
  const poplarModels = Array.from({ length: 3 }, (_, i) => M.poplar(200 + i));
  for (let y = 8; y < 122; y += 7 + rng() * 3) {
    place(`poplar${Math.floor(y) % 3}`, poplarModels[Math.floor(y) % 3], 5 + rng() * 2, y);
    place(`poplar${Math.floor(y + 1) % 3}`, poplarModels[Math.floor(y + 1) % 3], 122 + rng() * 2, y);
  }
  for (let i = 0; i < 70; i++) {
    const x = 8 + rng() * 112;
    const y = 6 + rng() * 116;
    if (occupied(x, y)) continue;
    const k = Math.floor(rng() * treeModels.length);
    place(`tree${k}`, treeModels[k], x, y, Math.floor(rng() * 4) * (Math.PI / 2));
  }
  for (let i = 0; i < 40; i++) {
    const x = 8 + rng() * 112;
    const y = 4 + rng() * 120;
    if (occupied(x, y)) continue;
    const fl = rng() > 0.4;
    const k = Math.floor(rng() * 4);
    place(`bush${k}${fl}`, M.bush(300 + k, fl), x, y);
  }
  // Flower beds along the terrace.
  for (let x = 46; x <= 74; x += 4) place(`bed${x % 3}`, M.bush(400 + (x % 3), true), x, 61.6);

  // A windmill on the polder, visible from low camera angles.
  place("windmill", M.windmill(), -45, 175, 0, false);
  place("windmill", M.windmill(), 190, -30, Math.PI / 3, false);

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
      anchor: [60, 40, 13],
      view: { x: 60, y: 42, z: 4, yaw: Math.PI - 0.55, viewHalf: 11 },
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
    ground: { size: WORLD, res: RES, n, tex: ground, outside: polder },
    stacks: placed.map((p) => p.inst),
    zones,
    courts,
  };
}

function paintCourt(g: Uint32Array, n: number, c: Court): void {
  // Run-off area 18 x 36 m; court 10.97 x 23.77 m.
  const outer: Record<Court["kind"], [Color, Color]> = {
    clay: [P.clay, P.clayDark],
    smash: [P.smash, shade(P.smash, 0.92)],
    hard: [P.hardBlueOut, shade(P.hardBlueOut, 0.94)],
    turf: [P.turf, shade(P.turf, 0.93)],
  };
  const inner: Partial<Record<Court["kind"], Color>> = { hard: P.hardBlue };
  const [a, b] = outer[c.kind];
  const x0 = Math.round((c.cx - 9) * RES);
  const x1 = Math.round((c.cx + 9) * RES);
  const y0 = Math.round((c.cy - 18) * RES);
  const y1 = Math.round((c.cy + 18) * RES);
  const hw = 10.97 / 2;
  const sw = 8.23 / 2;
  const hl = 23.77 / 2;
  const svc = 6.4;
  for (let ty = y0; ty < y1; ty++)
    for (let tx = x0; tx < x1; tx++) {
      if (tx < 0 || ty < 0 || tx >= n || ty >= n) continue;
      // Texel center in court-relative meters.
      const x = (tx + 0.5) / RES - c.cx;
      const y = (ty + 0.5) / RES - c.cy;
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
      g[tx + ty * n] = col;
    }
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
          const tx = Math.floor(wx * RES);
          const ty = Math.floor(wy * RES);
          if (tx >= 0 && ty >= 0 && tx < n && ty < n) mask[tx + ty * n] = 1;
        }
  }
  const tint = hex("#3a3a8c");
  for (let i = 0; i < n * n; i++) if (mask[i]) g[i] = mix(shade(g[i], 0.72), tint, 0.12);
}

// Endless Dutch polder outside the club: meadows, tulip fields and ditches.
function polder(x: number, y: number): Color {
  const fx = Math.floor(x / 46);
  const fy = Math.floor(y / 30);
  const lx = x - fx * 46;
  const ly = y - fy * 30;
  if (lx < 1.5 || ly < 1.2) return P.water;
  const h = hash2(fx + 1000, fy - 1000);
  if (h > 0.8) {
    // Tulip field rows.
    const tulips = [P.pink, P.yellow, hex("#ff4d4d"), P.purple, P.white, P.orange];
    const row = Math.floor(lx / 3);
    if (lx - row * 3 < 0.6) return P.grassDark;
    return tulips[Math.floor(h * 977 + row / 6) % tulips.length];
  }
  const meadow = h > 0.4 ? hex("#62c255") : h > 0.15 ? hex("#74c95a") : hex("#8acb5e");
  return hash2(Math.floor(x * 2), Math.floor(y * 2)) > 0.9 ? shade(meadow, 0.94) : meadow;
}
