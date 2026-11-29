import { type Color, hex } from "../engine/color.ts";
import type { Mood } from "../data/lines.ts";

// The club's resident tennis bae, a laid-back island mom: a procedurally
// drawn anime-style portrait (head to knees) with idle bob, blinking,
// swaying hair, talking mouth and moods. Each body part is drawn on its own
// layer and outlined before compositing, so overlaps keep crisp ink edges.
//
// Shapes are laid out in a 64x96 design space and rasterized at S native
// pixels per unit, so outlines are a fine 1 native px; the face, strands and
// folds are drawn pixel by pixel at native resolution.

export const S = 2;
export const W = 64 * S;
export const H = 96 * S;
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
  irisHi: hex("#e8a860"),
  lidShade: hex("#dcd6e8"),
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

// A fill: a color, or a function of the design-space pixel centre (x, y)
// and the native pixel (xn, yn).
type Paint = Color | ((x: number, y: number, xn: number, yn: number) => Color | 0);

class Pix {
  d = new Uint32Array(W * H);
  dot(xn: number, yn: number, c: Color): void {
    if (xn >= 0 && yn >= 0 && xn < W && yn < H) this.d[xn + yn * W] = c;
  }
  private paint(xn: number, yn: number, c: Paint): void {
    const v = typeof c === "number" ? c : c((xn + 0.5) / S, (yn + 0.5) / S, xn, yn);
    if (v) this.dot(xn, yn, v);
  }
  // Design-space pixels (inclusive), filled as S x S blocks.
  rect(x0: number, y0: number, x1: number, y1: number, c: Paint): void {
    for (let yn = Math.round(y0 * S); yn < Math.round((y1 + 1) * S); yn++)
      for (let xn = Math.round(x0 * S); xn < Math.round((x1 + 1) * S); xn++) this.paint(xn, yn, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Paint): void {
    for (let yn = Math.floor((cy - ry) * S); yn <= Math.ceil((cy + ry) * S); yn++)
      for (let xn = Math.floor((cx - rx) * S); xn <= Math.ceil((cx + rx) * S); xn++) {
        const dx = ((xn + 0.5) / S - cx) / rx;
        const dy = ((yn + 0.5) / S - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.paint(xn, yn, c);
      }
  }
  ring(cx: number, cy: number, rx: number, ry: number, th: number, c: Color): void {
    for (let yn = Math.floor((cy - ry) * S); yn <= Math.ceil((cy + ry) * S); yn++)
      for (let xn = Math.floor((cx - rx) * S); xn <= Math.ceil((cx + rx) * S); xn++) {
        const dx = ((xn + 0.5) / S - cx) / rx;
        const dy = ((yn + 0.5) / S - cy) / ry;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= 1 && d >= 1 - th / Math.min(rx, ry)) this.dot(xn, yn, c);
      }
  }
  // Filled span per design row y (fractional between rows): `span(y)`
  // returns design pixels [left, right] (inclusive) or null.
  rows(y0: number, y1: number, span: (y: number) => [number, number] | null, c: Paint): void {
    for (let yn = y0 * S; yn < (y1 + 1) * S; yn++) {
      const s = span((yn + 0.5) / S - 0.5);
      if (!s) continue;
      for (let xn = Math.round(s[0] * S); xn < Math.round((s[1] + 1) * S); xn++) this.paint(xn, yn, c);
    }
  }
  // Tapered stroke from radius r0 to r1.
  stroke(x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, c: Paint): void {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2 * S);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const r = r0 + (r1 - r0) * t;
      this.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, c);
    }
  }
  // Native pixel art: one string per row, keys map characters to colors
  // (others are transparent). `mirror` reflects it about the figure's axis.
  sprite(x: number, y: number, art: string[], keys: Record<string, Color>, mirror = false): void {
    art.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = keys[row[i]];
        if (c) this.dot(mirror ? W - 1 - (x + i) : x + i, y + j, c);
      }
    });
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
const mod = (a: number, n: number) => ((a % n) + n) % n;

