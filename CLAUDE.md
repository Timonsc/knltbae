# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

KNLTBae: a static GitHub Pages site that is a 2.5D pixel-art tennis club game showing the user's and friends' Mijn KNLTB matches and rating changes. TypeScript + HTML Canvas with a custom software renderer - deliberately no 3D engine or UI framework. Visitors can also look up anyone's public toernooi.nl data through a Cloudflare Worker (`worker/`).

## Commands

- `npm run dev` - Vite dev server; append `?debug` to the URL for render time / resolution / zoom stats
- `npm run build` - typechecks the site (`tsconfig.json`) and the Worker (`worker/tsconfig.json`), then Vite build into `dist/` (the typecheck/lint gate)
- `npm test` - executable `*.check.ts` scripts: scraper `merge()`, toernooi.nl parsers against `worker/fixtures/`, lookup -> `Dataset` mapping; run in CI before the build
- `npm run worker:dev` - lookup Worker on `localhost:8787`; `npm run dev` only uses it with `VITE_API_URL=http://localhost:8787` (otherwise sample data only, no lookup)
- `npm run sample-data` - regenerate fictional `public/data/data.json`
- `npm run scrape -- <out.json> [--dump]` - Playwright scraper; needs `KNLTB_USERNAME`/`KNLTB_PASSWORD` (see README for optional env vars). `--dump` saves visited pages' HTML to `scraper/debug/`.

`scripts/`, `scraper/`, `worker/` and the `*.check.ts` files (and what they import) run directly with Node 24's native TypeScript type stripping, so they must only use erasable syntax and `import type` for types (other browser code under `src/` may use parameter properties; that's why `erasableSyntaxOnly` is off at the root).

For visual checks, drive the page in a browser (e.g. phone viewport 390x844x3). `window.knltbae` (only in `npm run dev` or with `?debug`) exposes `{ rig, club, openZone, closeZone, openLookup }` for scripting views, e.g. `knltbae.openZone(knltbae.club.zones[0])`.

## Architecture

**Data contract** - `src/data/types.ts` defines `Dataset`, what the site renders. Two producers: the scraper (writes `public/data/data.json`, fetched relative since Vite `base` is `./`; `ratingKind: "rating"`) and the public lookup (`src/data/public.ts` maps Worker profiles, contract in `src/data/api.ts`; `ratingKind: "level"`: whole levels, no per-match deltas, so panels hide delta chips and the chart). KNLTB ratings: lower is better (decimals improve towards 0; public levels are whole 1-9), so a negative `ratingAfter - ratingBefore` is an improvement (shown green ▲). Keep this inversion consistent everywhere (chips, chart y-axis, bae lines).

**Renderer** (`src/engine/`) - everything is drawn into a low-res `FrameBuffer` (Uint32 RGBA color + Float32 depth) blitted with `putImageData` and upscaled by an integer factor via CSS `image-rendering: pixelated` (`resize()` in `main.ts` picks the factor). Colors are packed `0xAABBGGRR`; `0` means empty/transparent in voxel and layer data. `Renderer.render` passes, in order:
1. Ground: per-pixel ray/plane intersection sampling the baked ground texture (or the procedural `outside` sea around the island), cloud-shadow map, distance haze. Stores per-pixel ground world coords for later shadows.
2. Dynamic round shadows (`casters`) applied only to ground pixels.
3. Sprite stacks, sorted front-to-back: each layer of a `StackModel` is a horizontal textured plane ray-intersected per pixel with a depth test. Sub-layers are inserted when consecutive layers are far apart on screen (low angles), and layer screen bounds are clipped against the near plane via `Camera.polyBounds`. Both are critical for performance and for avoiding holes; keep them when changing the inner loop.
4. Billboard balls, then clouds (ordered dithering for opacity).
In-world labels are drawn afterwards in `main.ts` with the 3x5 bitmap font in `engine/font.ts`.

**Models** - authored as `VoxelModel` grids by procedural builders in `src/world/models.ts` (each returns a voxel size in meters), then `bake()`d into per-layer textures with lighting baked in (top/sun-side/shadow-side shading + height AO). Lighting depends on instance yaw, so `buildClub` bakes per (model, yaw). Static object shadows are baked into the ground texture from the voxels (`bakeShadows`), using `SUN` from `club.ts`.

**World** - `src/world/club.ts` builds the deterministic club (world units = meters, club grounds `0..WORLD` = 128 m square) on a larger island: the baked ground texture (2 texels/m) spans `G0..G0+GSIZE` and `terrain()` colors any point, so it doubles as the `outside` ground (sea, islets): ground painting, object placement, and the four `Zone`s (tap rect, label anchor, third-person view). Zone ids map to panels in `src/ui/panel.ts` and to bae lines in `src/data/lines.ts`. `src/world/actors.ts` holds animated things (rallies, terrace friends, bouncing balls, clouds + cloud shadow map).

**Camera** - `src/rig.ts` maps one continuous zoom value `s` (0 top-down, 1 isometric, 2 third-person) plus target/yaw/lens-shift to `CameraParams`; every view is a perspective camera (near-ortho views use narrow FOV + large distance). Transitions must never cut: add new view behavior as smooth functions of rig state, and use `flyTo` (tweens all state, with a "hop" for long close-up flights) or `nudge` (direct manipulation with smoothing). Lens shift (`shiftX`/`shiftY`) keeps the focused zone visible beside/above the open panel.

**UI** - plain DOM over the canvas: `ui/bae.ts` (typewriter speech bubble queue, blinking, moods) drawing `ui/portrait.ts` (procedural 64x96 anime portrait, one outlined layer per body part; render it from Node for quick art review), `ui/panel.ts` (bottom sheet on phones, side panel on wide screens; layout breakpoints in `style.css` must match `wide()` in `main.ts`), `ui/chart.ts` (pixel rating chart). Mobile-first.

**Public lookup** - `worker/src/parse.ts` holds pure node-html-parser parsers for www.toernooi.nl (shared by the Worker and Node checks); `worker/src/toernooi.ts` fetches with the cookie-wall consent (basic purposes only, via the real form) and an identifying User-Agent; `worker/src/index.ts` adds routing, CORS allowlist, KV cache and rate limit. Fixtures must stay fictional: the repo is public. Site side: `src/data/lookup.ts` (API, picks in URL/localStorage, level log), `src/ui/lookup.ts` (the sheet), `setData()` in `main.ts` swaps datasets live.

**Scraper + deploy** - `scraper/scrape.ts` targets `https://mijnknltb.toernooi.nl` (Tournament Software platform; `mijn.knltb.nl` does not exist). Its selectors are heuristic and were not verified against the logged-in site; use `--dump` to tune them. It merges with the previously published `data.json` (`PREVIOUS_DATA`) to accumulate rating history and derive per-match deltas. `.github/workflows/deploy.yml` fetches the live `data.json`, scrapes when secrets exist (otherwise ships sample data), builds with `VITE_API_URL` from the `KNLTBAE_API_URL` variable and deploys to Pages. `.github/workflows/worker.yml` deploys the Worker when `CLOUDFLARE_API_TOKEN` exists in the GitHub environment `main` (`KNLTBAE_API_URL` is a repository variable).
