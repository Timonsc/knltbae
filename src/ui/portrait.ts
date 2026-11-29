import { type Color, hex } from "../engine/color.ts";
import type { Mood } from "../data/lines.ts";

// The club's resident tennis bae, a glamorous island mom: a procedurally
// drawn 64x96 anime-style portrait (head to thighs) with idle bob, blinking, swaying hair, talking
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
  hair: hex("#6a3328"),
  hairHi: hex("#b8674a"),
  hairDk: hex("#45201c"),
  iris0: hex("#4a2410"),
  iris1: hex("#a8561e"),
  iris2: hex("#f0a640"),
  white: hex("#ffffff"),
  top: hex("#ffffff"),
  top2: hex("#e3e6f5"),
  top3: hex("#c9cde6"),
  trim: hex("#ff6b5e"),
  skirt: hex("#ff7f6e"),
  skirt2: hex("#e05a4e"),
  skirt3: hex("#ffaa9c"),
  teal: hex("#2ec4b6"),
  lip: hex("#c92f4c"),
  mouth: hex("#8a2042"),
  tongue: hex("#ff8fa6"),
  lash: hex("#7a4038"),
  frame: hex("#ff9f1c"),
  frameDk: hex("#d9800f"),
  strings: hex("#fff6d8"),
  stringsGap: hex("#bfe6ff"),
  grip: hex("#3a2a6a"),
  flower: hex("#ff3d6e"),
  flower2: hex("#d92653"),
  gold: hex("#ffd23f"),
  goldDk: hex("#c99a1c"),
  lens: hex("#2a3a4a"),
  lensHi: hex("#6fa8c8"),
  mole: hex("#6a3a30"),
  lip2: hex("#e85a74"),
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
  for (const cx of [24.8, 39.2]) {
    const side = cx < 32 ? -1 : 1;
    g.ellipse(cx, 52.5, 8, 7, (x, y) => {
      const dx = (x + 0.5 - cx) / 8;
      const dy = (y + 0.5 - 52.5) / 7;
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
    return [lerp(23, 14, hip) - t * 3, lerp(41, 50, hip) + t * 3];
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
  // Side-swept bangs: parted on the left, sweeping down past the right eye.
  for (let x = 19; x <= 45; x++) {
    const l = x < 26 ? 3 + (26 - x) * 0.5 : 1 + (x - 26) * 0.36;
    for (let y = 16; y < 17 + l; y++) {
      const tip = y >= 16 + l - 0.5;
      if (tip && x % 2) continue;
      const strand = Math.round((x - 26) * 0.6 + (y - 16)) % 5 === 0;
      g.set(x, y, strand ? C.hairDk : C.hair);
    }
  }
  // Right lock framing the face.
  g.rows(16, 40, (y) => {
    const t = (y - 16) / 24;
    return [lerp(41, 42.5, t) + sw * t, lerp(46.5, 44, t) + sw * t];
  }, (x) => (x === 44 ? C.hairDk : C.hair));
  // Long ponytail draped over the left shoulder and down the front.
  const pts: [number, number, number][] = [
    [21, 22, 3.4],
    [19 + sw * 0.5, 34, 3.6],
    [20 + sw, 46, 3.4],
    [22 + sw * 1.5, 57, 2.6],
    [21 + sw * 2, 64, 1.2],
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0, r0] = pts[i];
    const [x1, y1, r1] = pts[i + 1];
    g.stroke(x0, y0, x1, y1, r0, r1, C.hair);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    g.stroke(x0 - 1, y0 + 2, x1 - 1, y1, 0.5, 0.5, C.hairHi);
    g.stroke(x0 + 1.5, y0 + 2, x1 + 1, y1, 0.5, 0.5, C.hairDk);
  }
  // Glossy highlight band.
  for (let x = 23; x <= 41; x++) {
    if (x % 5 === 2) continue;
    const y = 12 + Math.round(((x - 32) / 9) ** 2 * 2);
    g.set(x, y, C.hairHi);
    if (x % 3 === 0) g.set(x, y + 1, C.hairHi);
  }
  return g.outline(C.ink);
}

function sunglasses(): Pix {
  // Pushed up on top of her head.
  const g = new Pix();
  for (const cx of [26.5, 37.5]) {
    g.ellipse(cx, 9.5, 4, 2.4, (x, y) => (x === Math.round(cx) - 2 && y === 9 ? C.lensHi : C.lens));
  }
  g.rect(30, 9, 34, 9, C.gold);
  return g.outline(C.ink);
}

function flower(): Pix {
  const g = new Pix();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
    g.ellipse(46 + Math.cos(a) * 2.4, 13 + Math.sin(a) * 2.4, 2, 2, i % 2 ? C.flower2 : C.flower);
  }
  g.ellipse(46, 13, 1.1, 1.1, C.gold);
  return g.outline(C.ink);
}

