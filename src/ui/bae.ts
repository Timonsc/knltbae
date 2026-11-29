import { type Color, hex } from "../engine/color.ts";
import type { Line, Mood } from "../data/lines.ts";

// The club's resident tennis bae: a procedurally drawn 48x64 pixel portrait
// with idle bob, blinking, a swaying ponytail, talking mouth and moods.

const W = 48;
const H = 64;
const C = {
  ink: hex("#2b1d3a"),
  skin: hex("#f6c7a1"),
  skin2: hex("#e3a17c"),
  blush: hex("#ff8fb1"),
  hair: hex("#b4442f"),
  hairHi: hex("#e0703f"),
  hairDk: hex("#7a2a20"),
  visor: hex("#ff4f9a"),
  visorDk: hex("#d63a7f"),
  iris: hex("#3a2a6a"),
  white: hex("#ffffff"),
  shirt: hex("#ffffff"),
  shirt2: hex("#d7e0f0"),
  teal: hex("#2ec4b6"),
  lip: hex("#d9466f"),
  mouth: hex("#7a2040"),
  frame: hex("#ff9f1c"),
  frameDk: hex("#d9800f"),
  strings: hex("#fff6d8"),
  stringsGap: hex("#9fd8ff"),
  grip: hex("#3a2a6a"),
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
  thickLine(x0: number, y0: number, x1: number, y1: number, r: number, c: Color): void {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.ellipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r, c);
    }
  }
  outline(c: Color): void {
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
  }
}

interface Pose {
  mood: Mood;
  blink: boolean;
  talk: boolean;
  sway: number; // -1..1 ponytail sway
}

function draw(p: Pose): Uint32Array {
  const g = new Pix();
  // Ponytail behind the head.
  const sw = p.sway * 1.5;
  g.thickLine(15, 13, 10 + sw, 22, 3.2, C.hair);
  g.thickLine(10 + sw, 22, 8 + sw * 1.6, 33, 2.4, C.hair);
  g.thickLine(8 + sw * 1.6, 33, 9 + sw * 2, 38, 1.4, C.hairDk);
  g.thickLine(13, 15, 10 + sw, 23, 0.8, C.hairHi);
  g.rect(14, 12, 16, 14, C.visor); // scrunchie

  // Racket over the right shoulder (behind the torso edge).
  g.ellipse(40, 24, 6.5, 8.5, (x, y) => (x % 2 === 0 || y % 2 === 0 ? C.strings : C.stringsGap));
  g.ring(40, 24, 6.5, 8.5, 1.4, C.frame);
  g.thickLine(38.5, 32, 37, 40, 0.9, C.frameDk);

  // Torso: white polo with teal trim.
  g.ellipse(25, 47, 16, 13, (x) => (x < 15 ? C.shirt2 : C.shirt));
  g.rect(9, 47, 41, 63, C.shirt);
  g.rect(9, 47, 14, 63, C.shirt2);
  g.rect(10, 40, 13, 41, C.teal); // sleeve trims
  g.rect(37, 40, 40, 41, C.teal);
  // Neck.
  g.rect(21, 28, 28, 35, C.skin);
  g.rect(21, 28, 22, 35, C.skin2);
  // Collar.
  for (let i = 0; i < 4; i++) {
    g.set(20 + i, 34 + i, C.teal);
    g.set(21 + i, 34 + i, C.teal);
    g.set(29 - i, 34 + i, C.teal);
    g.set(28 - i, 34 + i, C.teal);
  }
  g.rect(24, 37, 25, 37, C.skin);
  g.rect(25, 38, 25, 44, C.shirt2);
  g.set(26, 40, C.shirt2);
  // Logo: a tiny tennis ball.
  g.rect(32, 46, 33, 47, hex("#d8f53c"));
  // Hand + grip in front of the shoulder.
  g.thickLine(37, 40, 35.5, 52, 1.1, C.grip);
  g.ellipse(36, 50, 2.4, 2.8, C.skin);
  g.rect(34, 53, 38, 54, C.teal); // wristband
  g.rect(34, 55, 38, 63, C.skin);
  g.rect(34, 55, 35, 63, C.skin2);

  // Head.
  g.ellipse(25, 20, 9, 10, (x) => (x < 18 ? C.skin2 : C.skin));
  g.rect(15, 20, 16, 23, C.skin2); // ear
  g.set(15, 25, C.gold);
  g.set(15, 26, C.gold);
  // Hair cap + bangs.
  g.ellipse(25, 15, 10, 6.5, (_x, y) => (y <= 16 ? C.hair : 0));
  for (let x = 17; x <= 33; x++) {
    const len = [2, 3, 1, 2, 3, 2, 1, 3, 2, 1, 2, 3, 1, 2, 2, 1, 2][x - 17];
    for (let y = 16; y < 16 + len; y++) g.set(x, y, x % 3 === 0 ? C.hairDk : C.hair);
  }
  g.rect(15, 15, 17, 27, C.hair); // side lock
  g.rect(16, 18, 16, 28, C.hairHi);
  g.rect(20, 11, 27, 11, C.hairHi);
  // Visor band + brim pointing right/forward.
  g.rect(15, 12, 34, 13, C.visor);
  g.rect(26, 14, 39, 14, C.visorDk);
  g.rect(28, 13, 40, 13, C.visor);

  // Eyes.
  const eye = (x: number, wink: boolean) => {
    if (p.blink || wink) {
      g.rect(x - 1, 21, x + 2, 21, C.ink);
      g.set(x - 1, 20, C.ink);
      return;
    }
    g.rect(x - 1, 19, x + 2, 19, C.ink); // lashes
    g.set(x + 3, 18, C.ink);
    g.rect(x, 20, x + 1, 22, C.iris);
    g.set(x, 20, C.white);
    g.set(x - 1, 21, C.white);
  };
  eye(20, false);
  eye(28, p.mood === "wink");
  // Brows.
  const browY = p.mood === "wow" ? 16 : p.mood === "sad" ? 18 : 17;
  g.rect(19, browY, 22, browY, C.hairDk);
  g.rect(27, browY, 30, browY, C.hairDk);
  if (p.mood === "sad") {
    g.set(22, browY - 1, C.hairDk);
    g.set(27, browY - 1, C.hairDk);
  }
  // Nose, blush.
  g.set(26, 23, C.skin2);
  g.set(25, 24, C.skin2);
  g.rect(19, 24, 21, 24, C.blush);
  g.rect(30, 24, 32, 24, C.blush);
  // Mouth.
  if (p.talk || p.mood === "wow") {
    const open = p.mood === "wow" ? 2 : 1;
    g.rect(24, 26, 27, 26 + open, C.mouth);
    g.rect(25, 26 + open, 26, 26 + open, C.lip);
  } else if (p.mood === "sad") {
    g.rect(24, 27, 27, 27, C.lip);
    g.set(23, 28, C.lip);
    g.set(28, 28, C.lip);
  } else {
    g.set(23, 26, C.lip);
    g.rect(24, 27, 27, 27, C.lip);
    g.set(28, 26, C.lip);
  }
  g.outline(C.ink);
  return g.d;
}

