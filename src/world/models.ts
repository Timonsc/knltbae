import { type Color, P, hex, mix, shade } from "../engine/color.ts";
import { hash2, mulberry32 } from "../engine/rng.ts";
import { VoxelModel } from "../engine/voxel.ts";

// Every builder returns a voxel model plus its voxel size in meters.
export interface Built {
  vm: VoxelModel;
  voxel: number;
  ao?: number;
}

const jitter = (c: Color, x: number, y: number, z: number, amt = 0.08) =>
  shade(c, 1 - amt + hash2(x * 31 + z * 7, y * 17 - z * 3) * amt * 2);

// Cherry tree in full bloom: a twisted dark trunk under wide pink clouds.
export function sakura(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(21, 21, 20);
  const bark = hex("#5a3a32");
  const trunkTop = 6 + Math.floor(r() * 2);
  for (let z = 0; z <= trunkTop; z++) vm.cylinder(10.5 + Math.sin(z * 0.5 + seed) * 0.8, 10.5, z < 2 ? 1.6 : 1.1, z, z, (x, y, zz) => jitter(bark, x, y, zz));
  // Branches fanning out to the blossom clouds.
  const blobs = 5 + Math.floor(r() * 3);
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + r() * 0.6;
    const reach = 3 + r() * 4;
    const cx = 10.5 + Math.cos(a) * reach;
    const cy = 10.5 + Math.sin(a) * reach;
    const cz = trunkTop + 3 + r() * 5;
    for (let t = 0; t <= 1; t += 0.1)
      vm.set(Math.floor(10.5 + (cx - 10.5) * t), Math.floor(10.5 + (cy - 10.5) * t), Math.floor(trunkTop + (cz - 1 - trunkTop) * t), bark);
    const rad = 3 + r() * 2;
    vm.ellipsoid(cx, cy, cz, rad * 1.15, rad * 1.15, rad * 0.75, (x, y, z) => {
      const n = hash2(x * 13 + z * 3, y * 7 - z * 11);
      if (n > 0.93) return P.white;
      const base = n > 0.7 ? P.sakuraLight : n < 0.16 ? P.sakuraDark : P.sakura;
      return mix(base, P.sakuraLight, Math.max(0, (z - trunkTop - 3) / 10) * 0.4);
    });
  }
  return { vm, voxel: 0.36, ao: 0.3 };
}

// Japanese black pine: a leaning trunk with flat, cloud-pruned needle pads.
export function pine(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(19, 19, 20);
  const lean = r() > 0.5 ? 1 : -1;
  const ox = (z: number) => 9.5 + lean * (Math.sin(z * 0.22) * 2.5 + z * 0.12);
  for (let z = 0; z < 16; z++) vm.cylinder(ox(z), 9.5, z < 2 ? 1.5 : 1, z, z, (x, y, zz) => jitter(hex("#6b4a3a"), x, y, zz, 0.12));
  const pads = [
    [ox(15), 9.5, 16.5, 3.6],
    [ox(10) - lean * 4, 8 + r() * 3, 11.5, 3.2],
    [ox(12) + lean * 3.5, 10 + r() * 2, 13.5, 2.8],
    [ox(7) + lean * 4.5, 9 + r() * 2, 8.5, 2.6],
  ];
  for (const [cx, cy, cz, rad] of pads) {
    for (let t = 0; t <= 1; t += 0.12) vm.set(Math.floor(ox(cz - 2) + (cx - ox(cz - 2)) * t), Math.floor(9.5 + (cy - 9.5) * t), Math.floor(cz - 1), hex("#6b4a3a"));
    vm.ellipsoid(cx, cy, cz, rad, rad * 0.9, 1.5, (x, y, z) => {
      const n = hash2(x * 5 + z * 9, y * 11);
      return n > 0.8 ? hex("#4f9e6a") : n < 0.2 ? P.pineDark : P.pine;
    });
  }
  return { vm, voxel: 0.38, ao: 0.35 };
}

