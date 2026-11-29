import { type Dataset, type Match, type Player, ratingDelta } from "../data/types.ts";
import { firstName, fmtDelta, fmtRating, when } from "../data/lines.ts";
import type { Zone } from "../world/club.ts";
import { drawRatingChart } from "./chart.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Lower rating = better, so a negative delta is good news.
function deltaChip(d: number | null): string {
  if (d == null) return `<span class="chip chip--none">no rating info</span>`;
  const cls = d < 0 ? "good" : d > 0 ? "bad" : "flat";
  const arrow = d < 0 ? "▲" : d > 0 ? "▼" : "■";
  return `<span class="chip chip--${cls}" title="${d < 0 ? "Rating improved" : d > 0 ? "Rating got worse" : "No change"}">${arrow} ${fmtDelta(d, 4)}</span>`;
}

function matchCard(m: Match, who?: Player): string {
  const d = ratingDelta(m);
  const res = m.won == null ? "–" : m.won ? "W" : "L";
  const partner = m.partner ? ` <span class="muted">with ${esc(m.partner)}</span>` : "";
  return `
  <li class="match match--${m.won ? "won" : m.won === false ? "lost" : "na"}">
    <div class="match__res">${res}</div>
    <div class="match__body">
      <div class="match__top">
        ${who ? `<b>${esc(firstName(who.name))}</b> · ` : ""}<span>vs ${esc(m.opponents.join(" & "))}</span>${partner}
      </div>
      <div class="match__meta">${esc(m.event)}${m.round ? ` · ${esc(m.round)}` : ""} · ${when(m.date)} · ${m.discipline}</div>
    </div>
    <div class="match__side">
      <div class="match__score">${esc(m.score)}</div>
      ${deltaChip(d)}
      ${m.ratingAfter != null ? `<div class="match__rating">${fmtRating(m.ratingBefore, 4)} → <b>${fmtRating(m.ratingAfter, 4)}</b></div>` : ""}
    </div>
  </li>`;
}

function sumDelta(ms: Match[], disc: "singles" | "doubles", days: number): number {
  const cut = Date.now() - days * 86400000;
  return ms
    .filter((m) => m.discipline === disc && new Date(m.date).getTime() >= cut)
    .reduce((a, m) => a + (ratingDelta(m) ?? 0), 0);
}

export class Panel {
  private zone: Zone | null = null;
  onClose?: () => void;
  private friendId: string | null = null;

