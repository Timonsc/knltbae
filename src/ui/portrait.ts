import { type Color, hex } from "../engine/color.ts";
import type { Mood } from "../data/lines.ts";

// The club's resident tennis bae: a procedurally drawn 64x96 anime-style
// portrait (head to thighs) with idle bob, blinking, swaying hair, talking
// mouth and moods. Each body part is drawn on its own layer and outlined
// before compositing, so overlapping parts keep crisp ink edges.

export const W = 64;
export const H = 96;
const C = {
  ink: hex("#2b1d3a"),
  skin: hex("#ffdcc6"),
  skin2: hex("#f2b79c"),
  skin3: hex("#e09a82"),
  blush: hex("#ff9db5"),
  blush2: hex("#ff7f9f"),
  hair: hex("#3b2f6e"),
  hairHi: hex("#7d6fd0"),
  hairDk: hex("#261d4c"),
  iris0: hex("#3d1a5e"),
  iris1: hex("#8a3fb4"),
  iris2: hex("#e47ad6"),
  white: hex("#ffffff"),
  top: hex("#ffffff"),
  top2: hex("#e3e6f5"),
  top3: hex("#c9cde6"),
  trim: hex("#ff5fa2"),
  skirt: hex("#ff74b0"),
  skirt2: hex("#e0528f"),
  skirt3: hex("#ffa6cf"),
  teal: hex("#2ec4b6"),
  lip: hex("#e0506f"),
  mouth: hex("#8a2042"),
  tongue: hex("#ff8fa6"),
  lash: hex("#8a5070"),
  frame: hex("#ff9f1c"),
  frameDk: hex("#d9800f"),
  strings: hex("#fff6d8"),
  stringsGap: hex("#bfe6ff"),
  grip: hex("#3a2a6a"),
  flower: hex("#ff3d6e"),
  flower2: hex("#d92653"),
  gold: hex("#ffd23f"),
};

class Pix {
  d = new Uint32Array(W * H);
  set(x: number, y: number, c: Color): void {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < W && y < H) this.d[x + y * W] = c;
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: Color): void {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Color | ((x: number, y: number) => Color | 0)): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy > 1) continue;
        const v = typeof c === "number" ? c : c(x, y);
        if (v) this.set(x, y, v);
      }
  }
  ring(cx: number, cy: number, rx: number, ry: number, th: number, c: Color): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= 1 && d >= 1 - th / Math.min(rx, ry)) this.set(x, y, c);
      }
  }
  // Filled span per row: `span(y)` returns [left, right] (inclusive) or null.
  rows(y0: number, y1: number, span: (y: number) => [number, number] | null, c: Color | ((x: number, y: number) => Color | 0)): void {
    for (let y = y0; y <= y1; y++) {
      const s = span(y);
      if (!s) continue;
      for (let x = Math.round(s[0]); x <= Math.round(s[1]); x++) {
        const v = typeof c === "number" ? c : c(x, y);
        if (v) this.set(x, y, v);
      }
    }
  }
  // Tapered stroke from radius r0 to r1.
  stroke(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, c: Color | ((x: number, y: number) => Color | 0)): void {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = r0 + (r1 - r0) * t;
      this.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, c);
    }
  }
  outline(c: Color): this {
    const src = this.d.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (src[x + y * W]) continue;
        const n =
          (x > 0 && src[x - 1 + y * W]) ||
          (x < W - 1 && src[x + 1 + y * W]) ||
          (y > 0 && src[x + (y - 1) * W]) ||
          (y < H - 1 && src[x + (y + 1) * W]);
        if (n) this.d[x + y * W] = c;
      }
    return this;
  }
  over(top: Pix): void {
    for (let i = 0; i < top.d.length; i++) if (top.d[i]) this.d[i] = top.d[i];
  }
}

