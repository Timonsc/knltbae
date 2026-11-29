// A low-resolution color + depth buffer that is blitted 1:1 into a canvas,
// which CSS then upscales with nearest-neighbour filtering.

export class FrameBuffer {
  w = 0;
  h = 0;
  color = new Uint32Array(0);
  depth = new Float32Array(0);
  // World-space ground hit per pixel (valid where ground[i] === 1);
  // used for dynamic shadows that fall on the ground.
  gx = new Float32Array(0);
  gy = new Float32Array(0);
  ground = new Uint8Array(0);
  private image: ImageData | null = null;
  private ctx: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas not supported");
    this.ctx = ctx;
  }

  resize(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    this.image = this.ctx.createImageData(w, h);
    this.color = new Uint32Array(this.image.data.buffer);
    const n = w * h;
    this.depth = new Float32Array(n);
    this.gx = new Float32Array(n);
    this.gy = new Float32Array(n);
    this.ground = new Uint8Array(n);
  }

  present(): void {
    if (this.image) this.ctx.putImageData(this.image, 0, 0);
  }
}