// Coconut palm with a curving ringed trunk and drooping fronds.
export function palm(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(25, 25, 30);
  const a = r() * Math.PI * 2;
  const lean = 3 + r() * 3;
  const top = 22 + Math.floor(r() * 4);
  const tx = (z: number) => 12.5 + Math.cos(a) * lean * (z / top) ** 2;
  const ty = (z: number) => 12.5 + Math.sin(a) * lean * (z / top) ** 2;
  for (let z = 0; z <= top; z++) vm.cylinder(tx(z), ty(z), z < 3 ? 1.3 : 0.95, z, z, z % 3 === 0 ? shade(P.palmTrunk, 0.78) : P.palmTrunk);
  const cx = tx(top);
  const cy = ty(top);
  const fronds = 7 + Math.floor(r() * 3);
  for (let i = 0; i < fronds; i++) {
    const fa = (i / fronds) * Math.PI * 2 + r() * 0.4;
    const len = 8 + r() * 3;
    const lift = 1.5 + r() * 1.5;
    for (let s = 0; s <= len; s += 0.4) {
      const t = s / len;
      const x = cx + Math.cos(fa) * s;
      const y = cy + Math.sin(fa) * s;
      const z = top + 1 + lift * 4 * t * (1 - t) * 0.6 - t * t * 6;
      const wdt = Math.sin(Math.PI * Math.min(1, t * 1.3)) * 1.6;
      for (let w = -wdt; w <= wdt; w += 0.5) {
        const px = x - Math.sin(fa) * w;
        const py = y + Math.cos(fa) * w;
        const edge = Math.abs(w) > wdt - 0.6;
        vm.set(Math.floor(px), Math.floor(py), Math.floor(z - Math.abs(w) * 0.35), edge ? P.frondDark : P.frond);
      }
    }
  }
  for (let i = 0; i < 3; i++) vm.ellipsoid(cx + Math.cos(i * 2.1) * 1.2, cy + Math.sin(i * 2.1) * 1.2, top - 0.5, 0.9, 0.9, 0.9, hex("#7a5532"));
  return { vm, voxel: 0.3, ao: 0.25 };
}

// Japanese cedar (sugi): a tall straight trunk under stacked dark-green
// tiers narrowing to a spire.
export function cedar(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(13, 13, 34);
  const top = 28 + Math.floor(r() * 5);
  for (let z = 0; z < top - 4; z++) vm.cylinder(6.5, 6.5, z < 2 ? 1.3 : 0.9, z, z, (x, y, zz) => jitter(hex("#6a4433"), x, y, zz, 0.1));
  const dark = hex("#1f5a3a");
  const mid = hex("#28704a");
  const lite = hex("#3a8a58");
  for (let z = 7; z <= top; z++) {
    const t = (z - 7) / (top - 7);
    // Tiers: the radius swells and pulls back every few layers.
    const tier = 0.75 + 0.25 * Math.abs(Math.sin(z * 0.85 + seed));
    const rad = (1 - t) * 5.6 * tier + 0.6;
    vm.cylinder(6.5 + Math.sin(z * 0.4 + seed) * 0.3, 6.5, rad, z, z, (x, y, zz) => {
      const n = hash2(x * 7 + zz * 3, y * 5 - zz);
      return n > 0.85 ? lite : n < 0.35 ? dark : mid;
    });
  }
  return { vm, voxel: 0.36, ao: 0.4 };
}

// Broadleaf camphor tree: a thick trunk under a big, dense, dark dome.
export function camphor(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(27, 27, 24);
  const bark = hex("#5e4636");
  const trunkTop = 7 + Math.floor(r() * 3);
  for (let z = 0; z <= trunkTop; z++) vm.cylinder(13.5, 13.5, z < 2 ? 2.1 : 1.5, z, z, (x, y, zz) => jitter(bark, x, y, zz, 0.12));
  const leaf = [hex("#245e34"), hex("#2e7a3c"), hex("#3a8c44"), hex("#4ea052")];
  const blobs = 6 + Math.floor(r() * 3);
  for (let i = 0; i < blobs; i++) {
    const a = (i / blobs) * Math.PI * 2 + r() * 0.5;
    const reach = i === 0 ? 0 : 3 + r() * 4;
    const cx = 13.5 + Math.cos(a) * reach;
    const cy = 13.5 + Math.sin(a) * reach;
    const cz = trunkTop + 4 + r() * 5 + (i === 0 ? 3 : 0);
    for (let t = 0; t <= 1; t += 0.1) vm.set(Math.floor(13.5 + (cx - 13.5) * t), Math.floor(13.5 + (cy - 13.5) * t), Math.floor(trunkTop + (cz - 2 - trunkTop) * t), bark);
    const rad = 4 + r() * 2;
    vm.ellipsoid(cx, cy, cz, rad, rad, rad * 0.75, (x, y, z) => {
      const n = hash2(x * 11 + z * 5, y * 13 - z * 7);
      const k = Math.min(3, Math.max(0, Math.floor(n * 3 + (z - cz) / rad)));
      return leaf[k];
    });
  }
  return { vm, voxel: 0.36, ao: 0.4 };
}

