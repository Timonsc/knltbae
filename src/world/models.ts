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

export function tree(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(17, 17, 24);
  const trunkTop = 7 + Math.floor(r() * 3);
  vm.cylinder(8.5, 8.5, 1.3, 0, trunkTop + 2, (x, y, z) => jitter(P.trunk, x, y, z));
  const leafBase = [P.leaf, P.leafLight, hex("#58c24a"), hex("#2f9f55")][Math.floor(r() * 4)];
  const blobs = 4 + Math.floor(r() * 3);
  for (let i = 0; i < blobs; i++) {
    const cx = 8.5 + (r() - 0.5) * 6;
    const cy = 8.5 + (r() - 0.5) * 6;
    const cz = trunkTop + 4 + r() * 7;
    const rad = 3.5 + r() * 2.5;
    vm.ellipsoid(cx, cy, cz, rad, rad, rad * 0.9, (x, y, z) => {
      const n = hash2(x * 13 + z, y * 7 - z * 11);
      const base = n > 0.85 ? P.leafLight : n < 0.12 ? P.leafDark : leafBase;
      return mix(base, P.leafLight, Math.max(0, (z - trunkTop) / 16) * 0.35);
    });
  }
  return { vm, voxel: 0.38, ao: 0.35 };
}

export function poplar(seed: number): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(9, 9, 36);
  vm.cylinder(4.5, 4.5, 0.8, 0, 8, P.trunk);
  for (let z = 4; z < 35; z++) {
    const t = (z - 4) / 31;
    const rad = 3.6 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.4;
    vm.cylinder(4.5 + (r() - 0.5) * 0.4, 4.5, rad, z, z, (x, y, zz) =>
      hash2(x * 5 + zz, y * 9) > 0.8 ? P.leafLight : jitter(hex("#3b9b48"), x, y, zz),
    );
  }
  return { vm, voxel: 0.4, ao: 0.3 };
}

export function bush(seed: number, flowers = false): Built {
  const r = mulberry32(seed);
  const vm = new VoxelModel(9, 9, 6);
  const fl = [P.pink, P.yellow, P.white, P.purple, P.orange];
  for (let i = 0; i < 3; i++)
    vm.ellipsoid(4.5 + (r() - 0.5) * 3, 4.5 + (r() - 0.5) * 3, 2, 3 + r(), 3 + r(), 3, (x, y, z) => {
      const h = hash2(x * 3 + z * 5, y * 7);
      if (flowers && h > 0.82) return fl[Math.floor(hash2(x, y + z) * fl.length)];
      return h > 0.7 ? P.leafLight : P.leaf;
    });
  return { vm, voxel: 0.3, ao: 0.3 };
}

// Hedge along x, `len` meters long.
export function hedge(len: number): Built {
  const n = Math.round(len / 0.5);
  const vm = new VoxelModel(n, 3, 3);
  vm.box(0, 0, 0, n - 1, 2, 2, (x, y, z) => (hash2(x * 3 + z, y * 5) > 0.75 ? P.leafLight : jitter(P.leafDark, x, y, z)));
  return { vm, voxel: 0.5, ao: 0.3 };
}

