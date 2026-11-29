import type { Line, Mood } from "../data/lines.ts";
import { H, type Pose, S, W, drawBae } from "./portrait.ts";

// The club's resident tennis bae: the portrait (see portrait.ts) plus the
// typewriter speech bubble queue, blinking and moods.

// Seconds of silence before she pipes up again on her own.
const IDLE_FIRST = 12;
const IDLE_MIN = 20;
const IDLE_SPREAD = 15;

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
  private quiet = 0; // seconds without a line on screen
  private idleAfter = IDLE_FIRST;
  onLine?: (l: Line) => void;
  // Asked for something to say after a quiet spell (undefined: stay quiet).
  idle?: () => Line | undefined;
  // Asked for something to say when she's tapped (undefined: just advance).
  poke?: () => Line | undefined;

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
    // Tapping her (not the bubble) gets a fresh line right away.
    canvas.addEventListener("click", () => {
      const l = this.poke?.();
      if (l) this.say([l], true);
      else this.advance();
    });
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
    if (this.current || this.queue.length) this.quiet = 0;
    else if ((this.quiet += dt) > this.idleAfter) {
      this.quiet = 0;
      this.idleAfter = IDLE_MIN + Math.random() * IDLE_SPREAD;
      const l = this.idle?.();
      if (l) this.queue.push(l);
    }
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
        const base = drawBae(pose);
        px = new Uint32Array(W * H);
        // Bob: shift the whole figure by one pixel.
        px.set(base.subarray(0, W * (H - bob * S)), W * bob * S);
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