// Japanese maple (momiji): a slim, branching trunk with airy red-orange
// layers of leaves.
export function maple(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(19, 19, 15);
  const bark = hex("#5a3a32");
  for (let z = 0; z <= 5; z++) vm.cylinder(9.5, 9.5, z < 1 ? 1.2 : 0.8, z, z, bark);
  const leaf = [hex("#c8322e"), hex("#e0482f"), hex("#f0743a"), hex("#a82a34")];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r() * 0.7;
    const reach = 2 + r() * 4;
    const cx = 9.5 + Math.cos(a) * reach;
    const cy = 9.5 + Math.sin(a) * reach;
    const cz = 7 + r() * 5;
    for (let t = 0; t <= 1; t += 0.12) vm.set(Math.floor(9.5 + (cx - 9.5) * t), Math.floor(9.5 + (cy - 9.5) * t), Math.floor(5 + (cz - 6) * t), bark);
    vm.ellipsoid(cx, cy, cz, 3.2 + r(), 3.2 + r(), 1.8, (x, y, z) => {
      const n = hash2(x * 9 + z * 13, y * 3 + z);
      if (n < 0.18) return 0; // airy, lacy foliage
      return leaf[Math.floor(hash2(x + z * 5, y * 11) * leaf.length)];
    });
  }
  return { vm, voxel: 0.34, ao: 0.25 };
}

// A clump of bamboo: tall jointed culms with feathery leaf sprays near the top.
export function bamboo(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(15, 15, 44);
  const culm = hex("#8fbf4a");
  const node = hex("#6a9a38");
  const leaf = [hex("#5fae48"), hex("#7cc456"), hex("#4a9a40")];
  const stems = 7 + Math.floor(r() * 5);
  for (let i = 0; i < stems; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 4;
    const x0 = 7.5 + Math.cos(a) * d;
    const y0 = 7.5 + Math.sin(a) * d;
    const h = 28 + Math.floor(r() * 14);
    const lx = Math.cos(a) * (0.6 + r());
    const ly = Math.sin(a) * (0.6 + r());
    for (let z = 0; z < h; z++) {
      const t = (z / h) ** 2;
      const x = Math.floor(x0 + lx * t * 2);
      const y = Math.floor(y0 + ly * t * 2);
      vm.set(x, y, z, z % 6 === 0 ? node : culm);
      // Leaf sprays off the upper nodes.
      if (z > h * 0.45 && z % 3 === 0)
        for (let k = 0; k < 5; k++) {
          const la = r() * Math.PI * 2;
          const lr = 1 + r() * 2.5;
          vm.set(Math.floor(x + Math.cos(la) * lr), Math.floor(y + Math.sin(la) * lr), z - (lr > 2 ? 1 : 0), leaf[k % 3]);
        }
    }
  }
  return { vm, voxel: 0.3, ao: 0.2 };
}

// Low ground cover: a fern or a tuft of tall grass.
export function fern(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(9, 9, 5);
  const greens = seed % 2 ? [hex("#2f8a3e"), hex("#3fa046"), hex("#57b64c")] : [hex("#6aa84a"), hex("#8cbf52"), hex("#5a9a42")];
  const fronds = 6 + Math.floor(r() * 4);
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + r() * 0.5;
    const len = 2.5 + r() * 1.8;
    for (let s = 0; s <= len; s += 0.5) {
      const t = s / len;
      vm.set(Math.floor(4.5 + Math.cos(a) * s), Math.floor(4.5 + Math.sin(a) * s), Math.floor(4 * t * (1 - t) * 2.2), greens[(i + Math.floor(s)) % 3]);
    }
  }
  return { vm, voxel: 0.3, ao: 0.2 };
}

