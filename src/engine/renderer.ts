import { type Color, mix, shade } from "./color.ts";
import { Camera, type Projected } from "./camera.ts";
import { FrameBuffer } from "./framebuffer.ts";
import type { StackModel } from "./voxel.ts";

export interface StackInstance {
  model: StackModel;
  x: number;
  y: number;
  z: number;
  yaw: number;
  opacity?: number; // < 1 renders with ordered dithering
  hidden?: boolean;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  r: number;
  color: Color;
  shine: Color;
}

export interface ShadowCaster {
  x: number;
  y: number;
  r: number;
  strength: number; // 0..1
}

export interface Ground {
  // Texture covering [x0, x0 + size) x [y0, y0 + size) world units.
  x0: number;
  y0: number;
  size: number;
  res: number; // texels per world unit
  n: number; // texture side length in texels
  tex: Uint32Array;
  outside: (x: number, y: number) => Color;
}

export interface CloudShadowMap {
  x0: number;
  y0: number;
  cell: number;
  n: number;
  data: Uint8Array; // 0..255 shadow amount
}

export interface Scene {
  ground: Ground;
  stacks: StackInstance[];
  balls: Ball[];
  casters: ShadowCaster[];
  clouds: StackInstance[];
  cloudShadow: CloudShadowMap;
  skyTop: Color;
  skyHorizon: Color;
  haze: Color;
  fogStart: number;
  fogEnd: number;
}

