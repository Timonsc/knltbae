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
  // Camera at the start: flights interpolate camera parameters directly, so
  // they take the straight path instead of detouring through the s keyframes
  // (e.g. top -> iso yaw 45 deg -> back to a zone's yaw 0).
  cam: CameraParams;
  t: number;
  duration: number;
  hop: number;
  done?: () => void;
}

// Camera fields blended by tweens and by the interruption carry-over.
const FIELDS = ["tx", "ty", "tz", "yaw", "pitch", "fov", "viewHalf", "shiftX", "shiftY"] as const;

export class Rig {
  state: RigState;
  goal: RigState;
  private tween: Tween | null = null;
  private cam: CameraParams | null = null; // camera of the current tween frame
  // Offset from params(state) left by an interrupted tween; decays to zero.
  private carry: CameraParams | null = null;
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
    this.tween = { from: { ...this.state }, to: target, cam: this.params(), t: 0, duration, hop, done };
    this.carry = null;
    this.goal = { ...target };
  }

  // Direct manipulation (drag, pinch, wheel) adjusts the goal.
  nudge(f: (g: RigState) => void): void {
    if (this.tween) {
      // Hand over from the tween camera to the state-driven one without a cut.
      const now = this.params();
      this.tween = null;
      this.cam = null;
      const base = this.params();
      const carry = { ...now };
      for (const k of FIELDS) carry[k] = k === "yaw" ? wrapAngle(now.yaw - base.yaw) : k === "viewHalf" ? Math.log(now.viewHalf / base.viewHalf) : now[k] - base[k];
      this.carry = carry;
      this.goal = { ...this.state };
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
      const hop = tw.hop * Math.sin(Math.PI * e);
      st.s -= hop;
      // Straight blend between the start camera and the target camera...
      const c0 = tw.cam;
      const c1 = this.paramsOf(b);
      const cam = { ...c0 };
      for (const k of FIELDS) {
        if (k === "yaw") cam.yaw = c0.yaw + wrapAngle(c1.yaw - c0.yaw) * e;
        else if (k === "viewHalf") cam.viewHalf = Math.exp(lerp(Math.log(c0.viewHalf), Math.log(c1.viewHalf), e));
        else cam[k] = lerp(c0[k], c1[k], e);
      }
      // ...lifted towards a wider view mid-flight for long close-up hops.
      if (hop > 0) {
        const lift = this.paramsOf({ ...st, s: lerp(a.s, b.s, e) - tw.hop });
        const w = Math.sin(Math.PI * e);
        cam.pitch = lerp(cam.pitch, lift.pitch, w);
        cam.fov = lerp(cam.fov, lift.fov, w);
        cam.tz = lerp(cam.tz, lift.tz, w);
        cam.viewHalf = Math.exp(lerp(Math.log(cam.viewHalf), Math.log(lift.viewHalf), w));
      }
      this.cam = cam;
      if (u >= 1) {
        this.tween = null;
        this.cam = null;
        this.goal = { ...b };
        tw.done?.();
      }
      return;
    }
    if (this.carry) {
      const f = Math.exp(-dt * 6);
      let left = 0;
      for (const k of FIELDS) {
        this.carry[k] *= f;
        left += Math.abs(this.carry[k]);
      }
      if (left < 1e-4) this.carry = null;
    }
    const k = 1 - Math.exp(-dt * 9);
    const st = this.state;
    const g = this.goal;
    if (st.s <= 1 && g.s <= 1) {
      // yaw3 is invisible at s <= 1; reset it so zooming back in turns
      // straight to iso yaw instead of swinging back to the last zone's yaw.
      g.yaw3 = ISO.yaw;
      st.yaw3 = ISO.yaw;
    }
    for (const key of Object.keys(g) as (keyof RigState)[]) st[key] += (g[key] - st[key]) * k;
  }

  params(): CameraParams {
    if (this.cam) return this.cam;
    const p = this.paramsOf(this.state);
    const c = this.carry;
    if (c) {
      for (const k of FIELDS) p[k] = k === "viewHalf" ? p.viewHalf * Math.exp(c.viewHalf) : p[k] + c[k];
    }
    return p;
  }

  private paramsOf(st: RigState): CameraParams {
    const s = clamp(st.s, 0, 2);
    let pitch: number;
    let fov: number;
    let yaw: number;
    let viewHalf: number;
    let tz: number;
    const isoHalf = this.overviewHalf * 0.5;
    // vh3 is tuned for landscape; narrow screens widen it to keep the scene in frame.
    const vh = st.vh3 * Math.max(1, 0.85 / this.aspect);
    // Monotone curves through the top / iso / third keyframes keep moving
    // through s = 1 instead of stopping there (zooming felt sticky at iso).
    pitch = curve(TOP.pitch, ISO.pitch, st.pitch3, s);
    fov = curve(TOP.fov, ISO.fov, THIRD.fov, s);
    viewHalf = Math.exp(curve(Math.log(this.overviewHalf), Math.log(isoHalf), Math.log(vh), s));
    tz = curve(0, 0, st.tz3, s);
    // Yaw stays piecewise: its s <= 1 half must not depend on yaw3.
    yaw = s <= 1 ? lerp(0, ISO.yaw, smooth(s)) : lerp(ISO.yaw, st.yaw3, smooth(s - 1));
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
// Monotone cubic Hermite through (0, a), (1, b), (2, c): flat at both ends,
// Fritsch-Carlson tangent at the middle so it never overshoots.
function curve(a: number, b: number, c: number, s: number): number {
  const d0 = b - a;
  const d1 = c - b;
  const m = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
  const [p0, p1, m0, m1, t] = s <= 1 ? [a, b, 0, m, s] : [b, c, m, 0, s - 1];
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
}
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
