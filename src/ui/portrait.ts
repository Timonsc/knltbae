import { type Color, hex } from "../engine/color.ts";
import type { Mood } from "../data/lines.ts";

// The club's resident tennis bae, a laid-back island mom: a procedurally
// drawn 64x96 anime-style portrait (head to knees) with idle bob, blinking,
// swaying hair, talking mouth and moods. Each body part is drawn on its own
// layer and outlined before compositing, so overlaps keep crisp ink edges.

export const W = 64;
export const H = 96;
const C = {
  ink: hex("#2b1d3a"),
  skin: hex("#ffdcc6"),
  skin2: hex("#f2b79c"),
  skin3: hex("#e09a82"),
  blush: hex("#ffc2c4"),
  hair: hex("#6b3a2c"),
  hairHi: hex("#a0614a"),
  hairDk: hex("#46241c"),
  iris0: hex("#3a2a2a"),
  iris1: hex("#6a5048"),
  iris2: hex("#9a8070"),
  white: hex("#ffffff"),
  blouse: hex("#fbfbf6"),
  blouse2: hex("#e2e3ea"),
  blouse3: hex("#c8cad8"),
  skirt: hex("#86bce8"),
  skirt2: hex("#6699cc"),
  skirt3: hex("#a8d0f2"),
  zip: hex("#4a5a78"),
  lip: hex("#d0606e"),
  lip2: hex("#e88a92"),
  mouth: hex("#8a2a3e"),
  tongue: hex("#ff8fa6"),
  lash: hex("#6a4038"),
  frame: hex("#ff9f1c"),
  frameDk: hex("#d9800f"),
  strings: hex("#fff6d8"),
  stringsGap: hex("#bfe6ff"),
  grip: hex("#fbfbf6"),
  gripDk: hex("#c8cad8"),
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
  // Long straight hair falling behind the shoulders, tips swaying.
  const g = new Pix();
  g.ellipse(32, 21, 15, 14.5, C.hair);
  g.rows(20, 68, (y) => {
    const t = (y - 20) / 48;
    const drift = p.sway * t * t * 2;
    return [lerp(17, 14, Math.sin(t * Math.PI * 0.7)) + drift, lerp(47, 50, Math.sin(t * Math.PI * 0.7)) + drift];
  }, (x, y) => {
    if (y > 62 && (x * 7) % 9 < (y - 62) * 1.6) return 0;
    return (x + Math.floor(y / 7)) % 6 === 0 ? C.hairDk : C.hair;
  });
  return g.outline(C.ink);
}

function body(): Pix {
  const g = new Pix();
  // Neck and the open collarbone area.
  g.rect(28, 30, 36, 42, C.skin);
  g.rect(28, 30, 29, 40, C.skin2);
  // Loose blouse: dropped shoulders, full bust, bloused over the waist.
  g.rows(40, 64, (y) => {
    if (y < 45) {
      const t = (y - 40) / 5;
      return [lerp(22, 17, Math.sqrt(t)), lerp(42, 47, Math.sqrt(t))];
    }
    if (y < 57) return [18, 46];
    if (y < 62) return [lerp(19, 23, (y - 57) / 5), lerp(45, 41, (y - 57) / 5)];
    return [23, 41];
  }, (x, y) => {
    // Wide boat neckline.
    const neck = 2.6 * Math.sqrt(Math.max(0, 1 - ((x - 32) / 9) ** 2));
    if (y < 41 + neck && Math.abs(x - 32) < 9) return C.skin;
    if (y > 59 && (x + y) % 5 === 0) return C.blouse3; // gathered folds at the tuck
    return x < 19 ? C.blouse2 : C.blouse;
  });
  // Bust: soft volume under the blouse.
  for (const cx of [24.8, 39.2]) {
    const side = cx < 32 ? -1 : 1;
    g.ellipse(cx, 51.5, 8.2, 7.2, (x, y) => {
      const dx = (x + 0.5 - cx) / 8.2;
      const dy = (y + 0.5 - 51.5) / 7.2;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (dy > 0.4 && r > 0.72) return C.blouse3;
      if (dy > 0.1 && r > 0.6) return C.blouse2;
      if (dx * side > 0.75) return C.blouse2;
      return x < 19 ? C.blouse2 : C.blouse;
    });
  }
  g.rect(32, 48, 32, 50, C.blouse2);
  // Collarbones.
  g.rect(25, 41, 28, 41, C.skin2);
  g.rect(36, 41, 39, 41, C.skin2);
  // High-waisted midi skirt over full hips, with two zip pockets and a drape.
  g.rows(62, 95, (y) => {
    const t = Math.min(1, (y - 62) / 12);
    const hip = Math.sin(t * Math.PI / 2);
    const taper = y > 76 ? (y - 76) * 0.08 : 0;
    return [lerp(23, 15, hip) + taper, lerp(41, 49, hip) - taper];
  }, (x, y) => {
    if (y <= 63) return C.skirt2; // waistband
    if (x < 19) return C.skirt2;
    if (x > 45) return C.skirt3;
    if (Math.abs(x - 32) < 1 && y > 84) return C.skirt2; // front slit
    // One soft drape fold across the front.
    if (Math.abs(x - 32) < 8 && y === Math.round(72 + Math.abs(x - 32) * 0.3)) return C.skirt2;
    return C.skirt;
  });
  for (const [x0, x1] of [[21, 28], [36, 43]]) {
    for (let x = x0; x <= x1; x++) g.set(x, 66 + Math.round(((x - x0) / (x1 - x0)) * (x0 < 32 ? -1 : 1) + (x0 < 32 ? 1 : 0)), C.zip);
    g.set(x0 < 32 ? x1 : x0, 68, C.zip); // zip pull
  }
  return g.outline(C.ink);
}