// Hydrangea: a round bush covered in big blue-violet flower heads.
export function hydrangea(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(11, 11, 7);
  const heads = seed % 2 ? [hex("#6f8cf0"), hex("#8fa8ff"), hex("#b0a0f0")] : [hex("#c58ce8"), hex("#a87ae0"), hex("#e0b0f0")];
  for (let i = 0; i < 3; i++)
    vm.ellipsoid(5.5 + (r() - 0.5) * 3, 5.5 + (r() - 0.5) * 3, 2.5, 3.4 + r(), 3.4 + r(), 3.2, P.leafDark);
  for (let i = 0; i < 9; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 3.5;
    vm.ellipsoid(5.5 + Math.cos(a) * d, 5.5 + Math.sin(a) * d, 4 + r() * 1.5, 1.3, 1.3, 1.1, heads[i % 3]);
  }
  return { vm, voxel: 0.3, ao: 0.3 };
}

export function bush(seed: number, flowers = false): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(9, 9, 6);
  // Azaleas and hibiscus: pinks, reds and a little white.
  const fl = [P.pink, P.sakura, hex("#ff4d6d"), P.white, hex("#e0508f")];
  for (let i = 0; i < 3; i++)
    vm.ellipsoid(4.5 + (r() - 0.5) * 3, 4.5 + (r() - 0.5) * 3, 2, 3 + r(), 3 + r(), 3, (x, y, z) => {
      const h = hash2(x * 3 + z * 5, y * 7);
      if (flowers && h > 0.78) return fl[Math.floor(hash2(x, y + z) * fl.length)];
      return h > 0.7 ? P.leafLight : P.leaf;
    });
  return { vm, voxel: 0.3, ao: 0.3 };
}

// A cluster of weathered boulders.
export function rock(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(12, 12, 7);
  for (let i = 0; i < 3; i++) {
    const rad = 2 + r() * 2.2;
    vm.ellipsoid(6 + (r() - 0.5) * 5, 6 + (r() - 0.5) * 5, rad * 0.5, rad, rad * (0.7 + r() * 0.4), rad * 0.9, (x, y, z) =>
      hash2(x * 5 + z, y * 3) > 0.85 ? hex("#6f8a5a") : jitter(z > 2 ? P.stone : P.stoneDark, x, y, z, 0.1),
    );
  }
  return { vm, voxel: 0.35, ao: 0.3 };
}

