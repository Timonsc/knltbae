import { P, hex } from "../engine/color.ts";
import type { Ball, CloudShadowMap, ShadowCaster, StackInstance } from "../engine/renderer.ts";
import { mulberry32 } from "../engine/rng.ts";
import { type StackModel, bake } from "../engine/voxel.ts";
import { type Court, SUN } from "./club.ts";
import * as M from "./models.ts";

const OUTFITS: M.Outfit[] = [
  { shirt: P.pink, bottom: P.white, skin: hex("#f2c29b"), hair: hex("#7a3b22"), long: true },
  { shirt: P.teal, bottom: P.ink, skin: hex("#c98b5e"), hair: P.ink },
  { shirt: P.yellow, bottom: P.purple, skin: hex("#8d5a3b"), hair: P.ink, long: true },
  { shirt: P.white, bottom: P.hardBlue, skin: hex("#f5d0b0"), hair: hex("#e8c36a") },
  { shirt: P.orange, bottom: P.white, skin: hex("#e0ac85"), hair: hex("#5a3220"), long: true },
  { shirt: P.purple, bottom: P.white, skin: hex("#f2c29b"), hair: hex("#c0562f") },
  { shirt: hex("#ff6b6b"), bottom: P.ink, skin: hex("#a86d48"), hair: P.ink },
  { shirt: P.white, bottom: P.pink, skin: hex("#f5d0b0"), hair: hex("#3a2418"), long: true },
];

function playerFrames(o: M.Outfit): StackModel[] {
  return [0, 1].map((f) => {
    const b = M.player(o, f);
    return bake(b.vm, { voxel: b.voxel, ao: b.ao, sunX: SUN.x, sunY: SUN.y });
  });
}

interface Player {
  inst: StackInstance;
  frames: StackModel[];
  x: number;
  targetX: number;
  baseY: number;
  caster: ShadowCaster;
}

class Rally {
  a: Player;
  b: Player;
  ball: Ball = { x: 0, y: 0, z: 1, r: 0.2, color: P.ball, shine: hex("#f4ffb0") };
  shadow: ShadowCaster = { x: 0, y: 0, r: 0.22, strength: 0.8 };
  private t = 0;
  private dir = 1; // 1: a -> b
  private fromX = 0;
  private toX = 0;
  private duration = 1.4;

  constructor(
    private court: Court,
    oa: M.Outfit,
    ob: M.Outfit,
    private rng: () => number,
  ) {
    const mk = (o: M.Outfit, y: number, yaw: number): Player => {
      const frames = playerFrames(o);
      return {
        inst: { model: frames[0], x: court.cx, y, z: 0, yaw },
        frames,
        x: court.cx,
        targetX: court.cx,
        baseY: y,
        caster: { x: court.cx, y, r: 0.45, strength: 0.7 },
      };
    };
    // Player a at the south baseline (faces north), b at the north one.
    this.a = mk(oa, court.cy - 12.4, Math.PI);
    this.b = mk(ob, court.cy + 12.4, 0);
    this.t = rng() * this.duration;
    this.newShot();
  }

  private newShot(): void {
    const hitter = this.dir > 0 ? this.a : this.b;
    this.fromX = hitter.x;
    this.toX = this.court.cx + (this.rng() - 0.5) * 7;
    this.duration = 1.2 + this.rng() * 0.5;
    const receiver = this.dir > 0 ? this.b : this.a;
    receiver.targetX = this.toX;
  }

  update(dt: number, time: number): void {
    this.t += dt;
    if (this.t >= this.duration) {
      this.t -= this.duration;
      this.dir = -this.dir;
      this.newShot();
    }
    const u = this.t / this.duration;
    const from = this.dir > 0 ? this.a : this.b;
    const to = this.dir > 0 ? this.b : this.a;
    const y0 = from.baseY + Math.sign(to.baseY - from.baseY) * 0.6;
    const y1 = to.baseY - Math.sign(to.baseY - from.baseY) * 0.6;
    this.ball.x = this.fromX + (this.toX - this.fromX) * u;
    this.ball.y = y0 + (y1 - y0) * u;
    // Two parabolas: hit -> bounce (at 72%) -> receiver.
    const bu = 0.72;
    if (u < bu) {
      const s = u / bu;
      this.ball.z = 1 * (1 - s) + 2.2 * 4 * s * (1 - s);
    } else {
      const s = (u - bu) / (1 - bu);
      this.ball.z = 1 * s + 1.4 * 4 * s * (1 - s);
    }
    this.shadow.x = this.ball.x;
    this.shadow.y = this.ball.y;
    for (const p of [this.a, this.b]) {
      const d = p.targetX - p.x;
      const moving = Math.abs(d) > 0.15;
      p.x += Math.sign(d) * Math.min(Math.abs(d), dt * 4.5);
      p.inst.x = p.x;
      p.inst.model = p.frames[moving ? Math.floor(time * 8) % 2 : Math.floor(time * 2) % 2];
      p.caster.x = p.x;
      p.caster.y = p.baseY;
    }
  }
}