function hairBack(p: Pose): Pix {
  // Long straight hair falling behind the shoulders, tips swaying.
  const g = new Pix();
  g.ellipse(32, 17, 12.5, 12, C.hair);
  g.rows(17, 68, (y) => {
    const t = (y - 17) / 51;
    const drift = p.sway * t * t * 2;
    return [lerp(19.5, 17, Math.sin(t * Math.PI * 0.7)) + drift, lerp(44.5, 47, Math.sin(t * Math.PI * 0.7)) + drift];
  }, (_x, y, xn, yn) => {
    if (y > 62 && (xn * 7) % 17 < (y - 62) * 3.2) return 0; // ragged tips
    return mod(xn + Math.floor(yn / 7), 11) === 0 ? C.hairDk : C.hair;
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
      const t = Math.max(0, (y - 37) / 4);
      return [lerp(24, 20, Math.sqrt(t)), lerp(40, 44, Math.sqrt(t))];
    }
    if (y < 53) return [20, 44];
    if (y < 60) return [lerp(20.5, 25, (y - 53) / 7), lerp(43.5, 39, (y - 53) / 7)];
    return [25, 39];
  }, (x, y, xn, yn) => {
    // Wide boat neckline.
    const neck = 2.4 * Math.sqrt(Math.max(0, 1 - ((x - 32) / 8) ** 2));
    if (y < 38.5 + neck && Math.abs(x - 32) < 8) return C.skin;
    if (y > 60 && mod(xn + yn, 7) === 0) return C.blouse3; // gathered folds at the tuck
    return x < 22 ? C.blouse2 : C.blouse;
  });
  // Bust: soft volume under the blouse.
  for (const cx of [26.6, 37.4]) {
    const side = cx < 32 ? -1 : 1;
    g.ellipse(cx, 47.5, 6.6, 6, (x, y) => {
      const dx = (x - cx) / 6.6;
      const dy = (y - 47.5) / 6;
      const r = Math.sqrt(dx * dx + dy * dy);
      if (dy > 0.4 && r > 0.72) return C.blouse3;
      if (dy > 0.1 && r > 0.6) return C.blouse2;
      if (dx * side > 0.75) return C.blouse2;
      return x < 22 ? C.blouse2 : C.blouse;
    });
  }
  g.rect(31.5, 45, 32, 46.5, C.blouse2);
  // Collarbones: thin lines sloping up towards the shoulders.
  for (const m of [false, true]) {
    for (let xn = 51; xn <= 58; xn++) g.dot(m ? W - 1 - xn : xn, xn < 55 ? 76 : 77, C.skin2);
  }
  // High-waisted midi skirt over the hips, with two zip pockets and a drape.
  g.rows(62, 95, (y) => {
    const t = Math.max(0, Math.min(1, (y - 62) / 12));
    const hip = Math.sin(t * Math.PI / 2);
    const taper = y > 76 ? (y - 76) * 0.12 : 0;
    return [lerp(25, 18.5, hip) + taper, lerp(39, 45.5, hip) - taper];
  }, (x, y, xn, yn) => {
    if (y < 64) return yn === 64 * S - 1 ? C.skirt : C.skirt2; // waistband
    if (x < 21) return C.skirt2;
    if (x > 43) return C.skirt3;
    if (xn === W / 2 - 1 && y > 82) return C.skirt2; // front slit
    // One soft drape fold across the front.
    if (Math.abs(x - 32) < 7 && yn === Math.round((73.5 + Math.abs(x - 32) * 0.3) * S)) return C.skirt2;
    return C.skirt;
  });
  for (const left of [true, false]) {
    const [x0, x1] = left ? [23, 30] : [34, 41];
    const n = (x1 - x0) * S;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      g.dot(x0 * S + i, Math.round((66.5 + (left ? 1 - t : t)) * S), C.zip);
    }
    const px = left ? x1 * S - 1 : x0 * S; // zip pull at the inner end
    g.dot(px, 133, C.zip);
    g.dot(px, 134, C.zip);
    g.dot(px, 135, C.zip);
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
  g.stroke(ex + side * 1.2, 61, hx + side * 1.1, 69, 0.3, 0.3, C.skin2);
  if (racket) {
    // Racket held loosely by the grip, head down beside her leg.
    g.stroke(hx + 0.5, 71, hx + 1.5, 78, 1, 1, (_x, _y, xn, yn) => (mod(xn + yn, 4) === 0 ? C.gripDk : C.grip));
    g.stroke(hx + 1.5, 78, hx + 2, 81, 0.8, 0.8, C.frame);
    g.ellipse(hx + 2.5, 88, 5.5, 7.5, (_x, _y, xn, yn) => (xn % 3 === 0 || yn % 3 === 0 ? C.strings : C.stringsGap));
    g.ring(hx + 2.5, 88, 5.5, 7.5, 1.3, C.frame);
    g.ring(hx + 2.5, 88, 5.5, 7.5, 0.5, C.frameDk);
  }
  g.ellipse(hx, 71, 2.2, 2.6, C.skin);
  g.rect(Math.round(hx) - 1, 72.5, Math.round(hx) + 1, 73, C.skin2); // curled fingers
  return g.outline(C.ink);
}

