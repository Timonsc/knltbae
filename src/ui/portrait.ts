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
  iris0: hex("#3d1f1a"),
  iris1: hex("#7a4128"),
  iris2: hex("#c07a3e"),
  pupil: hex("#1c1018"),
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
  g.ellipse(32, 17, 12.5, 12, C.hair);
  g.rows(17, 68, (y) => {
    const t = (y - 17) / 51;
    const drift = p.sway * t * t * 2;
    return [lerp(19.5, 17, Math.sin(t * Math.PI * 0.7)) + drift, lerp(44.5, 47, Math.sin(t * Math.PI * 0.7)) + drift];
  }, (x, y) => {
    if (y > 62 && (x * 7) % 9 < (y - 62) * 1.6) return 0;
    return (x + Math.floor(y / 7)) % 6 === 0 ? C.hairDk : C.hair;
  });
  return g.outline(C.ink);
}

function body(): Pix {
  const g = new Pix();
  // Slender neck and the open collarbone area.
  g.rect(29, 27, 34, 40, C.skin);
  g.rect(29, 27, 29, 38, C.skin2);
  g.rect(30, 30, 33, 30, C.skin2); // shadow under the chin
  // Loose blouse: soft shoulders, a long torso tucked in at a slim waist.
  g.rows(37, 63, (y) => {
    if (y < 41) {
      const t = (y - 37) / 4;
      return [lerp(24, 20, Math.sqrt(t)), lerp(40, 44, Math.sqrt(t))];
    }
    if (y < 53) return [20, 44];
    if (y < 60) return [lerp(20.5, 25, (y - 53) / 7), lerp(43.5, 39, (y - 53) / 7)];
    return [25, 39];
  }, (x, y) => {
    // Wide boat neckline.
    const neck = 2.4 * Math.sqrt(Math.max(0, 1 - ((x - 32) / 8) ** 2));
    if (y < 38 + neck && Math.abs(x - 32) < 8) return C.skin;
    if (y > 59 && (x + y) % 5 === 0) return C.blouse3; // gathered folds at the tuck
    return x < 22 ? C.blouse2 : C.blouse;
  });
  // Bust: soft volume under the blouse.
  for (const cx of [26.6, 37.4]) {
    const side = cx < 32 ? -1 : 1;
    g.ellipse(cx, 47.5, 6.6, 6, (x, y) => {
      const dx = (x + 0.5 - cx) / 6.6;
      const dy = (y + 0.5 - 47.5) / 6;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (dy > 0.4 && r > 0.72) return C.blouse3;
      if (dy > 0.1 && r > 0.6) return C.blouse2;
      if (dx * side > 0.75) return C.blouse2;
      return x < 22 ? C.blouse2 : C.blouse;
    });
  }
  g.rect(32, 45, 32, 46, C.blouse2);
  // Collarbones.
  g.rect(26, 38, 29, 38, C.skin2);
  g.rect(35, 38, 38, 38, C.skin2);
  // High-waisted midi skirt over the hips, with two zip pockets and a drape.
  g.rows(62, 95, (y) => {
    const t = Math.min(1, (y - 62) / 12);
    const hip = Math.sin(t * Math.PI / 2);
    const taper = y > 76 ? (y - 76) * 0.12 : 0;
    return [lerp(25, 18.5, hip) + taper, lerp(39, 45.5, hip) - taper];
  }, (x, y) => {
    if (y <= 63) return C.skirt2; // waistband
    if (x < 21) return C.skirt2;
    if (x > 43) return C.skirt3;
    if (Math.abs(x - 32) < 1 && y > 82) return C.skirt2; // front slit
    // One soft drape fold across the front.
    if (Math.abs(x - 32) < 7 && y === Math.round(73 + Math.abs(x - 32) * 0.3)) return C.skirt2;
    return C.skirt;
  });
  for (const [x0, x1] of [[23, 29], [35, 41]]) {
    for (let x = x0; x <= x1; x++) g.set(x, 66 + Math.round(((x - x0) / (x1 - x0)) * (x0 < 32 ? -1 : 1) + (x0 < 32 ? 1 : 0)), C.zip);
    g.set(x0 < 32 ? x1 : x0, 68, C.zip); // zip pull
  }
  return g.outline(C.ink);
}