export interface Pose {
  mood: Mood;
  blink: boolean;
  talk: boolean;
  sway: number; // -1..1 hair sway
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function hairBack(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway;
  // Long hair falling behind the shoulders, the tips swaying.
  g.ellipse(32, 22, 15.5, 15, C.hair);
  g.rows(22, 66, (y) => {
    const t = (y - 22) / 44;
    const drift = sw * t * t * 2.5;
    return [lerp(16.5, 14, Math.sin(t * Math.PI * 0.8)) + drift - 1, lerp(47.5, 50, Math.sin(t * Math.PI * 0.8)) + drift + 1];
  }, (x, y) => {
    // Pointed tips at the bottom.
    if (y > 58 && (x * 7) % 9 < (y - 58) * 1.3) return 0;
    return (x + Math.floor(y / 6)) % 7 === 0 ? C.hairDk : C.hair;
  });
  return g.outline(C.ink);
}

function racket(): Pix {
  const g = new Pix();
  g.stroke(52.5, 28, 51.5, 33, 0.9, 0.9, C.frame); // throat
  g.stroke(51.5, 33, 50, 41, 1, 1, (x, y) => ((x + y) % 3 === 0 ? C.top3 : C.white)); // taped grip
  g.ellipse(54, 17, 7.5, 9.5, (x, y) => (x % 2 === 0 || y % 2 === 0 ? C.strings : C.stringsGap));
  g.ring(54, 17, 7.5, 9.5, 1.5, C.frame);
  g.ring(54, 17, 7.5, 9.5, 0.6, C.frameDk);
  return g.outline(C.ink);
}

function body(): Pix {
  const g = new Pix();
  // Neck, collarbones and rounded shoulders.
  g.rect(28, 31, 36, 42, C.skin);
  g.rect(28, 31, 29, 40, C.skin2);
  g.rows(39, 49, (y) => {
    const t = Math.min(1, (y - 39) / 6);
    return [lerp(26, 17, Math.sqrt(t)), lerp(38, 47, Math.sqrt(t))];
  }, (x) => (x < 21 ? C.skin2 : C.skin));
  g.rect(25, 43, 28, 43, C.skin2);
  g.rect(36, 43, 39, 43, C.skin2);
  // Hourglass: ribcage, waist, then the skirt takes over at the hips.
  const torso = (y: number): [number, number] => {
    if (y < 56) return [20, 44];
    if (y < 62) return [lerp(20, 24, (y - 56) / 6), lerp(44, 40, (y - 56) / 6)];
    return [24, 40];
  };
  const topCol = (x: number, y: number): Color => (y >= 64 ? C.trim : x < 22 ? C.top2 : C.top);
  g.rows(48, 66, torso, topCol);
  // Bust: two rounded shapes under the fitted top, shaded underneath.
  for (const cx of [25, 39]) {
    const side = cx < 32 ? -1 : 1;
    g.ellipse(cx, 52, 7.6, 6.6, (x, y) => {
      const dx = (x + 0.5 - cx) / 7.6;
      const dy = (y + 0.5 - 52) / 6.6;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (dy > 0.35 && r > 0.72) return C.top3;
      if (dy > 0.1 && r > 0.6) return C.top2;
      if (dy < -0.3 && dx * side > 0.1 && r > 0.45 && r < 0.75) return C.white;
      return x < 22 ? C.top2 : C.top;
    });
  }
  // Sweetheart neckline with pink trim, dipping between the curves.
  for (let x = 18; x <= 46; x++) {
    const u = Math.abs(x - 32);
    const edge = u <= 1 ? 48 : Math.round(46 - Math.sin(((u - 1) / 13) * Math.PI) * 1.6);
    for (let y = 44; y < edge; y++) if (g.d[x + y * W]) g.set(x, y, C.skin);
    g.set(x, edge, C.trim);
  }
  g.rect(32, 49, 32, 50, C.top3);
  // Straps over the shoulders.
  g.rows(40, 45, () => [23, 25], C.trim);
  g.rows(40, 45, () => [39, 41], C.trim);
  // Waist shading and a tiny ball logo.
  g.rect(24, 60, 24, 63, C.top2);
  g.rect(40, 60, 40, 63, C.top2);
  g.rect(40, 57, 41, 58, hex("#d8f53c"));
  // Pleated skirt flaring out over the hips.
  g.rows(66, 83, (y) => {
    const t = (y - 66) / 17;
    const hip = Math.sin(Math.min(1, t * 1.6) * Math.PI / 2);
    return [lerp(23, 15, hip) - t * 3, lerp(41, 49, hip) + t * 3];
  }, (x, y) => {
    if (y <= 67) return C.skirt2; // waistband
    const u = (x - 32) / (6 + (y - 66) * 0.6);
    const k = Math.floor(u * 3 + 100);
    if (y === 83 && k % 2) return 0;
    return k % 2 ? C.skirt : k % 4 === 0 ? C.skirt3 : C.skirt2;
  });
  // Thighs.
  for (const [x0, x1, sh] of [[20, 30.5, 29], [33.5, 44, 34]] as const) {
    g.rows(84, 95, (y) => [x0 + (y - 84) * 0.15, x1 - (y - 84) * 0.1], (x) => (Math.abs(x - sh) < 1 ? C.skin2 : C.skin));
  }
  return g.outline(C.ink);
}

function leftArm(): Pix {
  // Hand on the hip, elbow out.
  const g = new Pix();
  g.stroke(18, 45, 10.5, 57, 2.9, 2.5, C.skin);
  g.stroke(10.5, 57, 19, 66, 2.4, 2.1, C.skin);
  g.stroke(10.5, 59, 17, 66, 1, 0.8, C.skin2);
  g.stroke(15.5, 62.5, 16.8, 63.7, 2.4, 2.4, C.teal); // wristband
  g.ellipse(20.5, 67, 2.7, 2.4, C.skin);
  return g.outline(C.ink);
}

function rightArm(): Pix {
  // Bent up, hand at the shoulder holding the racket.
  const g = new Pix();
  g.stroke(46.5, 45, 55, 55, 2.9, 2.5, C.skin);
  g.stroke(55, 55, 50.5, 43, 2.4, 2.2, C.skin);
  g.stroke(56, 54, 52, 45, 0.8, 0.8, C.skin2);
  g.stroke(52.6, 48.8, 52, 47.2, 2.5, 2.5, C.teal);
  g.ellipse(50, 41.5, 2.6, 2.6, C.skin);
  g.rect(48, 40, 51, 40, C.skin2); // fingers over the grip
  return g.outline(C.ink);
}

function head(): Pix {
  const g = new Pix();
  g.rows(10, 36, (y) => {
    let hw: number;
    if (y <= 26) hw = 10.6 * Math.sqrt(Math.max(0, 1 - ((y - 23) / 13) ** 2));
    else hw = lerp(10.2, 2, ((y - 26) / 10) ** 1.25);
    return [32 - hw, 31 + hw];
  }, (x, y) => (y > 31 && x < 29 ? C.skin2 : C.skin));
  return g.outline(C.ink);
}

function hairFront(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway * 0.5;
  // Crown.
  g.ellipse(32, 19, 13.8, 11.5, (_x, y) => (y <= 18 ? C.hair : 0));
  // Bangs: pointed strands of varying length.
  const len = [3, 5, 2, 6, 4, 2, 5, 3, 6, 2, 4, 5, 2, 6, 3, 4, 2, 5, 3, 4, 2, 3, 5, 2];
  for (let x = 20; x <= 43; x++) {
    const l = len[x - 20];
    for (let y = 17; y < 17 + l; y++) {
      const tip = y === 17 + l - 1;
      if (tip && (x + l) % 2) continue;
      g.set(x, y, x % 4 === 0 ? C.hairDk : C.hair);
    }
  }
  // Side locks framing the face down to the chest.
  g.rows(14, 47, (y) => {
    const t = (y - 14) / 33;
    return [lerp(18, 20.5, t) + sw * t, lerp(23.5, 21.5, t) + sw * t];
  }, (x, y) => (x === 20 && y < 24 ? C.hairHi : x === Math.round(22 - (y - 14) / 33) && y > 26 ? C.hairDk : C.hair));
  g.rows(14, 47, (y) => {
    const t = (y - 14) / 33;
    return [lerp(40.5, 42.5, t) + sw * t, lerp(46, 43.5, t) + sw * t];
  }, (x, y) => (x === Math.round(44 - (y - 14) / 33) ? C.hairDk : C.hair));
  // Glossy highlight band.
  for (let x = 23; x <= 41; x++) {
    if (x % 5 === 2) continue;
    const y = 11 + Math.round(((x - 32) / 9) ** 2 * 2);
    g.set(x, y, C.hairHi);
    if (x % 3 === 0) g.set(x, y + 1, C.hairHi);
  }
  return g.outline(C.ink);
}

function flower(): Pix {
  const g = new Pix();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    g.ellipse(19 + Math.cos(a) * 2.6, 12 + Math.sin(a) * 2.6, 2.1, 2.1, i % 2 ? C.flower2 : C.flower);
  }
  g.ellipse(19, 12, 1.2, 1.2, C.gold);
  return g.outline(C.ink);
}