function head(): Pix {
  const g = new Pix();
  g.rows(8, 31, (y) => {
    let hw: number;
    if (y <= 22) hw = 8.8 * Math.sqrt(Math.max(0, 1 - ((y - 19.5) / 11.5) ** 2));
    else hw = lerp(8.4, 1.8, Math.max(0, (y - 22) / 9) ** 1.25);
    return [32 - hw, 31 + hw];
  }, (x, y) => (y > 28 && x < 29 ? C.skin2 : C.skin));
  return g.outline(C.ink);
}

function hairFront(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway * 0.5;
  // Crown with a little tuft on top.
  g.ellipse(32, 16, 11.4, 10, (_x, y) => (y < 15 ? C.hair : 0));
  g.stroke(30, 6, 27, 2, 1.4, 0.7, C.hair);
  // Long bangs parted off-centre, swept out to both sides of the face, with
  // fine strand lines following the sweep.
  for (let xn = 22 * S; xn < 43 * S; xn++) {
    const u = (xn + 0.5) / S - 29.5; // distance from the part
    const l = u < 0 ? 2 + -u * 0.8 : 1 + u * 0.5;
    for (let yn = 13 * S; yn < (13 + l) * S; yn++) {
      if (u > 1.5 && u < 8.5 && yn >= 16 * S) continue; // forehead peeks through
      if (Math.abs(u + 0.5) < 7.5 && yn >= 16.5 * S) break; // clear of the brows
      const strand = mod(Math.round(xn * 0.8 + (u < 0 ? -1 : 1) * (yn - 13 * S) * 0.6), 7) === 0;
      g.dot(xn, yn, strand ? C.hairDk : C.hair);
    }
  }
  // Long locks framing the face down to the chest.
  g.rows(13, 50, (y) => {
    const t = (y - 13) / 37;
    return [lerp(21, 19.5, t) + sw * t, lerp(24, 22.5, t) + sw * t];
  }, (_x, y, xn) => (xn === Math.round((21.6 - (y - 13) / 37 + sw * ((y - 13) / 37)) * S) && y < 42 ? C.hairHi : C.hair));
  g.rows(13, 50, (y) => {
    const t = (y - 13) / 37;
    return [lerp(40, 42, t) + sw * t, lerp(43, 44.5, t) + sw * t];
  }, (_x, y, xn) => (xn === Math.round((42.5 + (y - 13) / 37 + sw * ((y - 13) / 37)) * S) ? C.hairDk : C.hair));
  // Glossy highlight band, broken into short strokes.
  for (let xn = 24 * S; xn < 41 * S; xn++) {
    if (mod(xn, 7) === 0) continue;
    const x = (xn + 0.5) / S;
    const yn = Math.round((10.2 + ((x - 32) / 8) ** 2 * 2) * S);
    g.dot(xn, yn, C.hairHi);
    if (Math.abs(x - 32) < 6 && mod(xn, 7) > 2) g.dot(xn, yn + 1, C.hairHi);
  }
  return g.outline(C.ink);
}

