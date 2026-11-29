import type { RatingPoint } from "../data/types.ts";

// A chunky pixel line chart of rating history. The y axis is inverted
// (lower rating = better = higher on the chart).
export function drawRatingChart(canvas: HTMLCanvasElement, history: RatingPoint[]): void {
  const W = 150;
  const H = 64;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff8ea";
  ctx.fillRect(0, 0, W, H);
  if (history.length < 2) {
    ctx.fillStyle = "#2b1d3a";
    ctx.fillText("not enough data", 30, 34);
    return;
  }
  const vals = history.flatMap((h) => [h.singles, h.doubles]).filter((v): v is number => v != null);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  const pad = Math.max(0.05, (hi - lo) * 0.12);
  lo -= pad;
  hi += pad;
  const t0 = new Date(history[0].date).getTime();
  const t1 = new Date(history[history.length - 1].date).getTime();
  const X = (d: string) => 3 + Math.round(((new Date(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - 7));
  const Y = (v: number) => 3 + Math.round(((v - lo) / (hi - lo)) * (H - 7));

  // Dotted grid every 0.1 rating.
  ctx.fillStyle = "#e6d8bf";
  for (let r = Math.ceil(lo * 10) / 10; r <= hi; r += 0.1) {
    const y = Y(r);
    for (let x = 0; x < W; x += 3) ctx.fillRect(x, y, 1, 1);
  }
  const plot = (key: "singles" | "doubles", color: string) => {
    ctx.fillStyle = color;
    let prev: [number, number] | null = null;
    for (const h of history) {
      const v = h[key];
      if (v == null) continue;
      const pt: [number, number] = [X(h.date), Y(v)];
      if (prev) line(ctx, prev[0], prev[1], pt[0], pt[1]);
      prev = pt;
    }
    if (prev) ctx.fillRect(prev[0] - 1, prev[1] - 1, 3, 3);
  };
  plot("doubles", "#2ec4b6");
  plot("singles", "#ff4f9a");
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    ctx.fillRect(x0, y0, 2, 2);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x0 += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y0 += sy;
    }
  }
}