// Island clubhouse: white plaster and dark timber under a tiled hip roof
// with upturned eaves, a giant tennis ball on the ridge.
export function clubhouse(): Built {
  const W = 48;
  const D = 30;
  const vm = new VoxelModel(W, D, 26);
  const timber = hex("#4a2f2a");
  const shoji = hex("#fff4dc");
  // Stone plinth and walls.
  vm.box(0, 2, 0, W - 1, D - 1, 0, (x, y, z) => jitter(P.stone, x, y, z, 0.06));
  vm.box(1, 3, 1, W - 2, D - 2, 6, (x, y, z) => {
    const edge = x === 1 || x === W - 2 || y === 3 || y === D - 2;
    if (!edge) return P.wall;
    if (z === 6 || z === 1 || x % 6 === 1) return timber; // posts and beams
    const north = y === D - 2;
    const south = y === 3;
    if (south && x >= 22 && x <= 25 && z <= 5) return x === 22 || x === 25 ? timber : hex("#c8463a"); // door curtain
    // Shoji screens with a lattice.
    if ((north || south) && z >= 2 && z <= 5 && x > 2 && x < W - 3) return (x + z) % 3 === 0 ? hex("#d6c09a") : shoji;
    return P.wall;
  });
  // Hip roof: each layer steps inward; the bottom one overhangs as eaves.
  let k = 0;
  for (; ; k++) {
    const x0 = 2 * k - 1;
    const x1 = W - 2 * k;
    const y0 = 1 + 2 * k;
    const y1 = D - 2 * k;
    if (y1 - y0 < 2) break;
    vm.box(x0, y0, 7 + k, x1, y1, 7 + k, (x, y) => {
      const rim = x <= x0 || x >= x1 || y <= y0 || y >= y1;
      if (rim && k === 0) return P.tileDark;
      return x % 2 === 0 ? P.tile : P.tileDark;
    });
  }
  const top = 7 + k;
  // Upturned eave corners.
  for (const [x, y] of [[-1, 1], [W - 1, 1], [-1, D - 1], [W - 1, D - 1]]) {
    vm.set(Math.max(0, x), y, 8, P.tileDark);
    vm.set(Math.max(0, x), y, 9, P.vermilion);
  }
  // Ridge with golden ornaments at the ends.
  vm.box(2 * k, 2 * k, top, W - 1 - 2 * k, D - 2 * k, top, P.tileDark);
  vm.box(2 * k - 1, 2 * k, top + 1, 2 * k, D - 2 * k, top + 2, P.yellow);
  vm.box(W - 1 - 2 * k, 2 * k, top + 1, W - 2 * k, D - 2 * k, top + 2, P.yellow);
  // Red lanterns hanging along the terrace (north) eave.
  for (let x = 4; x < W - 3; x += 8) {
    vm.box(x, D - 1, 5, x + 1, D - 1, 6, (_x, _y, z) => (z === 6 ? P.ink : P.vermilion));
  }
  // Giant ball on a stand on the ridge.
  vm.box(23, 14, top + 1, 24, 15, top + 2, P.ink);
  vm.ellipsoid(24, 15, top + 6.5, 4.6, 4.6, 4.6, (x, y, z) => {
    const dx = x + 0.5 - 24;
    const dz = z + 0.5 - (top + 6.5);
    const seam = Math.abs(Math.sin(Math.atan2(dz, dx) * 2) * 2.2 - (y + 0.5 - 15)) < 0.6;
    return seam ? P.white : P.ball;
  });
  // Potted bonsai by the door.
  vm.box(18, 0, 0, 19, 1, 1, P.stoneDark);
  vm.box(28, 0, 0, 29, 1, 1, P.stoneDark);
  vm.ellipsoid(19, 1, 3, 1.8, 1.4, 1.1, P.pine);
  vm.ellipsoid(29, 1, 3, 1.8, 1.4, 1.1, P.pine);
  return { vm, voxel: 0.5, ao: 0.15 };
}

// Tennis net across a court (along x). 12.8 m incl. posts.
export function net(): Built {
  const W = 64;
  const vm = new VoxelModel(W, 1, 6);
  for (let x = 0; x < W; x++)
    for (let z = 0; z < 6; z++) {
      if (x === 0 || x === W - 1) vm.set(x, 0, z, P.netDark);
      else if (z === 5) vm.set(x, 0, z, P.net);
      else if (z === 0) vm.set(x, 0, z, P.netDark);
      else if ((x + z) % 2 === 0) vm.set(x, 0, z, shade(P.netDark, 1.3));
    }
  // Center strap.
  for (let z = 0; z < 6; z++) vm.set(32, 0, z, P.net);
  return { vm, voxel: 0.2, ao: 0 };
}

// Windscreen fence segment along x.
export function fence(len: number, color = P.fence): Built {
  const n = Math.round(len / 0.5);
  const vm = new VoxelModel(n, 1, 5);
  for (let x = 0; x < n; x++)
    for (let z = 0; z < 5; z++) {
      const post = x % 6 === 0 || x === n - 1;
      if (post) vm.set(x, 0, z, P.netDark);
      else if (z <= 2) vm.set(x, 0, z, color);
      else if (z === 4) vm.set(x, 0, z, shade(color, 0.8));
      else if ((x + z) % 2 === 0) vm.set(x, 0, z, shade(color, 0.7));
    }
  return { vm, voxel: 0.5, ao: 0.1 };
}

