// A perspective pinhole camera described by orbit parameters around a target.
// Near-orthographic views (top-down, isometric) are produced with a narrow
// field of view and a large distance, so every view lives on one continuous
// parameter space and transitions never need a cut.

export interface CameraParams {
  tx: number;
  ty: number;
  tz: number;
  yaw: number; // radians, 0 = looking north (+y)
  pitch: number; // radians below the horizon, PI/2 = straight down
  fov: number; // vertical field of view, radians
  viewHalf: number; // half of the visible height (world units) at the target
  shiftX: number; // lens shift in NDC: where the target lands horizontally
  shiftY: number; // lens shift in NDC: where the target lands vertically
}

export class Camera {
  // Position and orthonormal basis.
  cx = 0;
  cy = 0;
  cz = 0;
  fx = 0;
  fy = 0;
  fz = 0;
  rx = 0;
  ry = 0;
  ux = 0;
  uy = 0;
  uz = 0;
  tanH = 1;
  aspect = 1;
  w = 1;
  h = 1;
  near = 0.05;
  params!: CameraParams;
  // Ray direction for pixel (0,0) and per-pixel increments.
  d0x = 0;
  d0y = 0;
  d0z = 0;
  dXx = 0;
  dXy = 0;
  dXz = 0;
  dYx = 0;
  dYy = 0;
  dYz = 0;

  setup(p: CameraParams, w: number, h: number): void {
    this.params = p;
    this.w = w;
    this.h = h;
    this.aspect = w / h;
    this.tanH = Math.tan(p.fov / 2);
    const dist = p.viewHalf / this.tanH;
    const cp = Math.cos(p.pitch);
    const sp = Math.sin(p.pitch);
    const sy = Math.sin(p.yaw);
    const cyw = Math.cos(p.yaw);
    this.fx = cp * sy;
    this.fy = cp * cyw;
    this.fz = -sp;
    this.rx = cyw;
    this.ry = -sy;
    // u = r x f
    this.ux = this.ry * this.fz;
    this.uy = -this.rx * this.fz;
    this.uz = this.rx * this.fy - this.ry * this.fx;
    this.cx = p.tx - this.fx * dist;
    this.cy = p.ty - this.fy * dist;
    this.cz = p.tz - this.fz * dist;
    this.near = Math.max(0.05, dist * 0.01);

    const ta = this.tanH * this.aspect;
    const th = this.tanH;
    // ndcX = (px + 0.5) / w * 2 - 1 ; ndcY = 1 - (py + 0.5) / h * 2
    const nx0 = 1 / w - 1 - p.shiftX;
    const ny0 = 1 - 1 / h - p.shiftY;
    this.d0x = this.fx + this.rx * nx0 * ta + this.ux * ny0 * th;
    this.d0y = this.fy + this.ry * nx0 * ta + this.uy * ny0 * th;
    this.d0z = this.fz + this.uz * ny0 * th;
    const sx = (2 / w) * ta;
    const syy = (-2 / h) * th;
    this.dXx = this.rx * sx;
    this.dXy = this.ry * sx;
    this.dXz = 0;
    this.dYx = this.ux * syy;
    this.dYy = this.uy * syy;
    this.dYz = this.uz * syy;
  }

  // Projects a world point. Returns false if behind the near plane.
  // Writes screen-space pixel coordinates and view depth into `out`.
  project(x: number, y: number, z: number, out: Projected): boolean {
    const vx = x - this.cx;
    const vy = y - this.cy;
    const vz = z - this.cz;
    const d = vx * this.fx + vy * this.fy + vz * this.fz;
    if (d < this.near) return false;
    const ndcX = (vx * this.rx + vy * this.ry) / (d * this.tanH * this.aspect) + this.params.shiftX;
    const ndcY = (vx * this.ux + vy * this.uy + vz * this.uz) / (d * this.tanH) + this.params.shiftY;
    out.x = ((ndcX + 1) / 2) * this.w;
    out.y = ((1 - ndcY) / 2) * this.h;
    out.d = d;
    return true;
  }

  // Screen-space bounding box of a convex planar polygon given in world
  // space, clipped against the near plane. Returns false if fully behind.
  // `xs`/`ys`/`zs` hold the polygon vertices; result written to `box`.
  polyBounds(xs: number[], ys: number[], zs: number[], box: number[]): boolean {
    const n = xs.length;
    const ta = this.tanH * this.aspect;
    let any = false;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const emit = (vx: number, vy: number, d: number) => {
      const sx = ((vx / (d * ta) + this.params.shiftX + 1) / 2) * this.w;
      const sy = ((1 - (vy / (d * this.tanH) + this.params.shiftY)) / 2) * this.h;
      if (sx < x0) x0 = sx;
      if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy;
      if (sy > y1) y1 = sy;
      any = true;
    };
    // View-space coordinates of each vertex.
    const V: number[] = [];
    for (let i = 0; i < n; i++) {
      const vx = xs[i] - this.cx;
      const vy = ys[i] - this.cy;
      const vz = zs[i] - this.cz;
      V.push(vx * this.rx + vy * this.ry, vx * this.ux + vy * this.uy + vz * this.uz, vx * this.fx + vy * this.fy + vz * this.fz);
    }
    const near = this.near;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = V[i * 3], ay = V[i * 3 + 1], ad = V[i * 3 + 2];
      const bx = V[j * 3], by = V[j * 3 + 1], bd = V[j * 3 + 2];
      if (ad >= near) emit(ax, ay, ad);
      if (ad >= near !== bd >= near) {
        const t = (near - ad) / (bd - ad);
        emit(ax + (bx - ax) * t, ay + (by - ay) * t, near);
      }
    }
    box[0] = x0;
    box[1] = y0;
    box[2] = x1;
    box[3] = y1;
    return any;
  }

  // Pixels per world unit at view depth d.
  scaleAt(d: number): number {
    return this.h / (2 * d * this.tanH);
  }

  // Intersects the ray through a (fractional) pixel with the plane z = h.
  pickPlane(px: number, py: number, h: number): { x: number; y: number } | null {
    const fx = px - 0.5;
    const fy = py - 0.5;
    const dx = this.d0x + this.dXx * fx + this.dYx * fy;
    const dy = this.d0y + this.dXy * fx + this.dYy * fy;
    const dz = this.d0z + this.dXz * fx + this.dYz * fy;
    if (dz > -1e-6) return null;
    const t = (h - this.cz) / dz;
    return { x: this.cx + t * dx, y: this.cy + t * dy };
  }
}

export interface Projected {
  x: number;
  y: number;
  d: number;
}
