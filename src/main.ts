import "./style.css";
import { Camera, type Projected } from "./engine/camera.ts";
import { P, hex } from "./engine/color.ts";
import { drawText, fillRect, put, textWidth } from "./engine/font.ts";
import { FrameBuffer } from "./engine/framebuffer.ts";
import { Renderer, type Scene } from "./engine/renderer.ts";
import { Cheers, type Line, buildLines, firstName, zoneIntro } from "./data/lines.ts";
import { API_URL, type Picks, loadPublic, readPicks, savePicks } from "./data/lookup.ts";
import type { LevelChange } from "./data/public.ts";
import type { Dataset } from "./data/types.ts";
import { Rig, THIRD } from "./rig.ts";
import { Bae } from "./ui/bae.ts";
import { Lookup } from "./ui/lookup.ts";
import { Panel } from "./ui/panel.ts";
import { Actors } from "./world/actors.ts";
import { WORLD, type Zone, buildClub } from "./world/club.ts";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

async function loadData(): Promise<Dataset> {
  const res = await fetch("data/data.json", { cache: "no-cache" });
  if (!res.ok) throw new Error(`data.json: HTTP ${res.status}`);
  const data = (await res.json()) as Dataset;
  data.ratingKind ??= "rating"; // data.json published before ratingKind existed
  return data;
}