// Stepped stands along y; seats colored like candy.
export function bleachers(len: number, rows = 5): Built {
  const n = Math.round(len / 0.5);
  const vm = new VoxelModel(rows * 2, n, rows * 2 + 2);
  const seat = [P.pink, P.teal, P.yellow, P.orange, P.purple];
  for (let r = 0; r < rows; r++) {
    const x0 = r * 2;
    const top = r * 2 + 1;
    vm.box(x0, 0, 0, x0 + 1, n - 1, top - 1, (x, y, z) => jitter(hex("#cfd6e3"), x, y, z, 0.04));
    vm.box(x0, 0, top, x0 + 1, n - 1, top, (_x, y) => (y % 8 < 7 ? seat[(Math.floor(y / 8) + r) % seat.length] : P.white));
  }
  // Back rail.
  vm.box(rows * 2 - 1, 0, rows * 2, rows * 2 - 1, n - 1, rows * 2 + 1, P.netDark);
  return { vm, voxel: 0.5, ao: 0.2 };
}

export function umpireChair(): Built {
  const vm = new VoxelModel(5, 5, 14);
  for (const [x, y] of [[0, 0], [4, 0], [0, 4], [4, 4]]) vm.box(x, y, 0, x, y, 8, P.netDark);
  vm.box(0, 0, 9, 4, 4, 9, P.teal);
  vm.box(4, 0, 10, 4, 4, 13, P.teal);
  vm.box(0, 0, 13, 4, 4, 13, P.white);
  return { vm, voxel: 0.25, ao: 0.1 };
}

// Big electronic scoreboard on legs, facing south.
export function scoreboard(): Built {
  const W = 20;
  const vm = new VoxelModel(W, 4, 18);
  vm.box(2, 1, 0, 3, 2, 7, P.netDark);
  vm.box(W - 4, 1, 0, W - 3, 2, 7, P.netDark);
  vm.box(0, 1, 8, W - 1, 3, 16, P.ink);
  // LED "digits".
  const digits = ["###", "#.#", "###", "..#", "###"];
  for (let z = 10; z <= 14; z++)
    for (let x = 2; x < W - 2; x++) {
      const gx = (x - 2) % 4;
      const row = digits[14 - z];
      const on = gx < 3 && row[gx] === "#" && hash2(Math.floor((x - 2) / 4), 7) > 0.2;
      if (on) vm.set(x, 1, z, x < W / 2 ? P.yellow : P.orange);
    }
  vm.box(0, 1, 17, W - 1, 3, 17, P.pink);
  vm.box(4, 2, 17, W - 5, 2, 17, P.white);
  return { vm, voxel: 0.5, ao: 0.1 };
}

// A cork notice board under a little roof.
export function noticeBoard(): Built {
  const vm = new VoxelModel(10, 3, 11);
  vm.box(0, 1, 0, 0, 1, 8, P.woodDark);
  vm.box(9, 1, 0, 9, 1, 8, P.woodDark);
  vm.box(1, 1, 3, 8, 1, 8, hex("#c69a63"));
  const notes = [P.yellow, P.pink, P.white, P.teal, P.orange];
  let i = 0;
  for (const [x, z] of [[2, 7], [5, 7], [3, 5], [6, 4], [7, 6]]) vm.box(x, 0, z - 1, x + 1, 0, z, notes[i++ % 5]);
  vm.box(0, 0, 9, 9, 2, 9, P.roof);
  vm.box(1, 0, 10, 8, 2, 10, P.roofDark);
  return { vm, voxel: 0.3, ao: 0.1 };
}

export function parasol(color: Color): Built {
  const vm = new VoxelModel(11, 11, 12);
  vm.box(5, 5, 0, 5, 5, 9, P.white);
  vm.cylinder(5.5, 5.5, 2.2, 0, 0, P.netDark);
  // Table and chairs.
  vm.cylinder(5.5, 5.5, 2, 3, 3, P.white);
  for (const [x, y] of [[1, 5], [9, 5], [5, 1], [5, 9]]) vm.box(x, y, 0, x, y, 1, P.teal);
  for (let y = 0; y < 11; y++)
    for (let x = 0; x < 11; x++) {
      const dx = x + 0.5 - 5.5;
      const dy = y + 0.5 - 5.5;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 5.5) continue;
      const seg = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 8) % 2;
      const z = 10 + (d < 3 ? 1 : 0);
      vm.set(x, y, z, seg ? color : P.white);
    }
  return { vm, voxel: 0.25, ao: 0.1 };
}

