import type { Color } from "./color.ts";
import type { FrameBuffer } from "./framebuffer.ts";

// 3x5 pixel font. Each glyph is 5 rows of 3 columns ("#" = on).
const G: Record<string, string[]> = {
  "A": [".#.", "#.#", "###", "#.#", "#.#"],
  "B": ["##.", "#.#", "##.", "#.#", "##."],
  "C": [".##", "#..", "#..", "#..", ".##"],
  "D": ["##.", "#.#", "#.#", "#.#", "##."],
  "E": ["###", "#..", "##.", "#..", "###"],
  "F": ["###", "#..", "##.", "#..", "#.."],
  "G": [".##", "#..", "#.#", "#.#", ".##"],
  "H": ["#.#", "#.#", "###", "#.#", "#.#"],
  "I": ["###", ".#.", ".#.", ".#.", "###"],
  "J": ["..#", "..#", "..#", "#.#", ".#."],
  "K": ["#.#", "#.#", "##.", "#.#", "#.#"],
  "L": ["#..", "#..", "#..", "#..", "###"],
  "M": ["#.#", "###", "###", "#.#", "#.#"],
  "N": ["##.", "#.#", "#.#", "#.#", "#.#"],
  "O": [".#.", "#.#", "#.#", "#.#", ".#."],
  "P": ["##.", "#.#", "##.", "#..", "#.."],
  "Q": [".#.", "#.#", "#.#", "##.", ".##"],
  "R": ["##.", "#.#", "##.", "#.#", "#.#"],
  "S": [".##", "#..", ".#.", "..#", "##."],
  "T": ["###", ".#.", ".#.", ".#.", ".#."],
  "U": ["#.#", "#.#", "#.#", "#.#", "###"],
  "V": ["#.#", "#.#", "#.#", "#.#", ".#."],
  "W": ["#.#", "#.#", "###", "###", "#.#"],
  "X": ["#.#", "#.#", ".#.", "#.#", "#.#"],
  "Y": ["#.#", "#.#", ".#.", ".#.", ".#."],
  "Z": ["###", "..#", ".#.", "#..", "###"],
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["##.", "..#", ".#.", "#..", "###"],
  "3": ["##.", "..#", ".#.", "..#", "##."],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "##.", "..#", "##."],
  "6": [".##", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", ".#.", ".#.", ".#."],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "##."],
  " ": ["...", "...", "...", "...", "..."],
  ".": ["...", "...", "...", "...", ".#."],
  ",": ["...", "...", "...", ".#.", "#.."],
  "!": [".#.", ".#.", ".#.", "...", ".#."],
  "?": ["##.", "..#", ".#.", "...", ".#."],
  "-": ["...", "...", "###", "...", "..."],
  "+": ["...", ".#.", "###", ".#.", "..."],
  ":": ["...", ".#.", "...", ".#.", "..."],
  "'": [".#.", ".#.", "...", "...", "..."],
  "/": ["..#", "..#", ".#.", "#..", "#.."],
  "<": ["..#", ".#.", "#..", ".#.", "..#"],
  ">": ["#..", ".#.", "..#", ".#.", "#.."],
  "(": [".#.", "#..", "#..", "#..", ".#."],
  ")": [".#.", "..#", "..#", "..#", ".#."],
};

const GLYPHS: Record<string, Uint8Array> = {};
for (const [k, rows] of Object.entries(G)) GLYPHS[k] = Uint8Array.from(rows.join(""), (ch) => (ch === "#" ? 1 : 0));


export function textWidth(s: string, scale = 1): number {
  return Math.max(0, s.length * 4 - 1) * scale;
}

// Draws text with a 1px outline. (x, y) is the top-left corner.
export function drawText(
  fb: FrameBuffer,
  s: string,
  x: number,
  y: number,
  fg: Color,
  outline: Color,
  scale = 1,
): void {
  const up = s.toUpperCase();
  x = Math.round(x);
  y = Math.round(y);
  // Outline first, then fill.
  for (let pass = 0; pass < 2; pass++) {
    let cx = x;
    for (const ch of up) {
      const g = GLYPHS[ch] ?? GLYPHS["?"];
      for (let gy = 0; gy < 5; gy++)
        for (let gx = 0; gx < 3; gx++) {
          if (!g[gx + gy * 3]) continue;
          const px = cx + gx * scale;
          const py = y + gy * scale;
          if (pass === 0) {
            for (let oy = -1; oy <= scale; oy++)
              for (let ox = -1; ox <= scale; ox++) put(fb, px + ox, py + oy, outline);
          } else {
            for (let oy = 0; oy < scale; oy++)
              for (let ox = 0; ox < scale; ox++) put(fb, px + ox, py + oy, fg);
          }
        }
      cx += 4 * scale;
    }
  }
}

export function put(fb: FrameBuffer, x: number, y: number, c: Color): void {
  if (x < 0 || y < 0 || x >= fb.w || y >= fb.h) return;
  fb.color[x + y * fb.w] = c;
}

export function fillRect(fb: FrameBuffer, x: number, y: number, w: number, h: number, c: Color): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(fb.w, Math.round(x + w));
  const y1 = Math.min(fb.h, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) fb.color.fill(c, x0 + yy * fb.w, x1 + yy * fb.w);
}