export class Bae {
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private cache = new Map<string, Uint32Array>();
  private queue: Line[] = [];
  private current: Line | null = null;
  private shown = 0; // characters typed
  private hold = 0;
  private mood: Mood = "happy";
  private nextBlink = 2;
  private blinkT = 0;
  private lastKey = "";
  onLine?: (l: Line) => void;

  constructor(
    canvas: HTMLCanvasElement,
    private bubble: HTMLElement,
    private textEl: HTMLElement,
  ) {
    canvas.width = W;
    canvas.height = H;
    this.ctx = canvas.getContext("2d")!;
    this.img = this.ctx.createImageData(W, H);
    bubble.addEventListener("click", () => this.advance());
    canvas.addEventListener("click", () => this.advance());
  }

  say(lines: Line[], interrupt = false): void {
    if (interrupt) {
      this.queue = [...lines];
      this.current = null;
    } else this.queue.push(...lines);
  }

  get typing(): boolean {
    return !!this.current && this.shown < this.current.text.length;
  }

  advance(): void {
    if (this.current && this.shown < this.current.text.length) {
      this.shown = this.current.text.length;
      this.render();
      return;
    }
    this.current = null;
  }

  update(dt: number, time: number): void {
    if (!this.current && this.queue.length) {
      this.current = this.queue.shift()!;
      this.shown = 0;
      this.hold = 0;
      this.mood = this.current.mood;
      this.bubble.classList.add("show");
      this.onLine?.(this.current);
    }
    if (this.current) {
      if (this.shown < this.current.text.length) {
        this.shown = Math.min(this.current.text.length, this.shown + dt * 45);
      } else {
        this.hold += dt;
        // Auto-advance after a reading pause.
        if (this.hold > 3 + this.current.text.length / 25) this.current = null;
      }
      this.textEl.textContent = this.current?.text.slice(0, Math.floor(this.shown)) ?? this.textEl.textContent;
    }
    if (!this.current && !this.queue.length) this.bubble.classList.remove("show");

    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.blinkT = 0.12;
      this.nextBlink = 2 + Math.random() * 3;
    }
    this.blinkT -= dt;
    const pose: Pose = {
      mood: this.mood,
      blink: this.blinkT > 0,
      talk: this.typing && Math.floor(time * 10) % 2 === 0,
      sway: Math.round(Math.sin(time * 2.2) * 2) / 2,
    };
    const bob = Math.floor(time * 1.6) % 2;
    const key = `${pose.mood}${pose.blink}${pose.talk}${pose.sway}${bob}`;
    if (key !== this.lastKey) {
      this.lastKey = key;
      let px = this.cache.get(key);
      if (!px) {
        const base = draw(pose);
        px = new Uint32Array(W * H);
        // Bob: shift the whole figure by one pixel.
        px.set(base.subarray(0, W * (H - bob)), W * bob);
        this.cache.set(key, px);
      }
      new Uint32Array(this.img.data.buffer).set(px);
      this.ctx.putImageData(this.img, 0, 0);
    }
  }

  private render(): void {
    if (this.current) this.textEl.textContent = this.current.text.slice(0, Math.floor(this.shown));
  }
}