function face(g: Pix, p: Pose): void {
  const eye = (x0: number, right: boolean, closed: boolean) => {
    const out = right ? x0 + 6 : x0; // outer corner
    const o = right ? 1 : -1;
    if (closed) {
      if (p.mood === "wink" && right) {
        // Playful "^" wink.
        g.set(x0, 26, C.ink);
        g.set(x0 + 1, 25, C.ink);
        g.rect(x0 + 2, 24, x0 + 4, 24, C.ink);
        g.set(x0 + 5, 25, C.ink);
        g.set(x0 + 6, 26, C.ink);
        g.set(out + o, 25, C.ink);
      } else {
        // Closed lids curve down with long lashes.
        g.rect(x0 + 1, 26, x0 + 5, 26, C.ink);
        g.set(x0, 25, C.ink);
        g.set(x0 + 6, 25, C.ink);
        g.set(out + o, 24, C.ink);
        g.rect(x0 + 2, 27, x0 + 4, 27, C.lash);
      }
      return;
    }
    const wow = p.mood === "wow";
    // Heavy, relaxed upper lid unless she's surprised.
    const lid = wow ? 21 : 23;
    g.rect(x0 + 1, lid, x0 + 5, 27, C.white);
    const cx = x0 + 3.5;
    g.ellipse(cx, 25.2, wow ? 2.3 : 2.6, wow ? 3 : 3.2, (_x, y) => (y < lid ? 0 : y <= lid + 1 ? C.iris0 : y <= 25 ? C.iris1 : C.iris2));
    g.ellipse(cx, 25, wow ? 0.8 : 1.1, wow ? 1 : 1.3, (_x, y) => (y < lid ? 0 : C.iris0));
    g.set(x0 + 2, lid + 1, C.white);
    // Thick lid line, lashes sweeping out at the corner.
    g.rect(x0, lid - 1, x0 + 6, lid - 1, C.ink);
    g.rect(x0 + 1, lid, x0 + 5, lid, p.mood === "sad" ? C.ink : C.iris0);
    g.set(out, lid, C.ink);
    g.set(out + o, lid - 2, C.ink);
    g.set(out + o, lid - 1, C.ink);
    g.set(out + 2 * o, lid - 3, C.ink);
    // Lower lash.
    g.rect(x0 + 2, 28, x0 + 4, 28, C.lash);
    g.set(out, 27, C.lash);
  };
  eye(23, false, p.blink);
  eye(35, true, p.blink || p.mood === "wink");
  // Elegant thin brows.
  const by = p.mood === "wow" ? 17 : 19;
  if (p.mood === "sad") {
    g.rect(24, 19, 26, 19, C.hairDk);
    g.rect(27, 18, 28, 18, C.hairDk);
    g.rect(36, 18, 37, 18, C.hairDk);
    g.rect(38, 19, 40, 19, C.hairDk);
  } else {
    g.rect(25, by, 28, by, C.hairDk);
    g.rect(36, by, 39, by, C.hairDk);
    g.set(24, by + 1, C.hairDk);
    g.set(40, by + 1, C.hairDk);
  }
  // Nose, soft blush and a beauty mark.
  g.set(32, 29, C.skin3);
  g.set(33, 30, C.skin2);
  g.rect(23, 29, 26, 29, C.blush);
  g.rect(38, 29, 41, 29, C.blush);
  g.set(40, 31, C.mole);
  // Gold hoop earring peeking out on the right.
  g.set(43, 31, C.gold);
  g.rect(42, 32, 42, 33, C.gold);
  g.rect(44, 32, 44, 33, C.goldDk);
  g.set(43, 34, C.goldDk);
  // Full, glossy lips.
  if (p.mood === "wow") {
    g.rect(31, 32, 33, 34, C.mouth);
    g.rect(31, 34, 33, 34, C.tongue);
    g.rect(31, 31, 33, 31, C.lip);
    g.rect(31, 35, 33, 35, C.lip);
  } else if (p.talk) {
    g.rect(30, 31, 34, 31, C.lip);
    g.rect(30, 32, 34, 33, C.mouth);
    g.rect(31, 33, 33, 33, C.tongue);
    g.rect(31, 34, 33, 34, C.lip);
  } else if (p.mood === "sad") {
    g.rect(31, 32, 33, 32, C.lip);
    g.set(30, 33, C.lip);
    g.set(34, 33, C.lip);
    g.rect(31, 33, 33, 33, C.lip2);
  } else {
    // A knowing smile.
    g.set(29, 31, C.lip);
    g.rect(30, 32, 34, 32, C.lip);
    g.set(35, 31, C.lip);
    g.rect(31, 33, 33, 33, C.lip2);
  }
}

export function drawBae(p: Pose): Uint32Array {
  const g = hairBack(p);
  g.over(racket());
  g.over(body());
  g.over(leftArm());
  g.over(head());
  g.over(hairFront(p));
  g.over(sunglasses());
  g.over(rightArm());
  g.over(flower());
  face(g, p);
  return g.d;
}