function face(g: Pix, p: Pose): void {
  const eye = (x0: number, right: boolean, closed: boolean) => {
    const out = right ? x0 + 6 : x0; // outer corner
    if (closed) {
      if (p.mood === "wink" && right) {
        // Happy "^" wink.
        g.set(x0, 26, C.ink);
        g.set(x0 + 1, 25, C.ink);
        g.rect(x0 + 2, 24, x0 + 4, 24, C.ink);
        g.set(x0 + 5, 25, C.ink);
        g.set(x0 + 6, 26, C.ink);
      } else {
        g.rect(x0, 26, x0 + 6, 26, C.ink);
        g.set(out + (right ? 1 : -1), 25, C.ink);
        g.rect(x0 + 2, 27, x0 + 4, 27, C.lash);
      }
      return;
    }
    const wow = p.mood === "wow";
    // Sclera.
    g.rect(x0 + 1, 22, x0 + 5, 27, C.white);
    // Iris with a dark-to-bright gradient, pupil and highlights.
    const cx = x0 + 3.5;
    const cy = 25;
    g.ellipse(cx, cy, wow ? 2.3 : 2.7, wow ? 3 : 3.4, (_x, y) => (y <= 23 ? C.iris0 : y <= 25 ? C.iris1 : C.iris2));
    g.ellipse(cx, cy - 0.3, wow ? 0.8 : 1.2, wow ? 1 : 1.5, C.iris0);
    g.rect(x0 + 2, 23, x0 + 2, 24, C.white);
    g.set(x0 + 4, 27, C.white);
    // Thick upper lash line with a flick at the outer corner.
    g.rect(x0, 21, x0 + 6, 21, C.ink);
    g.rect(x0 + 1, 22, x0 + 5, 22, p.mood === "sad" ? C.ink : C.iris0);
    g.set(out, 22, C.ink);
    g.set(out + (right ? 1 : -1), 20, C.ink);
    g.set(out + (right ? 1 : -1), 21, C.ink);
    // Lower lash.
    g.rect(x0 + 2, 28, x0 + 4, 28, C.lash);
    g.set(out, 27, C.lash);
  };
  eye(23, false, p.blink);
  eye(35, true, p.blink || p.mood === "wink");
  // Brows (drawn over the bangs, anime style).
  const by = p.mood === "wow" ? 17 : 19;
  if (p.mood === "sad") {
    g.rect(24, 19, 26, 19, C.hairDk);
    g.rect(27, 18, 28, 18, C.hairDk);
    g.rect(36, 18, 37, 18, C.hairDk);
    g.rect(38, 19, 40, 19, C.hairDk);
  } else {
    g.rect(24, by, 28, by, C.hairDk);
    g.rect(36, by, 40, by, C.hairDk);
    g.set(23, by + 1, C.hairDk);
    g.set(41, by + 1, C.hairDk);
  }
  // Nose and blush.
  g.set(32, 29, C.skin3);
  g.set(33, 30, C.skin2);
  g.rect(22, 29, 26, 30, C.blush);
  g.rect(38, 29, 42, 30, C.blush);
  for (const x of [23, 25, 39, 41]) g.set(x, 29, C.blush2);
  // Mouth.
  if (p.mood === "wow") {
    g.rect(31, 32, 33, 34, C.mouth);
    g.rect(31, 34, 33, 34, C.tongue);
  } else if (p.talk) {
    g.rect(30, 32, 34, 33, C.mouth);
    g.rect(31, 33, 33, 33, C.tongue);
    g.rect(31, 31, 33, 31, C.lip);
  } else if (p.mood === "sad") {
    g.rect(31, 32, 33, 32, C.lip);
    g.set(30, 33, C.lip);
    g.set(34, 33, C.lip);
  } else {
    g.set(30, 32, C.lip);
    g.rect(31, 33, 33, 33, C.lip);
    g.set(34, 32, C.lip);
  }
}

export function drawBae(p: Pose): Uint32Array {
  const g = hairBack(p);
  g.over(racket());
  g.over(body());
  g.over(leftArm());
  g.over(head());
  g.over(hairFront(p));
  g.over(rightArm());
  g.over(flower());
  face(g, p);
  return g.d;
}