const qx = [0, 0, 0, 0];
const qy = [0, 0, 0, 0];
const qz = [0, 0, 0, 0];
const box = [0, 0, 0, 0];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export class Renderer {
  private p: Projected = { x: 0, y: 0, d: 0 };
  private order: { inst: StackInstance; d: number }[] = [];
  stats = { stacks: 0 };

  render(scene: Scene, cam: Camera, fb: FrameBuffer): void {
    this.stats.stacks = 0;
    this.groundPass(scene, cam, fb);
    this.castShadows(scene, cam, fb);
    this.drawStacks(scene.stacks, scene, cam, fb);
    this.drawBalls(scene, cam, fb);
    this.drawStacks(scene.clouds, scene, cam, fb);
  }

  private groundPass(s: Scene, cam: Camera, fb: FrameBuffer): void {
    const { w, h, color, depth, gx, gy, ground } = fb;
    const g = s.ground;
    const tex = g.tex;
    const n = g.n;
    const res = g.res;
    const cs = s.cloudShadow;
    const csInv = 1 / cs.cell;
    const tx = cam.params.tx;
    const ty = cam.params.ty;
    const f0 = s.fogStart * s.fogStart;
    const f1 = s.fogEnd * s.fogEnd;
    const fogInv = 1 / (s.fogEnd - s.fogStart);
    const cx = cam.cx;
    const cy = cam.cy;
    const cz = cam.cz;
    let i = 0;
    for (let py = 0; py < h; py++) {
      let dx = cam.d0x + cam.dYx * py;
      let dy = cam.d0y + cam.dYy * py;
      const dz = cam.d0z + cam.dYz * py; // dXz is 0: dz is constant per row
      if (dz > -1e-5) {
        // Sky: gradient by elevation of the ray.
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const e = Math.min(1, Math.max(0, dz / len) * 3);
        const c = mix(s.skyHorizon, s.skyTop, e);
        for (let px = 0; px < w; px++, i++) {
          color[i] = c;
          depth[i] = Infinity;
          ground[i] = 0;
        }
        continue;
      }
      const t = -cz / dz;
      for (let px = 0; px < w; px++, i++) {
        const wx = cx + t * dx;
        const wy = cy + t * dy;
        dx += cam.dXx;
        dy += cam.dXy;
        let c: Color;
        const lx = wx - g.x0;
        const ly = wy - g.y0;
        if (lx >= 0 && ly >= 0 && lx < g.size && ly < g.size) {
          c = tex[((lx * res) | 0) + ((ly * res) | 0) * n];
        } else {
          c = g.outside(wx, wy);
        }
        // Cloud shadows.
        const ci = ((wx - cs.x0) * csInv) | 0;
        const cj = ((wy - cs.y0) * csInv) | 0;
        if (ci >= 0 && cj >= 0 && ci < cs.n && cj < cs.n) {
          const a = cs.data[ci + cj * cs.n];
          if (a > 0) c = shade(c, 1 - a / 700);
        }
        const fx = wx - tx;
        const fy = wy - ty;
        const fd = fx * fx + fy * fy;
        if (fd > f0) {
          c = fd >= f1 ? s.haze : mix(c, s.haze, (Math.sqrt(fd) - s.fogStart) * fogInv);
        }
        color[i] = c;
        depth[i] = t;
        gx[i] = wx;
        gy[i] = wy;
        ground[i] = 1;
      }
    }
  }

  // Soft-ish round shadows for moving things (balls, players).
  private castShadows(s: Scene, cam: Camera, fb: FrameBuffer): void {
    const p = this.p;
    for (const c of s.casters) {
      if (!cam.project(c.x, c.y, 0, p)) continue;
      const rp = c.r * cam.scaleAt(p.d) + 1;
      const x0 = Math.max(0, Math.floor(p.x - rp));
      const x1 = Math.min(fb.w - 1, Math.ceil(p.x + rp));
      const y0 = Math.max(0, Math.floor(p.y - rp));
      const y1 = Math.min(fb.h - 1, Math.ceil(p.y + rp));
      const r2 = c.r * c.r;
      const f = 1 - 0.4 * c.strength;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const i = x + y * fb.w;
          if (!fb.ground[i]) continue;
          const dx = fb.gx[i] - c.x;
          const dy = fb.gy[i] - c.y;
          if (dx * dx + dy * dy <= r2) {
            fb.color[i] = shade(fb.color[i], f);
            fb.ground[i] = 0; // don't double-darken overlapping shadows
          }
        }
    }
  }

  private drawStacks(list: StackInstance[], s: Scene, cam: Camera, fb: FrameBuffer): void {
    const p = this.p;
    const order = this.order;
    order.length = 0;
    for (const inst of list) {
      if (inst.hidden) continue;
      const m = inst.model;
      const half = m.height / 2;
      if (!cam.project(inst.x, inst.y, inst.z + half, p)) {
        // Center behind the camera; still draw if the camera is inside the bounds.
        const dx = cam.cx - inst.x;
        const dy = cam.cy - inst.y;
        if (dx * dx + dy * dy > m.radius * m.radius) continue;
        order.push({ inst, d: 0 });
        continue;
      }
      const rp = m.radius * cam.scaleAt(p.d);
      if (p.x + rp < 0 || p.x - rp > fb.w || p.y + rp < 0 || p.y - rp > fb.h) continue;
      order.push({ inst, d: p.d });
    }
    // Front to back: the depth test then rejects most hidden texels early.
    order.sort((a, b) => a.d - b.d);
    for (const o of order) this.drawStack(o.inst, s, cam, fb);
  }

  private drawStack(inst: StackInstance, s: Scene, cam: Camera, fb: FrameBuffer): void {
    this.stats.stacks++;
    const m = inst.model;
    const v = m.voxel;
    const ca = Math.cos(inst.yaw);
    const sa = Math.sin(inst.yaw);
    const p = this.p;
    const W = fb.w;
    const H = fb.h;
    const color = fb.color;
    const depth = fb.depth;
    const ground = fb.ground;

    // How many pixels apart are consecutive layers on screen? Fill the gap
    // with sub-layers so stacks stay solid when viewed from low angles.
    let sub = 1;
    {
      const ok1 = cam.project(inst.x, inst.y, inst.z, p);
      const y1 = p.y;
      const d1 = p.d;
      const ok2 = cam.project(inst.x, inst.y, inst.z + v, p);
      if (ok1 && ok2) {
        // Near parts of the model are closer than the center: pad a bit.
        const pad = d1 / Math.max(cam.near, d1 - m.radius);
        sub = Math.min(16, Math.max(1, Math.ceil(Math.abs(p.y - y1) * pad * 1.15)));
      } else sub = 4;
    }

    // Fog by horizontal distance from the camera target.
    const fx = inst.x - cam.params.tx;
    const fy = inst.y - cam.params.ty;
    const fdist = Math.sqrt(fx * fx + fy * fy);
    const fog = Math.min(1, Math.max(0, (fdist - s.fogStart) / (s.fogEnd - s.fogStart)));
    if (fog >= 1) return;

    const opacity = inst.opacity ?? 1;
    const dither = opacity < 1;
    const thr = opacity * 16;

    const cx = cam.cx;
    const cy = cam.cy;
    const cz = cam.cz;
    const hw = m.w / 2;
    const hd = m.d / 2;
    const iv = 1 / v;
    // lx = A + t * B(ray), ly = C + t * D(ray)
    const ox = cx - inst.x;
    const oy = cy - inst.y;
    const A = (ox * ca + oy * sa) * iv + hw;
    const C = (-ox * sa + oy * ca) * iv + hd;

    for (let k = 0; k < m.h; k++) {
      const b = m.bounds[k];
      if (!b) continue;
      const layer = m.layers[k];
      const zBot = inst.z + k * v + v / sub;
      const zTop = inst.z + (k + 1) * v;
      const fromAbove = cz > zTop;

      // Screen bounding box of this layer's opaque texels, top and bottom
      // planes, clipped against the near plane.
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      for (let c = 0; c < 4; c++) {
        const lu = (c === 1 || c === 2 ? b.x1 : b.x0) - hw;
        const lv = (c >= 2 ? b.y1 : b.y0) - hd;
        qx[c] = inst.x + (lu * ca - lv * sa) * v;
        qy[c] = inst.y + (lu * sa + lv * ca) * v;
      }
      for (const zz of [zBot - v / sub, zTop]) {
        qz[0] = qz[1] = qz[2] = qz[3] = zz;
        if (!cam.polyBounds(qx, qy, qz, box)) continue;
        if (box[0] < bx0) bx0 = box[0];
        if (box[1] < by0) by0 = box[1];
        if (box[2] > bx1) bx1 = box[2];
        if (box[3] > by1) by1 = box[3];
      }
      if (bx0 === Infinity) continue;
      const x0 = Math.max(0, Math.floor(bx0));
      const y0 = Math.max(0, Math.floor(by0));
      const x1 = Math.min(W - 1, Math.floor(bx1));
      const y1 = Math.min(H - 1, Math.floor(by1));
      if (x0 > x1 || y0 > y1) continue;

      for (let py = y0; py <= y1; py++) {
        const rowX = cam.d0x + cam.dYx * py + cam.dXx * x0;
        const rowY = cam.d0y + cam.dYy * py + cam.dXy * x0;
        const dz = cam.d0z + cam.dYz * py;
        if (dz > -1e-6 && dz < 1e-6) continue;
        const idz = 1 / dz;
        // B and D are linear in px.
        let B = (rowX * ca + rowY * sa) * iv;
        let D = (-rowX * sa + rowY * ca) * iv;
        const dB = (cam.dXx * ca + cam.dXy * sa) * iv;
        const dD = (-cam.dXx * sa + cam.dXy * ca) * iv;
        let i = x0 + py * W;
        const bayerRow = (py & 3) * 4;
        for (let px = x0; px <= x1; px++, i++, B += dB, D += dD) {
          if (dither && BAYER[bayerRow + (px & 3)] >= thr) continue;
          const dcur = depth[i];
          // Cheap rejection: the ray's path through this layer's slab is a
          // straight segment in texel space. If both ends miss the opaque
          // bounds on the same side, no sub-layer can hit.
          if (sub > 1) {
            const ta = (zTop - cz) * idz;
            const tb = (zBot - cz) * idz;
            const ax = A + ta * B;
            const bx = A + tb * B;
            if ((ax < b.x0 && bx < b.x0) || (ax >= b.x1 && bx >= b.x1)) continue;
            const ay = C + ta * D;
            const by = C + tb * D;
            if ((ay < b.y0 && by < b.y0) || (ay >= b.y1 && by >= b.y1)) continue;
          }
          // Walk sub-layers nearest-first and keep the first opaque hit.
          for (let j = 0; j < sub; j++) {
            const zp = fromAbove ? zTop - (j * v) / sub : zBot + (j * v) / sub;
            const t = (zp - cz) * idz;
            if (t <= cam.near || t >= dcur) continue;
            const lx = A + t * B;
            const ly = C + t * D;
            if (lx < b.x0 || ly < b.y0 || lx >= b.x1 || ly >= b.y1) continue;
            let c = layer[(lx | 0) + (ly | 0) * m.w];
            if (!c) continue;
            if (fog > 0) c = mix(c, s.haze, fog);
            color[i] = c;
            depth[i] = t;
            ground[i] = 0;
            break;
          }
        }
      }
    }
  }

  private drawBalls(s: Scene, cam: Camera, fb: FrameBuffer): void {
    const p = this.p;
    for (const b of s.balls) {
      if (!cam.project(b.x, b.y, b.z, p)) continue;
      const rp = Math.max(0.5, b.r * cam.scaleAt(p.d));
      const x0 = Math.max(0, Math.floor(p.x - rp));
      const x1 = Math.min(fb.w - 1, Math.floor(p.x + rp));
      const y0 = Math.max(0, Math.floor(p.y - rp));
      const y1 = Math.min(fb.h - 1, Math.floor(p.y + rp));
      const r2 = rp * rp;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const dx = x + 0.5 - p.x;
          const dy = y + 0.5 - p.y;
          const q = dx * dx + dy * dy;
          if (rp > 1 && q > r2) continue;
          const i = x + y * fb.w;
          if (p.d >= fb.depth[i]) continue;
          // Highlight up-left, shade down-right.
          const lit = -dx - dy;
          fb.color[i] = lit > rp * 0.6 ? b.shine : lit < -rp * 0.5 ? shade(b.color, 0.8) : b.color;
          fb.depth[i] = p.d;
          fb.ground[i] = 0;
        }
    }
  }
}