// Arms hang relaxed at her sides in 3/4 sleeves.
function arm(side: -1 | 1, racket: boolean): Pix {
  const g = new Pix();
  const sx = 32 + side * 12.5;
  const ex = 32 + side * 15.5;
  const hx = 32 + side * 16;
  g.stroke(sx, 42, ex, 57, 3.1, 2.8, (x) => (side < 0 && x < sx - 1 ? C.blouse2 : C.blouse));
  g.stroke(ex, 56, ex, 59, 3, 3, C.blouse); // cuff
  g.stroke(ex, 59.5, hx, 70, 1.9, 1.6, C.skin);
  g.stroke(ex + side, 61, hx + side, 69, 0.5, 0.5, C.skin2);
  if (racket) {
    // Racket held loosely by the grip, head down beside her leg.
    g.stroke(hx + 0.5, 71, hx + 1.5, 78, 1, 1, (x, y) => ((x + y) % 3 === 0 ? C.gripDk : C.grip));
    g.stroke(hx + 1.5, 78, hx + 2, 81, 0.8, 0.8, C.frame);
    g.ellipse(hx + 2.5, 88, 5.5, 7.5, (x, y) => (x % 2 === 0 || y % 2 === 0 ? C.strings : C.stringsGap));
    g.ring(hx + 2.5, 88, 5.5, 7.5, 1.3, C.frame);
    g.ring(hx + 2.5, 88, 5.5, 7.5, 0.5, C.frameDk);
  }
  g.ellipse(hx, 71, 2.2, 2.6, C.skin);
  g.rect(Math.round(hx) - 1, 72, Math.round(hx) + 1, 73, C.skin2); // curled fingers
  return g.outline(C.ink);
}

function head(): Pix {
  const g = new Pix();
  g.rows(8, 31, (y) => {
    let hw: number;
    if (y <= 22) hw = 8.8 * Math.sqrt(Math.max(0, 1 - ((y - 19.5) / 11.5) ** 2));
    else hw = lerp(8.4, 1.8, ((y - 22) / 9) ** 1.25);
    return [32 - hw, 31 + hw];
  }, (x, y) => (y > 27 && x < 29 ? C.skin2 : C.skin));
  return g.outline(C.ink);
}

function hairFront(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway * 0.5;
  // Crown with a little tuft on top.
  g.ellipse(32, 16, 11.4, 10, (_x, y) => (y <= 14 ? C.hair : 0));
  g.stroke(30, 6, 27, 2, 1.4, 0.7, C.hair);
  // Long bangs parted off-centre, swept out to both sides of the face.
  for (let x = 22; x <= 42; x++) {
    const u = x - 29; // the part
    const l = u < 0 ? 2 + -u * 0.8 : 1 + u * 0.5;
    for (let y = 13; y < 13 + l; y++) {
      if (u > 1 && u < 8 && y > 15) continue; // forehead peeks through
      const strand = Math.round(u * 0.7 + (y - 13) * (u < 0 ? -1 : 1)) % 5 === 0;
      g.set(x, y, strand ? C.hairDk : C.hair);
    }
  }
  // Long locks framing the face down to the chest.
  g.rows(13, 50, (y) => {
    const t = (y - 13) / 37;
    return [lerp(21, 19.5, t) + sw * t, lerp(24, 22.5, t) + sw * t];
  }, (x, y) => (x === Math.round(22 - (y - 13) / 37) && y < 40 ? C.hairHi : C.hair));
  g.rows(13, 50, (y) => {
    const t = (y - 13) / 37;
    return [lerp(40, 42, t) + sw * t, lerp(43, 44.5, t) + sw * t];
  }, (x) => (x === 42 ? C.hairDk : C.hair));
  // Glossy highlight band.
  for (let x = 24; x <= 40; x++) {
    if (x % 5 === 1) continue;
    const y = 10 + Math.round(((x - 32) / 8) ** 2 * 2);
    g.set(x, y, C.hairHi);
  }
  return g.outline(C.ink);
}