async function main(): Promise<void> {
  const canvas = $<HTMLCanvasElement>("#game");
  const fb = new FrameBuffer(canvas);
  const renderer = new Renderer();
  const cam = new Camera();
  const club = buildClub();
  const rig = new Rig({ tx: WORLD / 2, ty: WORLD / 2, s: 0, yaw3: Math.PI / 4, vh3: 8, tz3: 1.5, pitch3: THIRD.pitch, shiftX: 0, shiftY: 0 });
  rig.bounds = { x0: 0, y0: 0, x1: WORLD, y1: WORLD };

  // The owner's scraped data.json (or the sample) is the default; visitors
  // can switch to public lookups of themselves and their friends.
  let owner: Dataset | null = null;
  try {
    owner = await loadData();
  } catch (e) {
    console.error(e);
  }
  const ownerReal = owner && owner.source !== "sample" ? owner : null;
  let data: Dataset | null = null; // what the club shows; set by setData()
  const actors = new Actors(club.courts, 0);

  const scene: Scene = {
    ground: club.ground,
    stacks: [...club.stacks, ...actors.stacks],
    balls: actors.balls,
    casters: actors.casters,
    clouds: actors.clouds.map((c) => c.inst),
    cloudShadow: actors.cloudShadow,
    skyTop: P.skyTop,
    skyHorizon: P.skyHorizon,
    haze: P.haze,
    fogStart: 220,
    fogEnd: 600,
  };

  const bae = new Bae($("#bae-face"), $("#bubble"), $("#bubble-text"));
  let cheers: Cheers | null = null;
  // Idle chatter: encouragement about the zone you're looking at, if any.
  bae.idle = () => (lookup.open ? undefined : cheers?.next(panel?.zoneId));
  bae.poke = () => cheers?.next(panel?.zoneId);
  let panel: Panel | null = null;
  const ratingZone = club.zones.find((z) => z.id === "rating");
  // Swaps the club over to a dataset: panel, terrace friends, labels, bae.
  const setData = (d: Dataset, changes: LevelChange[] = [], extra: Line[] = []) => {
    data = d;
    if (panel?.open) closeZone();
    if (panel) panel.setData(d);
    else {
      panel = new Panel($("#panel"), d);
      panel.onClose = closeZone;
    }
    actors.setFriendCount(d.players.length - 1);
    scene.stacks = [...club.stacks, ...actors.stacks];
    if (ratingZone) ratingZone.subtitle = d.ratingKind === "level" ? "YOUR LEVEL" : "YOUR RATING";
    const stamp = new Date(d.generatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    $("#updated").textContent =
      d.ratingKind === "level" ? `toernooi.nl lookup · ${stamp}` : `${d.source === "sample" ? "sample data · " : ""}updated ${stamp}`;
    cheers = new Cheers(d);
    bae.say([...extra, ...buildLines(d, changes, cheers)], true);
  };
  // Zones the bae is currently talking about get a bouncing marker.
  let hot: Line["zone"] | undefined;
  bae.onLine = (l) => (hot = l.zone);

  // ---- Sizing: integer pixel scale, crisp nearest-neighbour upscaling ----
  let pixelScale = 4;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const dw = Math.round(window.innerWidth * dpr);
    const dh = Math.round(window.innerHeight * dpr);
    pixelScale = Math.max(2, Math.round(Math.min(dw, dh) / 230));
    const w = Math.ceil(dw / pixelScale);
    const h = Math.ceil(dh / pixelScale);
    fb.resize(w, h);
    canvas.style.width = `${(w * pixelScale) / dpr}px`;
    canvas.style.height = `${(h * pixelScale) / dpr}px`;
    // Fit the whole club in the overview, whatever the aspect ratio.
    const aspect = w / h;
    rig.aspect = aspect;
    rig.overviewHalf = Math.max(WORLD * 0.5 * 1.02, (WORLD * 0.5 * 1.04) / aspect);
    updateShift();
  };
  const wide = () => window.innerWidth > window.innerHeight * 1.1 && window.innerWidth >= 760;
  const updateShift = () => {
    const open = (panel?.open ?? false) || lookup.open;
    let sx = 0;
    let sy = 0;
    if (open) {
      if (wide()) sx = -Math.min(460, window.innerWidth * 0.45) / window.innerWidth;
      else sy = 0.62;
    }
    rig.goal.shiftX = sx;
    rig.goal.shiftY = sy;
  };

  // ---- Public lookup -------------------------------------------------------
  const findBtn = $<HTMLButtonElement>("#find");
  const usePublic = async (picks: Picks, names?: Map<string, string>) => {
    const who = names?.get(picks.me);
    bae.say([{ text: `${who ? `Ooh, ${firstName(who)}! ` : ""}Give me a sec, I'm peeking at the toernooi.nl scoreboard...`, mood: "sly" }], true);
    findBtn.disabled = true;
    try {
      const { data: d, changes, failed } = await loadPublic(picks);
      const extra: Line[] = failed.length
        ? [{ text: `I couldn't load ${failed.length === 1 ? "one of your friends" : `${failed.length} of your friends`} right now. I'll try again next visit.`, mood: "sad" }]
        : [];
      setData(d, changes, extra);
    } catch (e) {
      console.error(e);
      const oops: Line = { text: `Oops, the lookup didn't work: ${(e as Error).message} Tap LOOK UP to try again.`, mood: "sad" };
      // Nothing on screen yet (shared link on first load): show the default club.
      if (!panel && owner) setData(owner, [], [oops]);
      else bae.say([oops], true);
    } finally {
      findBtn.disabled = false;
    }
  };
  const lookup = new Lookup($("#lookup"), {
    onDone: (picks, names) => {
      savePicks(picks);
      updateShift();
      void usePublic(picks, names);
    },
    onOwner: () => {
      savePicks(null);
      updateShift();
      if (owner) setData(owner);
    },
    onClose: updateShift,
  });
  const openLookup = () => {
    if (panel?.open) closeZone();
    const current =
      data?.ratingKind === "level"
        ? (() => {
            const [me, ...friends] = data.players.map((p) => ({ memberId: p.id, name: p.name, ...(p.club ? { place: p.club } : {}) }));
            return { me, friends };
          })()
        : null;
    lookup.show(current, true, !!ownerReal && data?.ratingKind === "level");
    updateShift();
  };
  findBtn.hidden = !API_URL;
  findBtn.addEventListener("click", openLookup);

  window.addEventListener("resize", resize);
  resize();

  // ---- Navigation ---------------------------------------------------------
  const openZone = (z: Zone) => {
    const p = panel;
    if (!p || !data || lookup.open) return;
    const d = data;
    hot = z.id;
    p.hide();
    rig.flyTo({ tx: z.view.x, ty: z.view.y, s: 2, yaw3: z.view.yaw, vh3: z.view.viewHalf, tz3: z.view.z, pitch3: z.view.pitch ?? THIRD.pitch }, 1.8, () => {
      p.show(z);
      updateShift();
      const cheer = z.id === "matches" || z.id === "rating" ? cheers?.next(z.id) : undefined;
      bae.say(cheer ? [zoneIntro(z.id, d), cheer] : [zoneIntro(z.id, d)], true);
      document.body.classList.add("panel-open");
    });
  };
  function closeZone(): void {
    panel?.hide();
    document.body.classList.remove("panel-open");
    updateShift();
    rig.flyTo({ tx: WORLD / 2, ty: WORLD / 2, s: 0, shiftX: 0, shiftY: 0 }, 1.6);
  }
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel?.open && !lookup.open) closeZone();
  });
  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-view]")) {
    btn.addEventListener("click", () => {
      if (panel?.open) {
        panel.hide();
        document.body.classList.remove("panel-open");
      }
      const s = Number(btn.dataset.view);
      rig.flyTo({ s, shiftX: 0, shiftY: 0, ...(s === 0 ? { tx: WORLD / 2, ty: WORLD / 2 } : {}) }, 1.4);
    });
  }

  const zoneAt = (cssX: number, cssY: number): Zone | null => {
    const px = (cssX / canvas.clientWidth) * fb.w;
    const py = (cssY / canvas.clientHeight) * fb.h;
    for (const h of [3, 0]) {
      const hit = cam.pickPlane(px, py, h);
      if (!hit) continue;
      for (const z of club.zones) {
        const [x0, y0, x1, y1] = z.rect;
        if (hit.x >= x0 && hit.x <= x1 && hit.y >= y0 && hit.y <= y1) return z;
      }
    }
    // Labels are tap targets too.
    for (const z of club.zones) {
      const r = labelRects.get(z.id);
      if (r && px >= r[0] && px <= r[2] && py >= r[1] && py <= r[3]) return z;
    }
    return null;
  };

  // ---- Input: tap, drag, pinch, wheel ------------------------------------
  const pointers = new Map<number, { x: number; y: number; sx: number; sy: number; t: number }>();
  let pinchDist = 0;
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY, sx: e.offsetX, sy: e.offsetY, t: performance.now() });
    if (pointers.size === 2) pinchDist = pdist();
  });
  const pdist = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x;
    const dy = e.offsetY - p.y;
    p.x = e.offsetX;
    p.y = e.offsetY;
    if (pointers.size === 2) {
      const d = pdist();
      if (pinchDist > 0) {
        const k = Math.log(d / pinchDist) * 1.6;
        rig.nudge((g) => (g.s += k));
      }
      pinchDist = d;
      return;
    }
    if (panel?.open) return;
    const st = rig.state;
    if (st.s > 1.55) {
      // Close up: orbit around the target.
      rig.nudge((g) => {
        g.yaw3 -= (dx / canvas.clientWidth) * Math.PI * 1.2;
        g.s -= (dy / canvas.clientHeight) * 1.2;
      });
    } else {
      // Overview: drag the ground under the finger.
      const sx = fb.w / canvas.clientWidth;
      const sy = fb.h / canvas.clientHeight;
      const a = cam.pickPlane(e.offsetX * sx, e.offsetY * sy, 0);
      const b = cam.pickPlane((e.offsetX - dx) * sx, (e.offsetY - dy) * sy, 0);
      if (a && b) rig.nudge((g) => ((g.tx += b.x - a.x), (g.ty += b.y - a.y)));
    }
  });
  const up = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (!p) return;
    const moved = Math.hypot(e.offsetX - p.sx, e.offsetY - p.sy);
    if (moved < 8 && performance.now() - p.t < 500 && !lookup.open) {
      const z = zoneAt(e.offsetX, e.offsetY);
      if (z) openZone(z);
      else if (panel?.open) closeZone();
    }
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", (e) => pointers.delete(e.pointerId));
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (panel?.open) return;
      rig.nudge((g) => (g.s -= e.deltaY * 0.0016));
    },
    { passive: false },
  );
  // Hover cursor feedback on desktop.
  canvas.addEventListener("mousemove", (e) => {
    canvas.style.cursor = zoneAt(e.offsetX, e.offsetY) ? "pointer" : "grab";
  });

  // ---- Labels drawn into the low-res frame --------------------------------
  const labelRects = new Map<string, [number, number, number, number]>();
  const proj: Projected = { x: 0, y: 0, d: 0 };
  const drawLabels = (time: number) => {
    labelRects.clear();
    if (panel?.open) return;
    const s = rig.state.s;
    if (s > 1.8) return;
    const scale = 1;
    // Nearest labels first; later ones get pushed up if they would overlap.
    const items = club.zones
      .map((z) => (cam.project(z.anchor[0], z.anchor[1], z.anchor[2], proj) ? { z, x: proj.x, y: proj.y, d: proj.d } : null))
      .filter((v): v is { z: Zone; x: number; y: number; d: number } => v !== null)
      .sort((a, b) => a.d - b.d);
    const taken: [number, number, number, number][] = [];
    for (const it of items) {
      const z = it.z;
      const bob = Math.round(Math.sin(time * 3 + z.anchor[0]) * 1.5);
      const isHot = hot === z.id;
      const tw = textWidth(z.subtitle, scale);
      const x = Math.round(it.x - tw / 2);
      let y = Math.round(it.y - 14 * scale);
      const lh = 5 * scale + 6;
      for (let guard = 0; guard < 6; guard++) {
        const hit = taken.find((r) => x - 4 < r[2] && x + tw + 4 > r[0] && y - 3 < r[3] && y + lh > r[1]);
        if (!hit) break;
        y = hit[1] - lh - 2;
      }
      taken.push([x - 4, y - 3, x + tw + 4, y + lh]);
      proj.x = it.x;
      y += bob;
      // Pill background.
      fillRect(fb, x - 3, y - 2, tw + 6, 5 * scale + 4, isHot ? P.pink : P.ink);
      drawText(fb, z.subtitle, x, y, isHot ? P.white : P.yellow, P.ink, scale);
      // Pointer triangle.
      const tx = Math.round(proj.x);
      const ty = y + 5 * scale + 2;
      for (let i = 0; i < 3; i++) for (let j = -2 + i; j <= 2 - i; j++) put(fb, tx + j, ty + i, isHot ? P.pink : P.ink);
      labelRects.set(z.id, [x - 4, y - 3, x + tw + 4, ty + 3]);
      if (isHot) {
        // A tennis ball bouncing on the label.
        const by = y - 5 - Math.abs(Math.round(Math.sin(time * 6) * 4));
        const bx = x + tw + 2;
        fillRect(fb, bx, by, 3, 3, P.ball);
        put(fb, bx, by, hex("#f4ffb0"));
      }
    }
  };

  // ---- Main loop ------------------------------------------------------------
  const debug = new URLSearchParams(location.search).has("debug");
  const dbg = $("#debug");
  if (debug) dbg.hidden = false;
  let last = performance.now();
  let fpsAcc = 0;
  let fpsN = 0;
  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const time = now / 1000;
    actors.update(dt, time);
    rig.update(dt);
    bae.update(dt, time);
    cam.setup(rig.params(), fb.w, fb.h);
    const t0 = performance.now();
    renderer.render(scene, cam, fb);
    drawLabels(time);
    fb.present();
    if (debug) {
      fpsAcc += performance.now() - t0;
      if (++fpsN === 30) {
        dbg.textContent = `${fb.w}x${fb.h} @${pixelScale}x · render ${(fpsAcc / fpsN).toFixed(1)}ms · stacks ${renderer.stats.stacks} · s ${rig.state.s.toFixed(2)}`;
        fpsAcc = 0;
        fpsN = 0;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (debug || import.meta.env.DEV) (window as unknown as { knltbae: unknown }).knltbae = { rig, club, openZone, closeZone, openLookup };

  // ---- Start: saved/shared picks, else the owner's data, else the demo ----
  const picks = API_URL ? readPicks() : null;
  if (owner && !picks) setData(owner);
  else if (!owner && !picks) bae.say([{ text: "Oops, I couldn't load the match data. Try again later?", mood: "sad" }], true);
  if (picks) void usePublic(picks);
  else if (!ownerReal && API_URL) {
    bae.say(
      [
        { text: "Psst! Everyone here is made up: it's a demo club. Tell me who you are and I'll fetch your real tournament results!", mood: "sly" },
        ...(owner ? buildLines(owner, [], (cheers = new Cheers(owner))) : []),
      ],
      true,
    );
    openLookup();
  }
}

main();