  constructor(
    private root: HTMLElement,
    private data: Dataset,
  ) {
    root.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-close]")) this.onClose?.();
      const f = t.closest<HTMLElement>("[data-friend]");
      if (f) {
        this.friendId = this.friendId === f.dataset.friend ? null : f.dataset.friend!;
        this.render();
      }
    });
  }

  get open(): boolean {
    return this.zone !== null;
  }

  show(zone: Zone): void {
    this.zone = zone;
    this.friendId = null;
    this.render();
    this.root.scrollTop = 0;
    this.root.classList.add("open");
    this.root.setAttribute("aria-hidden", "false");
  }

  hide(): void {
    this.zone = null;
    this.root.classList.remove("open");
    this.root.setAttribute("aria-hidden", "true");
  }

  private render(): void {
    const z = this.zone;
    if (!z) return;
    const head = `
      <header class="panel__head">
        <div>
          <div class="panel__kicker">${esc(z.title)}</div>
          <h2>${esc(z.subtitle)}</h2>
        </div>
        <button class="btn" data-close aria-label="Back to the club">✕</button>
      </header>`;
    let body = "";
    switch (z.id) {
      case "matches":
        body = this.matches();
        break;
      case "rating":
        body = this.rating();
        break;
      case "friends":
        body = this.friends();
        break;
      case "feed":
        body = this.feed();
        break;
    }
    this.root.innerHTML = head + `<div class="panel__body">${body}</div>`;
    const chart = this.root.querySelector<HTMLCanvasElement>("canvas[data-chart]");
    if (chart) {
      const p = this.data.players.find((x) => x.id === chart.dataset.chart);
      if (p) drawRatingChart(chart, p.history);
    }
  }

  private me(): Player | undefined {
    return this.data.players.find((p) => p.id === this.data.me);
  }

  private matches(): string {
    const ms = this.data.matches.filter((m) => m.playerId === this.data.me);
    if (!ms.length) return `<p class="empty">No matches yet. Go hit some balls!</p>`;
    const won = ms.filter((m) => m.won).length;
    return `
      <div class="stats">
        <div class="stat"><span>${ms.length}</span>played</div>
        <div class="stat"><span>${won}</span>won</div>
        <div class="stat"><span>${Math.round((won / ms.length) * 100)}%</span>win rate</div>
      </div>
      <ul class="matches">${ms.map((m) => matchCard(m)).join("")}</ul>`;
  }

  private rating(): string {
    const me = this.me();
    if (!me) return `<p class="empty">No profile found.</p>`;
    const ms = this.data.matches.filter((m) => m.playerId === me.id);
    const tile = (label: string, r: number | null, d30: number) => `
      <div class="rating-tile">
        <div class="rating-tile__label">${label}</div>
        <div class="rating-tile__value">${fmtRating(r, 4)}</div>
        <div class="rating-tile__delta">${deltaChip(d30 === 0 ? 0 : d30)} <span class="muted">30 days</span></div>
      </div>`;
    const changes = ms.filter((m) => ratingDelta(m) != null).slice(0, 8);
    return `
      <div class="rating-tiles">
        ${tile("Singles", me.rating.singles, sumDelta(ms, "singles", 30))}
        ${tile("Doubles", me.rating.doubles, sumDelta(ms, "doubles", 30))}
      </div>
      <div class="chart-wrap">
        <canvas data-chart="${esc(me.id)}" class="chart" aria-label="Rating history chart"></canvas>
        <div class="legend"><span class="sw sw--s"></span>singles <span class="sw sw--d"></span>doubles <span class="muted">· higher on the chart = better</span></div>
      </div>
      <h3>Latest rating changes</h3>
      <ul class="matches">${changes.map((m) => matchCard(m)).join("")}</ul>
      <p class="hint">KNLTB ratings: lower is better. ▲ green means you improved.</p>`;
  }

  private friends(): string {
    const me = this.me();
    const friends = this.data.players.filter((p) => p.id !== this.data.me);
    const all = me ? [me, ...friends] : friends;
    const ranked = [...all].sort((a, b) => (a.rating.singles ?? 99) - (b.rating.singles ?? 99));
    const rows = ranked
      .map((p, i) => {
        const ms = this.data.matches.filter((m) => m.playerId === p.id);
        const last = ms[0];
        const open = this.friendId === p.id;
        return `
        <li class="friend ${p.id === this.data.me ? "friend--me" : ""} ${open ? "friend--open" : ""}">
          <button class="friend__row" data-friend="${esc(p.id)}" aria-expanded="${open}">
            <span class="friend__rank">${i + 1}</span>
            <span class="friend__name">${esc(p.name)}${p.id === this.data.me ? " (you)" : ""}<small>${esc(p.club ?? "")}</small></span>
            <span class="friend__ratings">
              <span>S ${fmtRating(p.rating.singles)}</span>
              <span>D ${fmtRating(p.rating.doubles)}</span>
            </span>
            ${last ? deltaChip(ratingDelta(last)) : ""}
          </button>
          ${
            open
              ? `<div class="friend__detail">
                  <canvas data-chart="${esc(p.id)}" class="chart"></canvas>
                  <ul class="matches">${ms.slice(0, 10).map((m) => matchCard(m)).join("")}</ul>
                </div>`
              : ""
          }
        </li>`;
      })
      .join("");
    return `<p class="hint">Ranked by singles rating. Tap someone for their matches.</p><ol class="friends">${rows}</ol>`;
  }

  private feed(): string {
    const byId = new Map(this.data.players.map((p) => [p.id, p]));
    const ms = this.data.matches.slice(0, 40);
    return `<ul class="matches">${ms.map((m) => matchCard(m, byId.get(m.playerId))).join("")}</ul>`;
  }
}
