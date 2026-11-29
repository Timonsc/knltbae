// Colors are packed as little-endian RGBA in a Uint32 (0xAABBGGRR),
// which matches the byte order of ImageData on every platform we target.
// A value of 0 means "empty / transparent".

export type Color = number;

export function rgb(r: number, g: number, b: number): Color {
  return ((255 << 24) | (clamp255(b) << 16) | (clamp255(g) << 8) | clamp255(r)) >>> 0;
}

export function hex(s: string): Color {
  const n = parseInt(s.replace("#", ""), 16);
  return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
}

export function shade(c: Color, f: number): Color {
  return rgb((c & 255) * f, ((c >> 8) & 255) * f, ((c >> 16) & 255) * f);
}

export function mix(a: Color, b: Color, t: number): Color {
  const u = 1 - t;
  return rgb(
    (a & 255) * u + (b & 255) * t,
    ((a >> 8) & 255) * u + ((b >> 8) & 255) * t,
    ((a >> 16) & 255) * u + ((b >> 16) & 255) * t,
  );
}

export function toCss(c: Color): string {
  return `rgb(${c & 255},${(c >> 8) & 255},${(c >> 16) & 255})`;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

// The shared palette. Bright, saturated, a little candy-like.
export const P = {
  ink: hex("#2b1d3a"),
  white: hex("#fdfbf4"),
  line: hex("#f4f1e6"),
  grassA: hex("#5cc94f"),
  grassB: hex("#4fb845"),
  grassDark: hex("#3a9a3e"),
  clay: hex("#d9653b"),
  clayDark: hex("#c2552f"),
  smash: hex("#e8894a"),
  hardBlue: hex("#3d7fd9"),
  hardBlueOut: hex("#2f9e74"),
  turf: hex("#45b36b"),
  brick: hex("#c96f4f"),
  brickDark: hex("#a85a40"),
  sand: hex("#f7e3b0"),
  water: hex("#4aa8e0"),
  waterDeep: hex("#3a8ccc"),
  wood: hex("#b0784a"),
  woodDark: hex("#8a5a38"),
  roof: hex("#e04d5c"),
  roofDark: hex("#b83a4a"),
  wall: hex("#fff3dc"),
  glass: hex("#8fd6ff"),
  leaf: hex("#3fae4a"),
  leafLight: hex("#78d65a"),
  leafDark: hex("#2e8a3e"),
  trunk: hex("#7a4e32"),
  fence: hex("#2f7d4f"),
  net: hex("#f7f7f7"),
  netDark: hex("#3a3a48"),
  ball: hex("#d8f53c"),
  ballDark: hex("#a9c824"),
  pink: hex("#ff5fa2"),
  teal: hex("#2ec4b6"),
  orange: hex("#ff9f1c"),
  yellow: hex("#ffd23f"),
  purple: hex("#8e6cff"),
  sakura: hex("#ffb7d0"),
  sakuraLight: hex("#ffe1ec"),
  sakuraDark: hex("#f28bb3"),
  pine: hex("#2f7d5a"),
  pineDark: hex("#1f5c45"),
  frond: hex("#4cbf4a"),
  frondDark: hex("#2f9440"),
  palmTrunk: hex("#a9845a"),
  vermilion: hex("#e8452f"),
  vermilionDark: hex("#b8321f"),
  tile: hex("#4a5470"),
  tileDark: hex("#363e57"),
  stone: hex("#b9b4a8"),
  stoneDark: hex("#8e897e"),
  seaShallow: hex("#5fe0d4"),
  seaMid: hex("#2fb8d6"),
  seaDeep: hex("#1f86c9"),
  foam: hex("#f2fffd"),
  skyTop: hex("#3d9bff"),
  skyHorizon: hex("#bff4ff"),
  haze: hex("#cdf3ff"),
  cloud: hex("#ffffff"),
  cloudShade: hex("#dfe9ff"),
};