// Arms hang relaxed at her sides in 3/4 sleeves.
function arm(side: -1 | 1, racket: boolean): Pix {
  const g = new Pix();
  const sx = 32 + side * 15;
  const ex = 32 + side * 19;
  const hx = 32 + side * 19.5;
  g.stroke(sx, 45, ex, 60, 3.6, 3.2, (x) => (side < 0 && x < sx - 1 ? C.blouse2 : C.blouse));
  g.stroke(ex, 59, ex, 62, 3.4, 3.4, C.blouse); // cuff
  g.stroke(ex, 62.5, hx, 72, 2.2, 2, C.skin);
  g.stroke(ex + side, 64, hx + side, 71, 0.6, 0.6, C.skin2);
  if (racket) {
    // Racket held loosely by the grip, head down beside her leg.
    g.stroke(hx + 0.5, 73, hx + 1.5, 80, 1, 1, (x, y) => ((x + y) % 3 === 0 ? C.gripDk : C.grip));
    g.stroke(hx + 1.5, 80, hx + 2, 83, 0.8, 0.8, C.frame);
    g.ellipse(hx + 2.5, 90, 5.5, 7.5, (x, y) => (x % 2 === 0 || y % 2 === 0 ? C.strings : C.stringsGap));
    g.ring(hx + 2.5, 90, 5.5, 7.5, 1.3, C.frame);
    g.ring(hx + 2.5, 90, 5.5, 7.5, 0.5, C.frameDk);
  }
  g.ellipse(hx, 73.5, 2.6, 2.8, C.skin);
  g.rect(Math.round(hx) - 1, 75, Math.round(hx) + 1, 76, C.skin2); // curled fingers
  return g.outline(C.ink);
}

function head(): Pix {
  const g = new Pix();
  g.rows(10, 36, (y) => {
    let hw: number;
    if (y <= 26) hw = 10.4 * Math.sqrt(Math.max(0, 1 - ((y - 23) / 13) ** 2));
    else hw = lerp(10, 2.2, ((y - 26) / 10) ** 1.2);
    return [32 - hw, 31 + hw];
  }, (x, y) => (y > 31 && x < 29 ? C.skin2 : C.skin));
  return g.outline(C.ink);
}

function hairFront(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway * 0.5;
  // Crown with a little tuft on top.
  g.ellipse(32, 19, 13.6, 11.5, (_x, y) => (y <= 17 ? C.hair : 0));
  g.stroke(30, 8, 27, 4, 1.6, 0.8, C.hair);
  // Long bangs parted off-centre, swept out to both sides of the face.
  for (let x = 19; x <= 45; x++) {
    const u = x - 29; // the part
    const l = u < 0 ? 2 + -u * 0.9 : 1 + u * 0.55;
    for (let y = 16; y < 16 + l; y++) {
      if (u > 2 && u < 9 && y > 18) continue; // forehead peeks through
      const strand = Math.round(u * 0.7 + (y - 16) * (u < 0 ? -1 : 1)) % 5 === 0;
      g.set(x, y, strand ? C.hairDk : C.hair);
    }
  }
  // Long locks framing the face down to the chest.
  g.rows(16, 50, (y) => {
    const t = (y - 16) / 34;
    return [lerp(18.5, 17.5, t) + sw * t, lerp(23, 20, t) + sw * t];
  }, (x, y) => (x === Math.round(20 - (y - 16) / 34) && y < 40 ? C.hairHi : C.hair));
  g.rows(16, 50, (y) => {
    const t = (y - 16) / 34;
    return [lerp(41, 44, t) + sw * t, lerp(45.5, 46.5, t) + sw * t];
  }, (x) => (x === 44 ? C.hairDk : C.hair));
  // Glossy highlight band.
  for (let x = 22; x <= 42; x++) {
    if (x % 5 === 1) continue;
    const y = 12 + Math.round(((x - 32) / 10) ** 2 * 2);
    g.set(x, y, C.hairHi);
  }
  return g.outline(C.ink);
}

