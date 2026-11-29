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
  skin: hex("#ffe2d0"),
  skin2: hex("#f4bea4"),
  skin3: hex("#e09a82"),
  blush: hex("#ffcfcf"),
  hair: hex("#6b3a2c"),
  hairHi: hex("#9a5a44"),
  hairDk: hex("#46241c"),
  iris0: hex("#2b2230"),
  iris1: hex("#4f4152"),
  iris2: hex("#a08ea0"),
  pupil: hex("#18111a"),
  white: hex("#ffffff"),
  blouse: hex("#fbfbf6"),
  blouse2: hex("#e4e4ee"),
  blouse3: hex("#cccddc"),
  skirt: hex("#86bce8"),
  skirt2: hex("#6699cc"),
  skirt3: hex("#a8d0f2"),
  zip: hex("#4a5a78"),
  zipHi: hex("#c8d4e4"),
  lip: hex("#c4626e"),
  lip2: hex("#e88a92"),
  mouth: hex("#8a2a3e"),
  tongue: hex("#ff8fa6"),
  lash: hex("#6a4038"),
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
  // `over`, if given, restricts drawing to pixels currently of that color.
  sprite(x: number, y: number, art: string[], keys: Record<string, Color>, mirror = false, over?: Color): void {
    art.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const c = keys[row[i]];
        const xn = mirror ? W - 1 - (x + i) : x + i;
        if (c && (over === undefined || this.d[xn + (y + j) * W] === over)) this.dot(xn, y + j, c);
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
  g.ellipse(32, 11.5, 8.8, 8.2, C.hair);
  g.rows(11, 46, (y) => {
    const t = (y - 11) / 35;
    const drift = p.sway * t * t * 1.5;
    const w = Math.sin(Math.min(1, t * 1.6) * Math.PI / 2);
    return [lerp(23.5, 19.5, w) + drift, lerp(40.5, 44.5, w) + drift];
  }, (_x, y, xn, yn) => {
    if (y > 41 && (xn * 7) % 17 < (y - 41) * 3.4) return 0; // ragged tips
    return mod(xn + Math.floor(yn / 9), 9) === 0 ? C.hairDk : C.hair;
  });
  return g.outline(C.ink);
}

function body(): Pix {
  const g = new Pix();
  // Slender neck and the open collarbone area.
  g.rect(30, 21, 33.5, 32, C.skin);
  g.rect(30, 21, 30, 30, C.skin2);
  g.rect(30.5, 23, 33, 23.5, C.skin2); // shadow under the chin
  // Loose blouse: boat neck, dropped shoulders, bloused over a high waist.
  g.rows(29, 61, (y) => {
    if (y < 33) {
      const t = Math.max(0, (y - 29) / 4);
      return [lerp(26, 18, Math.sqrt(t)), lerp(38, 46, Math.sqrt(t))];
    }
    if (y < 58) return [lerp(18, 17.5, (y - 33) / 25), lerp(46, 46.5, (y - 33) / 25)];
    const t = (y - 58) / 3;
    return [lerp(17.5, 22, t * t), lerp(46.5, 42, t * t)];
  }, (x, y, xn) => {
    // Wide, shallow boat neckline.
    const neck = 1.6 * Math.sqrt(Math.max(0, 1 - ((x - 32) / 7) ** 2));
    if (y < 30 + neck && Math.abs(x - 32) < 7) return C.skin;
    // Soft vertical drape from the shoulders, gathered at the tuck.
    for (const fx of [24.5, 39.5]) if (y > 36 && xn === Math.round((fx + Math.sin(y * 0.3) * 0.4) * S)) return C.blouse2;
    if (y > 58.5 && mod(xn, 5) === 0) return C.blouse2; // gathers at the tuck
    if (y > 57 && y < 57.5) return C.blouse2;
    return x < 21 ? C.blouse2 : C.blouse;
  });
  // Collarbones: thin lines sloping up towards the shoulders.
  for (const m of [false, true]) for (let xn = 52; xn <= 59; xn++) g.dot(m ? W - 1 - xn : xn, xn < 56 ? 61 : 62, C.skin2);
  // High-waisted midi skirt: slim at the waist, straight from the hips.
  g.rows(60, 95, (y) => {
    const t = Math.max(0, Math.min(1, (y - 60) / 10));
    const hip = Math.sin(t * Math.PI / 2);
    return [lerp(22, 19.5, hip) + (y > 70 ? (y - 70) * 0.03 : 0), lerp(42, 44.5, hip) - (y > 70 ? (y - 70) * 0.03 : 0)];
  }, (x, _y, _xn, yn) => {
    if (x < 21.5) return C.skirt2;
    if (x > 43) return C.skirt3;
    // A soft drape sagging under the zip pockets.
    for (const [y0, hw] of [[71.5, 8], [74, 7], [76.5, 5.5]]) {
      const u = (x - 32) / hw;
      if (Math.abs(u) < 1 && yn === Math.round((y0 + 1.6 * (1 - u * u)) * S)) return C.skirt2;
    }
    return C.skirt;
  });
  // Two zip pockets slanting up towards the middle, pulls at the top.
  for (const m of [false, true]) {
    const x0 = 21 * S;
    const x1 = 28 * S;
    for (let xn = x0; xn <= x1; xn++) {
      const yn = Math.round(lerp(70, 66.5, (xn - x0) / (x1 - x0)) * S);
      g.dot(m ? W - 1 - xn : xn, yn, C.zip);
      if (xn % 2 === 0) g.dot(m ? W - 1 - xn : xn, yn + 1, C.zipHi);
    }
    for (let yn = 133; yn <= 136; yn++) g.dot(m ? W - 1 - x1 : x1, yn, yn === 136 ? C.zipHi : C.zip);
  }
  return g.outline(C.ink);
}