// Dutch "paviljoen": a low clubhouse with a striped awning, big windows
// and a giant tennis ball on the roof.
export function clubhouse(): Built {
  const W = 48;
  const D = 30;
  const vm = new VoxelModel(W, D, 18);
  // Foundation and walls.
  vm.box(0, 2, 0, W - 1, D - 1, 0, hex("#d8cbb6"));
  vm.box(1, 3, 1, W - 2, D - 2, 6, (x, y, z) => {
    const edge = x === 1 || x === W - 2 || y === 3 || y === D - 2;
    if (!edge) return P.wall;
    // Windows band on the court-facing (north) side and front.
    const north = y === D - 2;
    const south = y === 3;
    if ((north || south) && z >= 2 && z <= 5 && x % 6 !== 0 && x > 3 && x < W - 4) return P.glass;
    if (south && x >= 22 && x <= 25 && z <= 5) return P.woodDark; // door
    return (x + y) % 2 === 0 ? P.wall : shade(P.wall, 0.96);
  });
  // Roof with overhang and red trim.
  vm.box(0, 1, 7, W - 1, D - 1, 7, P.roofDark);
  vm.box(0, 1, 8, W - 1, D - 1, 8, (x, y) => {
    if (x === 0 || y === 1 || x === W - 1 || y === D - 1) return P.roof;
    // Solar panels in rows, the rest is teal roofing.
    const panel = x > 3 && x < 16 && y > 4 && y < D - 4 && (y - 5) % 4 < 3;
    if (panel) return (x + y) % 2 ? hex("#2d4a8a") : hex("#3a5aa0");
    return hash2(x, y) > 0.85 ? hex("#45c9b9") : hex("#3db8a9");
  });
  // Striped awning over the terrace (north side).
  for (let x = 2; x < W - 2; x++)
    for (let y = 0; y < 2; y++) {
      // Awning hangs off the north wall.
      const c = Math.floor(x / 3) % 2 === 0 ? P.white : P.pink;
      vm.set(x, D - 1 - y, 6 - y, c);
    }
  // Rooftop sign posts + giant ball.
  vm.box(19, 14, 9, 20, 15, 10, P.ink);
  vm.box(28, 14, 9, 29, 15, 10, P.ink);
  vm.ellipsoid(24, 15, 13.5, 4.6, 4.6, 4.6, (x, y, z) => {
    const dx = x + 0.5 - 24;
    const dz = z + 0.5 - 13.5;
    const seam = Math.abs(Math.sin(Math.atan2(dz, dx) * 2) * 2.2 - (y + 0.5 - 15)) < 0.6;
    return seam ? P.white : P.ball;
  });
  // Chimney / AC unit.
  vm.box(38, 18, 9, 41, 21, 10, hex("#b9c2d0"));
  // Two big potted plants by the door.
  vm.box(18, 0, 0, 19, 1, 1, P.brick);
  vm.box(28, 0, 0, 29, 1, 1, P.brick);
  vm.ellipsoid(19, 1, 3, 1.6, 1.6, 1.6, P.leafLight);
  vm.ellipsoid(29, 1, 3, 1.6, 1.6, 1.6, P.leafLight);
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

// A rack with colorful Dutch bikes.
export function bikeRack(): Built {
  const vm = new VoxelModel(24, 8, 5);
  const frames = [P.pink, P.teal, P.yellow, P.purple, P.orange, P.white];
  for (let i = 0; i < 6; i++) {
    const x = 1 + i * 4;
    const c = frames[i];
    vm.box(x, 0, 0, x, 7, 0, P.netDark); // wheels footprint
    vm.ellipsoid(x + 0.5, 1.5, 2, 0.6, 1.6, 1.8, P.netDark);
    vm.ellipsoid(x + 0.5, 6.5, 2, 0.6, 1.6, 1.8, P.netDark);
    vm.box(x, 2, 2, x, 6, 3, c);
    vm.box(x, 6, 4, x, 6, 4, P.ink);
    vm.box(x - 1, 7, 4, x + 1, 7, 4, P.ink);
  }
  return { vm, voxel: 0.25, ao: 0.1 };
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

export function flagpole(color: Color): Built {
  const vm = new VoxelModel(6, 1, 24);
  vm.box(0, 0, 0, 0, 0, 23, P.white);
  vm.box(1, 0, 18, 5, 0, 22, (x, _y, z) => (z === 20 ? P.white : (x + z) % 5 === 0 ? shade(color, 0.85) : color));
  return { vm, voxel: 0.3, ao: 0 };
}

export function windmill(): Built {
  const vm = new VoxelModel(17, 17, 30);
  for (let z = 0; z < 20; z++) {
    const rad = 5.5 - z * 0.15;
    vm.cylinder(8.5, 8.5, rad, z, z, z < 3 ? P.brick : hex("#5c6b7a"));
  }
  vm.ellipsoid(8.5, 8.5, 20, 3.4, 3.4, 2.6, hex("#3f4a57"));
  // Sails: an X in the x/z plane on the south face.
  for (let i = -9; i <= 9; i++) {
    for (const [sx, sz] of [[1, 1], [1, -1]]) {
      const x = Math.round(8.5 + i * 0.7 * sx);
      const z = Math.round(20 + i * 0.7 * sz);
      vm.set(x, 2, z, Math.abs(i) > 2 && (i + 20) % 2 ? P.white : P.woodDark);
      vm.set(x + 1, 2, z, Math.abs(i) > 2 ? P.white : P.woodDark);
    }
  }
  return { vm, voxel: 0.8, ao: 0.2 };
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