function face(g: Pix, p: Pose): void {
  // Eyes are 5 px wide: sclera corners, a 3 px iris with a dark pupil and a
  // catchlight, under a heavy lash line that flicks out at the outer corner.
  const ey = 20; // lash line row
  const eye = (x0: number, right: boolean, closed: boolean) => {
    const out = right ? x0 + 5 : x0 - 1; // just past the outer corner
    if (closed) {
      if (p.mood === "wink" && right) {
        g.set(x0, ey + 4, C.ink);
        g.rect(x0 + 1, ey + 3, x0 + 3, ey + 3, C.ink);
        g.set(x0 + 4, ey + 4, C.ink);
      } else {
        // Content, gently closed eyes.
        g.rect(x0 + 1, ey + 4, x0 + 3, ey + 4, C.ink);
        g.set(x0, ey + 3, C.ink);
        g.set(x0 + 4, ey + 3, C.ink);
        g.set(out, ey + 2, C.lash);
      }
      return;
    }
    const wow = p.mood === "wow";
    const top = wow ? ey : ey + 1;
    const inner = right ? x0 : x0 + 4;
    const outer = right ? x0 + 4 : x0;
    const bot = ey + 4; // bottom iris row
    // Iris: lid shadow, mid tone, warm amber at the bottom; 2 px pupil.
    g.rect(x0 + 1, top, x0 + 3, bot, C.iris1);
    g.rect(x0 + 1, top, x0 + 3, top, C.iris0);
    g.rect(x0 + 1, bot, x0 + 3, bot, C.iris2);
    g.rect(x0 + 2, bot - 2, x0 + 2, bot - 1, C.pupil);
    g.set(right ? x0 + 1 : x0 + 3, bot - 2, C.white); // catchlight
    // Sclera only in the lower corners, so the eye reads almond-shaped.
    g.rect(inner, bot - 2, inner, bot, C.white);
    g.rect(outer, bot - 1, outer, bot, C.white);
    // Lash line: heavier above and down the outer corner, flicking out.
    g.rect(x0, top - 1, x0 + 4, top - 1, C.ink);
    g.rect(outer, top, outer, bot - 2, C.ink);
    g.rect(inner, top, inner, bot - 3, C.lash);
    g.set(out, top - 1, C.ink);
    g.set(out + (right ? 1 : -1), top - 2, C.ink);
    if (p.mood === "sad") g.set(inner, top - 2, C.ink);
    // Lower lash hint.
    g.rect(x0 + 1, bot + 1, x0 + 3, bot + 1, C.lash);
  };
  eye(25, false, p.blink);
  eye(34, true, p.blink || p.mood === "wink");
  // Soft, relaxed brows.
  const by = p.mood === "wow" ? 15 : 17;
  if (p.mood === "sad") {
    g.rect(25, 17, 26, 17, C.hairDk);
    g.rect(27, 16, 28, 16, C.hairDk);
    g.rect(35, 16, 36, 16, C.hairDk);
    g.rect(37, 17, 38, 17, C.hairDk);
  } else {
    g.rect(25, by, 28, by, C.hairDk);
    g.set(24, by + 1, C.hairDk);
    g.rect(35, by, 38, by, C.hairDk);
    g.set(39, by + 1, C.hairDk);
  }
  // Nose and a soft blush.
  g.set(32, 25, C.skin3);
  g.rect(24, 26, 25, 26, C.blush);
  g.rect(38, 26, 39, 26, C.blush);
  // Mouth.
  if (p.mood === "wow") {
    g.rect(31, 27, 32, 29, C.mouth);
    g.rect(31, 29, 32, 29, C.tongue);
  } else if (p.talk) {
    g.rect(30, 27, 33, 28, C.mouth);
    g.rect(31, 28, 32, 28, C.tongue);
    g.rect(31, 29, 32, 29, C.lip2);
  } else if (p.mood === "sad") {
    g.rect(31, 28, 32, 28, C.lip);
    g.set(30, 29, C.lip);
    g.set(33, 29, C.lip);
  } else {
    // A calm, warm smile.
    g.set(30, 27, C.lip);
    g.rect(31, 28, 32, 28, C.lip);
    g.set(33, 27, C.lip);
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