function face(g: Pix, p: Pose): void {
  const eye = (x0: number, right: boolean, closed: boolean) => {
    const out = right ? x0 + 6 : x0; // outer corner
    const o = right ? 1 : -1;
    if (closed) {
      if (p.mood === "wink" && right) {
        g.set(x0, 26, C.ink);
        g.set(x0 + 1, 25, C.ink);
        g.rect(x0 + 2, 24, x0 + 4, 24, C.ink);
        g.set(x0 + 5, 25, C.ink);
        g.set(x0 + 6, 26, C.ink);
      } else {
        // Content, gently closed eyes.
        g.rect(x0 + 1, 26, x0 + 5, 26, C.ink);
        g.set(x0, 25, C.ink);
        g.set(x0 + 6, 25, C.ink);
        g.set(out + o, 24, C.ink);
      }
      return;
    }
    const wow = p.mood === "wow";
    const lid = wow ? 22 : 23;
    g.rect(x0 + 1, lid, x0 + 5, 27, C.white);
    const cx = x0 + 3.5;
    g.ellipse(cx, 25.3, wow ? 2.1 : 2.4, wow ? 2.8 : 3, (_x, y) => (y < lid ? 0 : y <= lid + 1 ? C.iris0 : y <= 25 ? C.iris1 : C.iris2));
    g.ellipse(cx, 25.2, wow ? 0.8 : 1, wow ? 1 : 1.2, (_x, y) => (y < lid ? 0 : C.iris0));
    g.set(x0 + 2, lid + 1, C.white);
    // Lid line with a soft outer lash.
    g.rect(x0, lid - 1, x0 + 6, lid - 1, C.ink);
    g.rect(x0 + 1, lid, x0 + 5, lid, p.mood === "sad" ? C.ink : C.iris0);
    g.set(out, lid, C.ink);
    g.set(out + o, lid - 2, C.ink);
    // Lower lid hint.
    g.rect(x0 + 2, 28, x0 + 4, 28, C.lash);
  };
  eye(23, false, p.blink);
  eye(35, true, p.blink || p.mood === "wink");
  // Soft, relaxed brows.
  const by = p.mood === "wow" ? 17 : 19;
  if (p.mood === "sad") {
    g.rect(24, 19, 26, 19, C.hairDk);
    g.rect(27, 18, 28, 18, C.hairDk);
    g.rect(36, 18, 37, 18, C.hairDk);
    g.rect(38, 19, 40, 19, C.hairDk);
  } else {
    g.rect(25, by, 28, by, C.hairDk);
    g.rect(36, by, 39, by, C.hairDk);
  }
  // Nose and the faintest blush.
  g.set(32, 29, C.skin3);
  g.set(33, 30, C.skin2);
  g.rect(24, 29, 25, 29, C.blush);
  g.rect(39, 29, 40, 29, C.blush);
  // Mouth.
  if (p.mood === "wow") {
    g.rect(31, 32, 33, 34, C.mouth);
    g.rect(31, 34, 33, 34, C.tongue);
  } else if (p.talk) {
    g.rect(30, 32, 34, 33, C.mouth);
    g.rect(31, 33, 33, 33, C.tongue);
    g.rect(31, 34, 33, 34, C.lip2);
  } else if (p.mood === "sad") {
    g.rect(31, 32, 33, 32, C.lip);
    g.set(30, 33, C.lip);
    g.set(34, 33, C.lip);
  } else {
    // A calm, warm smile.
    g.set(30, 32, C.lip);
    g.rect(31, 33, 33, 33, C.lip);
    g.set(34, 32, C.lip);
  }
}

export function drawBae(p: Pose): Uint32Array {
  const g = hairBack(p);
  g.over(body());
  g.over(arm(-1, false));
  g.over(arm(1, true));
  g.over(head());
  g.over(hairFront(p));
  face(g, p);
  return g.d;
}