// Arms hang relaxed at her sides in wide 3/4 sleeves, hands loosely curled.
function arm(side: -1 | 1): Pix {
  const g = new Pix();
  const at = (x: number) => 32 + side * (32 - x); // mirror helper: x given for her right (viewer's left)
  g.stroke(at(20.5), 33, at(14.5), 66, 3.2, 3.6, (x) => (side < 0 && x < 16 ? C.blouse2 : C.blouse));
  g.rows(66, 69, (y) => {
    const t = (y - 66) / 3;
    const l = lerp(10.6, 10.2, t);
    const r = lerp(18.2, 18.6, t);
    return side < 0 ? [l, r] : [64 - r - 1, 64 - l - 1];
  }, (_x, y) => (y > 68.5 ? C.blouse2 : C.blouse)); // bell cuff
  g.stroke(at(14.2), 69.5, at(12.8), 85, 1.8, 1.5, C.skin);
  g.stroke(at(15), 71, at(13.8), 84, 0.3, 0.3, C.skin2);
  g.ellipse(at(12.8), 87.8, 2.3, 3, C.skin);
  g.rect(at(12.8) - 1, 89.5, at(12.8) + 0.5, 90, C.skin2); // curled fingers
  g.dot(Math.round(at(side < 0 ? 11.2 : 14.4) * S), 179, C.skin2); // thumb crease
  return g.outline(C.ink);
}

function head(): Pix {
  const g = new Pix();
  g.rows(4, 24, (y) => {
    let hw: number;
    if (y <= 14) hw = 7.2 * Math.sqrt(Math.max(0, 1 - ((y - 12.5) / 8.5) ** 2));
    else {
      // Jaw tapering to a soft, rounded chin.
      hw = lerp(7.1, 2.6, Math.max(0, (y - 14) / 10) ** 1.4);
      if (y > 22.5) hw *= Math.sqrt(Math.max(0, 1 - ((y - 22.5) / 1.8) ** 2));
    }
    return [32 - hw, 31 + hw];
  }, (x, y) => (y > 20.5 && x < 29.5 ? C.skin2 : C.skin));
  return g.outline(C.ink);
}

