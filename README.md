# KNLTBae

A 2.5D pixel-art tennis club that shows your Mijn KNLTB matches and rating
changes, and your friends' too. Tap areas of the club to open overviews while
the club's resident tennis bae comments on what happened.

Static site (TypeScript + Canvas, no 3D engine) deployed to GitHub Pages.
Two ways to fill the club:

- **Owner data:** a scheduled GitHub Action logs into Mijn KNLTB, scrapes the
  site owner's decimal ratings and per-match rating changes, and redeploys.
- **Public lookup:** any visitor taps **LOOK UP**, picks themselves and up to
  8 friends by name or KNLTB member number, and the site fetches their public
  toernooi.nl results through a small Cloudflare Worker. No login needed.

## Run locally

```sh
npm install
npm run dev            # http://localhost:5173 (add ?debug for render stats)
npm run sample-data    # regenerate fictional data in public/data/data.json
npm run worker:dev     # lookup Worker on http://localhost:8787 (run the site with VITE_API_URL=http://localhost:8787 to use it)
npm test               # check the scraper merge, toernooi.nl parsers, lookup mapping
npm run build          # typecheck + production build into dist/
```

## How it renders

Everything is drawn by a small software renderer into a low-res framebuffer
(`src/engine/`) that CSS upscales with nearest-neighbour filtering:

- **Ground pass** (`renderer.ts`): every pixel casts a ray onto the ground
  plane and samples a procedurally painted texture (lawn, courts, paths, pond),
  with baked object shadows, moving cloud shadows and distance haze. Outside
  the club it switches to an endless procedural sea with islets.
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

## Public lookup

Mijn KNLTB is login-only, but the same Tournament Software platform shows
public player profiles on https://www.toernooi.nl. It sends no CORS headers,
so the site goes through `worker/`, a Cloudflare Worker:

- `GET /api/search?q=<name>` and `GET /api/player/<memberNumber>`
  (contract: `src/data/api.ts`).
- It answers toernooi.nl's cookie wall like a visitor who keeps only the
  required "basic functionality" cookies, and identifies itself with a
  `KNLTBae/…` User-Agent.
- Results are cached in Workers KV for 30 minutes (the Cache API does nothing
  on `*.workers.dev`), cache misses are rate-limited per visitor IP, and the
  site loads at most 3 players at a time.
- Only origins in `ALLOWED_ORIGINS` (`worker/wrangler.jsonc`) and localhost
  may call it from a browser.

What the public data has: name, club, whole playing levels (1-9) for singles
and doubles, career and this-year win/loss, and tournament matches from this
year and last (scores, rounds, partners, opponents). What it doesn't have:
decimal ratings, per-match rating changes, and KNLTB competition matches
(those aren't public). Tournaments named after padel or beach tennis are left
out, because the levels are tennis-only. The site keeps a log of levels in the
visitor's browser and the bae announces changes on the next visit.

Picks live in `localStorage` and in the URL (`?me=<id>&friends=<id>,<id>`),
so a link shows the same club to someone else.

### Deploy the Worker

1. Create a Cloudflare account, then `npx wrangler login` and
   `npm run worker:deploy`. Wrangler creates the KV namespace on the first
   deploy and prints the Worker URL.
2. If the site is not on `https://timonsc.github.io`, change
   `ALLOWED_ORIGINS` in `worker/wrangler.jsonc`.
3. In GitHub *Settings → Secrets and variables → Actions*, add the
   **repository** variable `KNLTBAE_API_URL` = the Worker URL, so the Pages
   build shows **LOOK UP**.
4. Optional, to redeploy the Worker from CI on changes: create a GitHub
   environment `main` with the secrets `CLOUDFLARE_API_TOKEN` (template "Edit
   Cloudflare Workers") and `CLOUDFLARE_ACCOUNT_ID`
   (`.github/workflows/worker.yml`).

When the parsers need tuning, run `npm run worker:dev` and open
`http://localhost:8787/api/player/<number>`. Test fixtures in
`worker/fixtures/` are fictional; never commit real pages (they contain real
people's names).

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
Public lookups only repackage what toernooi.nl already shows publicly: they
are fetched on request, cached by the Worker for 30 minutes, and never
written into the published site.
