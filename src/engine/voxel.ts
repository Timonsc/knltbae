import { type Color, shade } from "./color.ts";

// Authoring format: a dense voxel grid. Models are built procedurally with
// the helpers below, then baked into a sprite stack (one texture per layer).
export class VoxelModel {
  readonly data: Uint32Array;
  constructor(
    readonly w: number,
    readonly d: number,
    readonly h: number,
  ) {
    this.data = new Uint32Array(w * d * h);
  }

  inside(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.d && z < this.h;
  }

  get(x: number, y: number, z: number): Color {
    return this.inside(x, y, z) ? this.data[x + y * this.w + z * this.w * this.d] : 0;
  }

  set(x: number, y: number, z: number, c: Color): void {
    if (this.inside(x, y, z)) this.data[x + y * this.w + z * this.w * this.d] = c;
  }

  // Inclusive box. `c` can be a color or a function of the voxel position.
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, c: Paint): void {
    for (let z = Math.max(0, z0); z <= Math.min(this.h - 1, z1); z++)
      for (let y = Math.max(0, y0); y <= Math.min(this.d - 1, y1); y++)
        for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++) this.paint(x, y, z, c);
  }

  ellipsoid(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: Paint): void {
    for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx;
          const dy = (y + 0.5 - cy) / ry;
          const dz = (z + 0.5 - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1) this.paint(x, y, z, c);
        }
  }

  // Vertical cylinder from z0 to z1 inclusive.
  cylinder(cx: number, cy: number, r: number, z0: number, z1: number, c: Paint): void {
    for (let z = z0; z <= z1; z++)
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          if (dx * dx + dy * dy <= r * r) this.paint(x, y, z, c);
        }
  }

  private paint(x: number, y: number, z: number, c: Paint): void {
    const v = typeof c === "number" ? c : c(x, y, z, this.get(x, y, z));
    if (v !== -1) this.set(x, y, z, v);
  }
}

// A paint function may return -1 to leave the voxel untouched (or 0 to erase).
export type Paint = Color | ((x: number, y: number, z: number, prev: Color) => Color | -1);

// Runtime format: each layer is a w*d texture; layer k covers heights
// [k*voxel, (k+1)*voxel). Bounds are the opaque texel extents per layer.
export interface StackModel {
  w: number;
  d: number;
  h: number;
  voxel: number; // world units per voxel
  layers: Uint32Array[];
  bounds: (LayerBounds | null)[];
  radius: number; // world-space bounding radius from the base center
  height: number; // world-space height
}

export interface LayerBounds {
  x0: number;
  y0: number;
  x1: number; // exclusive
  y1: number; // exclusive
}

export interface BakeOptions {
  voxel: number;
  // Direction towards the sun in model space (x, y), for side shading.
  sunX?: number;
  sunY?: number;
  // Darken lower layers a bit (fake ambient occlusion).
  ao?: number;
}

// Bakes simple lighting into the voxel colors: top faces are bright,
// sun-facing sides medium, shadowed sides dark, and lower voxels slightly
// darker. Sprite stacking only ever shows a voxel's color, so this is
// where the 3D shape reads from.
export function bake(m: VoxelModel, o: BakeOptions): StackModel {
  const sx = Math.sign(o.sunX ?? -0.6);
  const sy = Math.sign(o.sunY ?? -0.8);
  const ao = o.ao ?? 0.18;
  const layers: Uint32Array[] = [];
  const bounds: (LayerBounds | null)[] = [];
  for (let z = 0; z < m.h; z++) {
    const tex = new Uint32Array(m.w * m.d);
    let x0 = m.w;
    let y0 = m.d;
    let x1 = 0;
    let y1 = 0;
    for (let y = 0; y < m.d; y++)
      for (let x = 0; x < m.w; x++) {
        const c = m.get(x, y, z);
        if (!c) continue;
        let f = 1;
        if (m.get(x, y, z + 1)) {
          // Only visible from the side.
          const litX = !m.get(x + sx, y, z);
          const litY = !m.get(x, y + sy, z);
          const darkX = !m.get(x - sx, y, z);
          const darkY = !m.get(x, y - sy, z);
          if (litX || litY) f = 0.86;
          else if (darkX || darkY) f = 0.66;
          else f = 0.6;
        } else {
          // Top face: tiny bevel highlight on exposed edges.
          const edge = !m.get(x + sx, y, z) || !m.get(x, y + sy, z);
          f = edge ? 1.06 : 1;
        }
        f *= 1 - ao * (1 - z / Math.max(1, m.h - 1));
        tex[x + y * m.w] = shade(c, f);
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x + 1 > x1) x1 = x + 1;
        if (y + 1 > y1) y1 = y + 1;
      }
    layers.push(tex);
    bounds.push(x1 > x0 ? { x0, y0, x1, y1 } : null);
  }
  const hw = (m.w * o.voxel) / 2;
  const hd = (m.d * o.voxel) / 2;
  const height = m.h * o.voxel;
  return {
    w: m.w,
    d: m.d,
    h: m.h,
    voxel: o.voxel,
    layers,
    bounds,
    radius: Math.sqrt(hw * hw + hd * hd + height * height),
    height,
  };
}