function hairFront(p: Pose): Pix {
  const g = new Pix();
  const sw = p.sway * 0.4;
  const part = 34.5;
  // Crown, with a little swept-up volume on top.
  g.ellipse(32, 11.5, 8.6, 7.6, (_x, y) => (y < 9.5 ? C.hair : 0));
  g.stroke(31, 4.5, 28.5, 2.2, 1.6, 0.9, C.hair);
  g.stroke(28.5, 2.2, 26.2, 3.4, 0.9, 0.6, C.hair);
  // One long bang swept from the part across her forehead to the temple; a
  // short one on the other side. The forehead shows in between.
  for (let xn = 23 * S; xn < 41 * S; xn++) {
    const x = (xn + 0.5) / S;
    const bottom = x < part ? 9 + ((part - x) / 10.5) ** 1.4 * 7 : 9 + (x - part) * 0.5;
    for (let yn = 7 * S; yn < bottom * S; yn++) {
      const strand = mod(Math.round(xn - (x < part ? -1 : 1) * (yn - 14) * 0.9), 6) === 0;
      g.dot(xn, yn, strand ? C.hairDk : C.hair);
    }
  }
  // Long locks framing the face, the near one down over her shoulder.
  g.rows(10, 44, (y) => {
    const t = (y - 10) / 34;
    return [lerp(24.4, 22.5, t) + sw * t, lerp(25.4, 24.2, t) + sw * t];
  }, (_x, y, xn) => (xn === Math.round((24.9 - (y - 10) * 0.05 + sw * ((y - 10) / 34)) * S) && y < 38 ? C.hairHi : C.hair));
  g.rows(10, 31, (y) => {
    const t = (y - 10) / 21;
    return [lerp(38.8, 39.6, t) + sw * t, lerp(39.4, 40.6, t) + sw * t];
  }, C.hair);
  // Glossy highlight arc.
  for (let xn = 26 * S; xn < 38 * S; xn++) {
    if (mod(xn, 6) === 0) continue;
    const x = (xn + 0.5) / S;
    g.dot(xn, Math.round((5.6 + ((x - 32) / 6) ** 2 * 1.6) * S), C.hairHi);
  }
  return g.outline(C.ink);
}

// Face parts as native pixel art, drawn for her right side (viewer's left)
// and mirrored. Keys: K ink, L lash, s lower lid, W white, a/b/c dark, mid
// and light iris, P pupil, H catchlight.
const EYE = [
  "..KKKKK.",
  "KKKaaaKL",
  ".KaHPaWL",
  ".WbPPbW.",
  ".LcbbcL.",
  "...sss..",
];
const EYE_WOW = [EYE[0], EYE[1], ".WaaaaWL", ...EYE.slice(2)];
const EYE_SHUT = [
  "",
  "",
  "KK....L.",
  "..KKKK..",
  "...s.s..",
];
const BROW: Record<"calm" | "sad", string[]> = {
  calm: ["..bbbbbb", "bb......"],
  sad: ["......bb", "...bbb..", "bbb....."],
};
const MOUTH: Record<"smile" | "sly" | "talk" | "wow" | "sad", string[]> = {
  smile: [".L....L.", "..LLLL.."],
  sly: [".......L", "....LLL.", ".LLL...."],
  talk: [".LLLLLL.", ".MMMMMM.", "..MTTM..", "...ll..."],
  wow: ["..LLLL..", ".MMMMMM.", ".MMTTMM.", "..llll.."],
  sad: ["..LLLL..", ".L....L."],
};
const FACE_KEYS: Record<string, Color> = {
  K: C.ink, L: C.lash, s: C.skin3, W: C.white, a: C.iris0, b: C.iris1, c: C.iris2, P: C.pupil, H: C.white,
};
const MOUTH_KEYS: Record<string, Color> = { L: C.lip, M: C.mouth, T: C.tongue, l: C.lip2 };

function face(g: Pix, p: Pose): void {
  const ex = 52; // left edge of her right eye (viewer's left)
  const ey = 28; // top of the eye art
  for (const m of [false, true]) {
    if (p.blink) g.sprite(ex, ey, EYE_SHUT, FACE_KEYS, m);
    else if (p.mood === "wow") g.sprite(ex, ey - 1, EYE_WOW, FACE_KEYS, m);
    else g.sprite(ex, ey, EYE, FACE_KEYS, m);
  }
  // Brows, only where skin shows (the long bang covers one).
  const brow = p.mood === "sad" ? BROW.sad : BROW.calm;
  const by = p.mood === "wow" ? 23 : p.mood === "sad" ? 24 : 25;
  for (const m of [false, true]) g.sprite(ex, by - (m && p.mood === "sly" ? 2 : 0), brow, { b: C.hairDk }, m, C.skin);
  // Nose and the faintest blush.
  g.dot(65, 36, C.skin2);
  g.dot(64, 37, C.skin3);
  for (const m of [false, true]) g.sprite(53, 37, ["bbb"], { b: C.blush }, m, C.skin);
  // Mouth.
  const mouth = p.mood === "wow" ? MOUTH.wow : p.talk ? MOUTH.talk : p.mood === "sad" ? MOUTH.sad : p.mood === "sly" ? MOUTH.sly : MOUTH.smile;
  g.sprite(60, 41, mouth, MOUTH_KEYS);
}

export function drawBae(p: Pose): Uint32Array {
  const g = hairBack(p);
  g.over(body());
  g.over(arm(-1));
  g.over(arm(1));
  g.over(head());
  g.over(hairFront(p));
  face(g, p);
  return g.d;
}