export function bench(): Built {
  const vm = new VoxelModel(8, 3, 4);
  vm.box(0, 0, 1, 7, 1, 1, P.wood);
  vm.box(0, 2, 2, 7, 2, 3, P.wood);
  vm.box(0, 0, 0, 0, 2, 0, P.netDark);
  vm.box(7, 0, 0, 7, 2, 0, P.netDark);
  return { vm, voxel: 0.25, ao: 0.1 };
}

// Stone lantern (toro) with a warm glow in its fire box.
export function stoneLantern(): Built {
  const vm = new VoxelModel(7, 7, 13);
  const st = (x: number, y: number, z: number) => jitter(P.stone, x, y, z, 0.1);
  vm.box(1, 1, 0, 5, 5, 0, st);
  vm.box(2, 2, 1, 4, 4, 1, st);
  vm.box(3, 3, 2, 3, 3, 5, st);
  vm.box(1, 1, 6, 5, 5, 6, st);
  vm.box(2, 2, 7, 4, 4, 8, (x, y) => (x === 3 || y === 3 ? hex("#ffd27a") : P.stoneDark));
  vm.box(0, 0, 9, 6, 6, 9, P.stoneDark);
  vm.box(1, 1, 10, 5, 5, 10, st);
  vm.box(2, 2, 11, 4, 4, 11, st);
  vm.set(3, 3, 12, P.stoneDark);
  return { vm, voxel: 0.2, ao: 0.15 };
}

export function ballPyramid(): Built {
  const vm = new VoxelModel(9, 9, 8);
  for (let l = 0; l < 4; l++) {
    const n = 4 - l;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const cx = 1 + l + i * 2 + 0.5;
        const cy = 1 + l + j * 2 + 0.5;
        vm.ellipsoid(cx + 0.5, cy + 0.5, l * 1.7 + 1, 1.1, 1.1, 1.1, (x, y) => ((x + y) % 5 === 0 ? P.ballDark : P.ball));
      }
  }
  return { vm, voxel: 0.2, ao: 0.2 };
}

// Koinobori: carp streamers flying from a pole.
export function koinobori(colors: Color[]): Built {
  const vm = new VoxelModel(16, 3, 28);
  vm.box(0, 1, 0, 0, 1, 27, P.white);
  vm.box(0, 0, 27, 0, 2, 27, P.yellow);
  colors.forEach((c, i) => {
    const len = 14 - i * 2.5;
    const zc = 24 - i * 4.5;
    for (let s = 0; s < len; s++) {
      const t = s / len;
      const rz = 1.6 * (1 - t * 0.55);
      const wave = Math.sin(t * 6 + i) * 0.6;
      for (let z = Math.floor(zc - rz + wave); z <= Math.ceil(zc + rz + wave); z++)
        for (let y = 0; y < 3; y++) {
          const belly = z < zc + wave - rz * 0.2;
          let col = belly ? mix(c, P.white, 0.55) : (s + z) % 3 === 0 ? shade(c, 0.8) : c;
          if (s === 1 && Math.round(zc + wave + rz * 0.3) === z) col = y === 1 ? P.ink : P.white; // eye
          if (s === 0) col = P.white; // mouth ring
          vm.set(1 + s, y, z, col);
        }
    }
    // Forked tail.
    vm.set(1 + Math.ceil(len), 1, Math.round(zc + 1.2), c);
    vm.set(1 + Math.ceil(len), 1, Math.round(zc - 1.2), c);
  });
  return { vm, voxel: 0.3, ao: 0 };
}

// Vermilion torii gate; the lintel ends sweep up.
export function torii(): Built {
  const W = 24;
  const vm = new VoxelModel(W, 4, 24);
  for (const x of [4, 18]) {
    vm.box(x, 1, 0, x + 1, 2, 1, P.ink);
    vm.box(x, 1, 2, x + 1, 2, 19, P.vermilion);
  }
  vm.box(2, 1, 15, W - 3, 2, 16, P.vermilion); // nuki
  vm.box(11, 1, 17, 12, 2, 19, P.vermilionDark); // center strut
  vm.box(1, 0, 20, W - 2, 3, 21, P.vermilion); // shimaki
  vm.box(0, 0, 22, W - 1, 3, 22, P.ink); // kasagi
  vm.box(0, 0, 23, 1, 3, 23, P.ink);
  vm.box(W - 2, 0, 23, W - 1, 3, 23, P.ink);
  return { vm, voxel: 0.3, ao: 0.1 };
}