interface Bouncer {
  ball: Ball;
  shadow: ShadowCaster;
  phase: number;
  height: number;
}

export class Actors {
  rallies: Rally[] = [];
  clouds: { inst: StackInstance; speed: number }[] = [];
  bouncers: Bouncer[] = [];
  idlers: { inst: StackInstance; caster: ShadowCaster; frames: StackModel[]; phase: number }[] = [];
  stacks: StackInstance[] = [];
  balls: Ball[] = [];
  casters: ShadowCaster[] = [];
  cloudShadow: CloudShadowMap = { x0: -128, y0: -128, cell: 3, n: 128, data: new Uint8Array(128 * 128) };

  constructor(courts: Court[], friendCount: number) {
    const rng = mulberry32(77);
    courts.forEach((c, i) => {
      const r = new Rally(c, OUTFITS[(i * 2) % OUTFITS.length], OUTFITS[(i * 2 + 1) % OUTFITS.length], rng);
      this.rallies.push(r);
      this.stacks.push(r.a.inst, r.b.inst);
      this.balls.push(r.ball);
      this.casters.push(r.shadow, r.a.caster, r.b.caster);
    });
    for (let i = 0; i < 9; i++) {
      const b = M.cloud(500 + i);
      const model = bake(b.vm, { voxel: b.voxel, ao: 0 });
      const inst: StackInstance = {
        model,
        x: -100 + rng() * 330,
        y: -60 + rng() * 250,
        z: 30 + rng() * 14,
        yaw: 0,
        opacity: 0.62,
      };
      this.clouds.push({ inst, speed: 1.2 + rng() * 1.2 });
    }
    this.setFriendCount(friendCount);
    // Giant bouncy tennis balls on the lawn, because why not.
    for (const [x, y, hgt] of [[30, 30, 3], [86, 50, 2.4], [24, 112, 2.8], [112, 112, 3.2]] as const) {
      const ball: Ball = { x, y, z: 0, r: 0.8, color: P.ball, shine: hex("#f4ffb0") };
      const shadow: ShadowCaster = { x, y, r: 0.9, strength: 0.8 };
      this.bouncers.push({ ball, shadow, phase: rng() * 10, height: hgt });
      this.balls.push(ball);
      this.casters.push(shadow);
    }
  }

  /** Friends hanging out on the terrace, one per parasol (up to 5). */
  setFriendCount(friendCount: number): void {
    const n = Math.max(0, Math.min(friendCount, 5));
    for (const idler of this.idlers.splice(n)) {
      this.stacks.splice(this.stacks.indexOf(idler.inst), 1);
      this.casters.splice(this.casters.indexOf(idler.caster), 1);
    }
    for (let i = this.idlers.length; i < n; i++) {
      const frames = playerFrames(OUTFITS[(i + 3) % OUTFITS.length]);
      const x = 48 + i * 6 + 1.5;
      const y = 54 + (i % 2) * 2.5 - 0.4;
      const inst: StackInstance = { model: frames[0], x, y, z: 0, yaw: -Math.PI / 2 };
      const caster: ShadowCaster = { x, y, r: 0.45, strength: 0.6 };
      this.idlers.push({ inst, caster, frames, phase: (i * 2.3) % 6 });
      this.stacks.push(inst);
      this.casters.push(caster);
    }
  }

  update(dt: number, time: number): void {
    for (const r of this.rallies) r.update(dt, time);
    for (const p of this.idlers) p.inst.model = p.frames[Math.floor(time * 0.7 + p.phase) % 2];
    for (const b of this.bouncers) {
      const s = ((time * 0.9 + b.phase) % 1 + 1) % 1;
      b.ball.z = b.ball.r + b.height * 4 * s * (1 - s);
      b.shadow.r = 0.9 * (1 - (b.ball.z / (b.height + 1)) * 0.4);
    }
    for (const c of this.clouds) {
      c.inst.x += c.speed * dt;
      if (c.inst.x > 250) c.inst.x -= 370;
    }
    this.updateCloudShadow();
  }

  private updateCloudShadow(): void {
    const cs = this.cloudShadow;
    cs.data.fill(0);
    const shx = -SUN.x / SUN.z;
    const shy = -SUN.y / SUN.z;
    for (const { inst } of this.clouds) {
      const m = inst.model;
      const v = m.voxel;
      // Use the bottom-most opaque layer footprint as the shadow.
      const layer = m.layers[Math.min(1, m.h - 1)];
      for (let y = 0; y < m.d; y++)
        for (let x = 0; x < m.w; x++) {
          if (!layer[x + y * m.w] && !m.layers[2]?.[x + y * m.w]) continue;
          const wx = inst.x + (x + 0.5 - m.w / 2) * v + inst.z * shx;
          const wy = inst.y + (y + 0.5 - m.d / 2) * v + inst.z * shy;
          const ci = Math.floor((wx - cs.x0) / cs.cell);
          const cj = Math.floor((wy - cs.y0) / cs.cell);
          if (ci >= 0 && cj >= 0 && ci < cs.n && cj < cs.n) cs.data[ci + cj * cs.n] = 170;
        }
    }
  }
}