// Face parts as native pixel art, drawn for her right side (viewer's left)
// and mirrored. Keys: K ink, L lash, W white, w lid shade, a/b/c dark, mid
// and amber iris, d iris glow, P pupil, H catchlight.
const EYE = [
  "....KKKKK...",
  "..KKKKKKKKK.",
  "KKKwaaaaawL.",
  "..KaHHaaaWW.",
  "..KbHHPbbWK.",
  "..WbbPPbbWK.",
  "..WcbPPbcWL.",
  "..LccddccL..",
  "...LLLLLL...",
];
const EYE_WOW = [...EYE.slice(0, 4), "..WabbbbaWW.", ...EYE.slice(4)];
const EYE_SHUT = [
  "", "", "", "",
  "KK........L.",
  ".KK......KL.",
  "...KKKKKK...",
  "....L..L....",
];
const EYE_WINK = [
  "", "", "",
  ".....KKKK...",
  "...KK....KK.",
  "KKK.......K.",
];
const BROW: Record<"calm" | "sad", string[]> = {
  calm: [
    "....bbbb....",
    "..bb....bbb.",
    "bb.......bbb",
  ],
  sad: [
    "..........bb",
    "........bbb.",
    ".....bbbb...",
    "bbbbb.......",
  ],
};
const MOUTH: Record<"smile" | "talk" | "wow" | "sad", string[]> = {
  smile: [
    ".L........L.",
    "..LLLLLLLL..",
    "....llll....",
  ],
  talk: [
    "..LLLLLLLL..",
    "..MMMMMMMM..",
    "...MTTTTM...",
    "....llll....",
  ],
  wow: [
    "....LLLL....",
    "...MMMMMM...",
    "...MMMMMM...",
    "...MTTTTM...",
    "....llll....",
  ],
  sad: [
    "",
    "...LLLLLL...",
    "..L......L..",
  ],
};
const FACE_KEYS: Record<string, Color> = {
  K: C.ink, L: C.lash, W: C.white, w: C.lidShade, a: C.iris0, b: C.iris1, c: C.iris2, d: C.irisHi, P: C.pupil, H: C.white,
};
const MOUTH_KEYS: Record<string, Color> = { L: C.lip, M: C.mouth, T: C.tongue, l: C.lip2 };

function face(g: Pix, p: Pose): void {
  const ex = 48; // left edge of her right eye (viewer's left)
  const ey = 39; // top of the eye art
  const eye = (mirror: boolean, shut: boolean) => {
    if (shut) g.sprite(ex, ey, mirror && p.mood === "wink" ? EYE_WINK : EYE_SHUT, FACE_KEYS, mirror);
    else if (p.mood === "wow") g.sprite(ex, ey - 1, EYE_WOW, FACE_KEYS, mirror);
    else {
      g.sprite(ex, ey, EYE, FACE_KEYS, mirror);
      if (p.mood === "sad") g.dot(mirror ? W - 1 - (ex + 9) : ex + 9, ey + 1, C.ink); // worried inner lid
    }
  };
  eye(false, p.blink);
  eye(true, p.blink || p.mood === "wink");
  // Brows.
  const brow = p.mood === "sad" ? BROW.sad : BROW.calm;
  const by = p.mood === "wow" ? 33 : p.mood === "sad" ? 33 : 34;
  for (const m of [false, true]) g.sprite(ex, by, brow, { b: C.hairDk }, m);
  // Nose and a soft blush.
  g.dot(65, 50, C.skin2);
  g.dot(64, 51, C.skin3);
  for (const m of [false, true]) g.sprite(47, 50, [".bbbb.", "bbbbbb", ".bbbb."], { b: C.blush }, m);
  // Mouth.
  const mouth = p.mood === "wow" ? MOUTH.wow : p.talk ? MOUTH.talk : p.mood === "sad" ? MOUTH.sad : MOUTH.smile;
  g.sprite(58, 54, mouth, MOUTH_KEYS);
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