// A jungle-covered hill for the small islands on the horizon.
export function isletHill(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(24, 24, 14);
  const peaks = 2 + Math.floor(r() * 2);
  for (let i = 0; i < peaks; i++) {
    const rad = 7 + r() * 4;
    vm.ellipsoid(12 + (r() - 0.5) * 8, 12 + (r() - 0.5) * 8, 0, rad, rad, 7 + r() * 7, (x, y, z) => {
      const h = hash2(x * 7 + z, y * 5 - z);
      if (z > 8 && h > 0.7) return hex("#8a9a7a"); // bare rock near the top
      return h > 0.75 ? hex("#3fae4a") : h < 0.2 ? hex("#2a8044") : hex("#33964a");
    });
  }
  return { vm, voxel: 1.6, ao: 0.2 };
}

// Snow-capped volcano on the horizon (only seen from low camera angles).
export function volcano(): Built {
  const N = 84;
  const H = 34;
  const vm = new VoxelModel(N, N, H);
  for (let z = 0; z < H; z++) {
    const t = z / H;
    const rad = (N / 2 - 0.5) * Math.pow(1 - t * 0.93, 1.7);
    vm.cylinder(N / 2, N / 2, rad, z, z, (x, y) => {
      const a = Math.atan2(y + 0.5 - N / 2, x + 0.5 - N / 2);
      const snowLine = 0.6 - 0.1 * Math.abs(Math.sin(a * 6)) - 0.04 * hash2(x, y);
      if (t > snowLine) return hash2(x * 3, y + z) > 0.85 ? hex("#dfe8ff") : P.white;
      if (t < 0.1) return hex("#3f8f5a");
      return Math.sin(a * 9 + z * 0.3) > 0.6 ? hex("#56699a") : hex("#4c5f8c");
    });
  }
  return { vm, voxel: 2.6, ao: 0 };
}

export function cloud(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(16, 10, 5);
  const puffs = 4 + Math.floor(r() * 3);
  for (let i = 0; i < puffs; i++) {
    const cx = 3 + r() * 10;
    const cy = 3 + r() * 4;
    vm.ellipsoid(cx, cy, 2, 2.5 + r() * 1.5, 2 + r(), 1.8 + r() * 1.2, (_x, _y, z) => (z >= 3 ? P.cloud : P.cloudShade));
  }
  return { vm, voxel: 2.2, ao: 0 };
}

export interface Outfit {
  shirt: Color;
  bottom: Color;
  skin: Color;
  hair: Color;
  long?: boolean; // ponytail
}

// A tiny tennis player; `frame` 0/1 swaps leg/arm poses.
export function player(o: Outfit, frame: number): Built {
  const vm = new VoxelModel(9, 5, 16);
  const step = frame ? 1 : 0;
  // Shoes and legs.
  vm.box(2, 1 + step, 0, 3, 2 + step, 0, P.white);
  vm.box(5, 2 - step, 0, 6, 3 - step, 0, P.white);
  vm.box(2, 2 + step, 1, 3, 2 + step, 4, o.skin);
  vm.box(5, 2 - step, 1, 6, 2 - step, 4, o.skin);
  // Shorts / skirt.
  vm.box(2, 1, 5, 6, 3, 6, o.bottom);
  // Torso.
  vm.box(2, 1, 7, 6, 3, 10, o.shirt);
  // Arms + racket on the right.
  vm.box(1, 2, 7, 1, 2, 10, o.skin);
  vm.box(7, 2 - step, 8, 7, 2, 10, o.skin);
  vm.box(8, 1 - step, 9, 8, 2 - step, 9, P.netDark);
  vm.ellipsoid(8.5, 0.5 - step, 11.5, 0.8, 1.4, 1.6, P.orange);
  // Head + hair.
  vm.box(3, 1, 11, 5, 3, 13, o.skin);
  vm.box(3, 1, 14, 5, 3, 14, o.hair);
  vm.box(3, 3, 12, 5, 3, 13, o.hair);
  if (o.long) vm.box(4, 4, 10, 4, 4, 13, o.hair);
  return { vm, voxel: 0.12, ao: 0.1 };
}
