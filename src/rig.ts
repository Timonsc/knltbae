import type { CameraParams } from "./engine/camera.ts";

// One continuous "zoom" parameter s drives the whole view:
//   s = 0  top-down club overview
//   s = 1  isometric
//   s = 2  third-person, low and close
// Every camera parameter is a smooth function of s (plus target, yaw and
// lens shift), so zooming or flying between views never cuts.

const TOP = { pitch: rad(80), fov: rad(24) };
const ISO = { pitch: rad(36), fov: rad(28), yaw: rad(45) };
export const THIRD = { pitch: rad(14), fov: rad(64) };

export interface RigState {
  tx: number;
  ty: number;
  s: number;
  yaw3: number; // yaw used in third person
  vh3: number; // view half-height in third person
  tz3: number; // target height in third person
  pitch3: number; // pitch used in third person
  shiftX: number;
  shiftY: number;
}

interface Tween {
  from: RigState;
  to: RigState;
  t: number;
  duration: number;
  hop: number;
  done?: () => void;
}

export class Rig {
  state: RigState;
  goal: RigState;
  private tween: Tween | null = null;
  bounds = { x0: 0, y0: 0, x1: 128, y1: 128 };
  overviewHalf = 64; // view half-height that fits the club at s = 0
  aspect = 1; // viewport width / height

  constructor(initial: RigState) {
    this.state = { ...initial };
    this.goal = { ...initial };
  }

  // Animate to a state over `duration` seconds. When both ends are close-up
  // views far apart, the path "hops" up towards isometric in the middle.
  flyTo(to: Partial<RigState>, duration = 1.7, done?: () => void): void {
    const target = { ...this.goal, ...to };
    if (this.state.s <= 1) {
      target.yaw3 = ISO.yaw + wrapAngle(target.yaw3 - ISO.yaw);
      this.state.yaw3 = target.yaw3;
    } else {
      target.yaw3 = this.state.yaw3 + wrapAngle(target.yaw3 - this.state.yaw3);
    }
    const dist = Math.hypot(target.tx - this.state.tx, target.ty - this.state.ty);
    const low = Math.min(this.state.s, target.s);
    const hop = low > 1.2 ? Math.min(0.9, dist / 50) * (low - 1) : 0;
    this.tween = { from: { ...this.state }, to: target, t: 0, duration, hop, done };
    this.goal = { ...target };
  }

  // Direct manipulation (drag, pinch, wheel) adjusts the goal.
  nudge(f: (g: RigState) => void): void {
    if (this.tween) {
      this.goal = { ...this.state };
      this.tween = null;
    }
    f(this.goal);
    this.goal.s = clamp(this.goal.s, 0, 2);
    this.goal.tx = clamp(this.goal.tx, this.bounds.x0, this.bounds.x1);
    this.goal.ty = clamp(this.goal.ty, this.bounds.y0, this.bounds.y1);
  }

  update(dt: number): void {
    const tw = this.tween;
    if (tw) {
      tw.t += dt;
      const u = Math.min(1, tw.t / tw.duration);
      const e = easeInOut(u);
      const a = tw.from;
      const b = tw.to;
      const st = this.state;
      for (const k of Object.keys(a) as (keyof RigState)[]) st[k] = lerp(a[k], b[k], e);
      st.s -= tw.hop * Math.sin(Math.PI * e);
      if (u >= 1) {
        this.tween = null;
        this.goal = { ...b };
        tw.done?.();
      }
      return;
    }
    const k = 1 - Math.exp(-dt * 9);
    const st = this.state;
    const g = this.goal;
    if (st.s <= 1 && g.s <= 1) {
      const shift = ISO.yaw + wrapAngle(g.yaw3 - ISO.yaw) - g.yaw3;
      g.yaw3 += shift;
      st.yaw3 += shift;
    }
    for (const key of Object.keys(g) as (keyof RigState)[]) st[key] += (g[key] - st[key]) * k;
  }

  params(): CameraParams {
    const st = this.state;
    const s = clamp(st.s, 0, 2);
    let pitch: number;
    let fov: number;
    let yaw: number;
    let viewHalf: number;
    let tz: number;
    const isoHalf = this.overviewHalf * 0.5;
    if (s <= 1) {
      const e = smooth(s);
      pitch = lerp(TOP.pitch, ISO.pitch, e);
      fov = lerp(TOP.fov, ISO.fov, e);
      yaw = lerp(0, ISO.yaw, e);
      viewHalf = Math.exp(lerp(Math.log(this.overviewHalf), Math.log(isoHalf), e));
      tz = 0;
    } else {
      const e = smooth(s - 1);
      pitch = lerp(ISO.pitch, st.pitch3, e);
      fov = lerp(ISO.fov, THIRD.fov, e);
      yaw = lerp(ISO.yaw, st.yaw3, e);
      // vh3 is tuned for landscape; narrow screens widen it to keep the scene in frame.
      const vh = st.vh3 * Math.max(1, 0.85 / this.aspect);
      viewHalf = Math.exp(lerp(Math.log(isoHalf), Math.log(vh), e));
      tz = lerp(0, st.tz3, e);
    }
    return { tx: st.tx, ty: st.ty, tz, yaw, pitch, fov, viewHalf, shiftX: st.shiftX, shiftY: st.shiftY };
  }
}

function rad(d: number): number {
  return (d * Math.PI) / 180;
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
function clamp(v: number, a: number, b: number): number {
  return v < a ? a : v > b ? b : v;
}
function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
