# KNLTBae

A 2.5D pixel-art tennis club that shows your Mijn KNLTB matches and rating
changes, and your friends' too. Tap areas of the club to open overviews while
the club's resident tennis bae comments on what happened.

Static site (TypeScript + Canvas, no 3D engine) deployed to GitHub Pages.
A scheduled GitHub Action scrapes Mijn KNLTB and redeploys.

## Run locally

```sh
npm install
npm run dev            # http://localhost:5173 (add ?debug for render stats)
npm run sample-data    # regenerate fictional data in public/data/data.json
npm test               # check the scraper merge logic
npm run build          # typecheck + production build into dist/
```

## How it renders

Everything is drawn by a small software renderer into a low-res framebuffer
(`src/engine/`) that CSS upscales with nearest-neighbour filtering:

- **Ground pass** (`renderer.ts`): every pixel casts a ray onto the ground
  plane and samples a procedurally painted texture (lawn, courts, paths, pond),
  with baked object shadows, moving cloud shadows and distance haze. Outside
  the club it switches to an endless procedural polder.
- **Sprite stacks** (`voxel.ts`, `world/models.ts`): objects are built as voxel
  grids, baked into per-layer textures with lighting, and drawn layer by
  layer. Each layer is ray-intersected per pixel, so the stacks hold up in
  every view. Extra sub-layers are added when layers are far apart on screen,
  so low camera angles stay solid. A z-buffer handles occlusion.
- **Camera** (`rig.ts`): one continuous zoom value `s` drives pitch, field
  of view, yaw and distance: 0 = top-down, 1 = isometric, 2 = third-person.
  Flights between zones blend all parameters, and long flights hop up toward
  isometric halfway, so views never cut.

## Data

`public/data/data.json` follows `src/data/types.ts`. KNLTB ratings: **lower is
better**, so a negative delta is shown as a green ▲.

### Scraper

`scraper/scrape.ts` logs into https://mijnknltb.toernooi.nl (the real home of
"Mijn KNLTB"; `mijn.knltb.nl` does not exist) with Playwright and reads your
profile, your favourites/friends and their matches.

> **Status: not yet verified against the live site.** The logged-in pages
> couldn't be inspected while this was built. Run it once locally with
> `--dump` and check the saved HTML in `scraper/debug/` if anything comes out
> empty:
>
> ```sh
> npx playwright install chromium
> KNLTB_USERNAME=... KNLTB_PASSWORD=... npm run scrape -- public/data/data.json --dump
> ```

Rating history builds up across runs: each run merges with the previously
published `data.json`. When the site doesn't show a rating change per match,
the change since the last run is spread over the new matches in that discipline.

## Deploy to GitHub Pages

1. Push this repo to GitHub, then go to *Settings → Pages* and set Source to **GitHub Actions**.
2. *Settings → Secrets and variables → Actions*:
   - Secrets: `KNLTB_USERNAME`, `KNLTB_PASSWORD`
   - Variables (optional): `KNLTB_ME` (your profile URL), `KNLTB_FRIENDS`
     (comma-separated profile URLs)
3. The workflow runs on push, every 4 hours, and on demand. Without
   credentials it deploys the sample data.

**Privacy:** a GitHub Pages site is public. The published `data.json` holds
your and your friends' names, matches and ratings. Ask your friends first.
