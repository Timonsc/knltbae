// The "look up a player" sheet: pick who you are by name or KNLTB member
// number, then add friends the same way. Plain DOM in the panel's pixel style.

import type { SearchHit } from "../data/api.ts";
import { MAX_FRIENDS, type Picks, isMemberId, searchPlayers } from "../data/lookup.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Step = "me" | "friends";

export interface LookupOptions {
  /** Called with the chosen players when the visitor is done. */
  onDone: (picks: Picks, names: Map<string, string>) => void;
  /** Offered when the club owner's own data exists; switches back to it. */
  onOwner?: () => void;
  onClose?: () => void;
}

export class Lookup {
  private step: Step = "me";
  private me: SearchHit | null = null;
  private friends: SearchHit[] = [];
  private hits: SearchHit[] | null = null;
  private query = "";
  private status: "idle" | "busy" | "error" = "idle";
  private error = "";
  private seq = 0;
  private closable = true;
  private ownerAvailable = false;

  constructor(
    private root: HTMLElement,
    private opts: LookupOptions,
  ) {
    root.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t.closest("[data-close]")) this.close();
      else if (t.closest("[data-owner]")) {
        this.hide();
        this.opts.onOwner?.();
      } else if (t.closest("[data-done]")) this.done();
      else if (t.closest("[data-change-me]")) this.go("me");
      else if (t.closest("[data-next]")) this.go("friends");
      const pick = t.closest<HTMLElement>("[data-pick]");
      if (pick) this.pick(pick.dataset.pick!);
      const drop = t.closest<HTMLElement>("[data-drop]");
      if (drop) {
        this.friends = this.friends.filter((f) => f.memberId !== drop.dataset.drop);
        this.render();
      }
    });
    new ResizeObserver(() => {
      if (this.open) document.documentElement.style.setProperty("--lookup-h", `${root.offsetHeight}px`);
    }).observe(root);
    root.addEventListener("submit", (e) => {
      e.preventDefault();
      const input = root.querySelector<HTMLInputElement>("input[name=q]");
      if (input) void this.search(input.value);
    });
    root.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this.closable) {
        e.stopPropagation();
        this.close();
      }
    });
  }

  get open(): boolean {
    return this.root.classList.contains("open");
  }

  /** Opens the sheet, prefilled with the current players when there are any. */
  show(current: { me: SearchHit; friends: SearchHit[] } | null, closable: boolean, owner: boolean): void {
    this.me = current?.me ?? null;
    this.friends = current?.friends ?? [];
    this.step = this.me ? "friends" : "me";
    this.closable = closable;
    this.ownerAvailable = owner;
    this.reset();
    this.root.classList.add("open");
    this.root.setAttribute("aria-hidden", "false");
    document.body.classList.add("lookup-open");
    this.root.querySelector<HTMLInputElement>("input[name=q]")?.focus({ preventScroll: true });
  }

  hide(): void {
    this.root.classList.remove("open");
    this.root.setAttribute("aria-hidden", "true");
    document.body.classList.remove("lookup-open");
  }

  private close(): void {
    if (!this.closable) return;
    this.hide();
    this.opts.onClose?.();
  }

  private reset(): void {
    this.hits = null;
    this.query = "";
    this.status = "idle";
    this.seq++;
    this.render();
  }

  private go(step: Step): void {
    this.step = step;
    this.reset();
    this.root.querySelector<HTMLInputElement>("input[name=q]")?.focus({ preventScroll: true });
  }

  private pick(id: string): void {
    const hit = this.hits?.find((h) => h.memberId === id);
    if (!hit) return;
    if (this.step === "me") {
      this.me = hit;
      this.friends = this.friends.filter((f) => f.memberId !== hit.memberId);
      this.go("friends");
      return;
    }
    if (hit.memberId === this.me?.memberId || this.friends.some((f) => f.memberId === hit.memberId)) return;
    if (this.friends.length >= MAX_FRIENDS) return;
    this.friends.push(hit);
    this.render();
  }

  private done(): void {
    if (!this.me) return;
    const names = new Map([this.me, ...this.friends].map((h) => [h.memberId, h.name]));
    this.hide();
    this.opts.onDone({ me: this.me.memberId, friends: this.friends.map((f) => f.memberId) }, names);
  }

  private async search(q: string): Promise<void> {
    const term = q.replace(/\s+/g, " ").trim();
    this.query = term;
    if (term.length < 2) {
      this.status = "error";
      this.error = "Type at least 2 letters, or a member number.";
      this.render();
      return;
    }
    const seq = ++this.seq;
    this.status = "busy";
    this.render();
    try {
      const hits = await searchPlayers(term);
      if (seq !== this.seq) return;
      this.hits = hits;
      this.status = "idle";
    } catch (e) {
      if (seq !== this.seq) return;
      this.status = "error";
      this.error = (e as Error).message;
    }
    this.render();
    this.root.querySelector<HTMLElement>(".lookup__results")?.scrollIntoView({ block: "nearest" });
  }

  private render(): void {
    const meStep = this.step === "me";
    const taken = new Set([this.me?.memberId, ...this.friends.map((f) => f.memberId)]);
    const full = !meStep && this.friends.length >= MAX_FRIENDS;
    const results = (() => {
      if (this.status === "busy") return `<p class="hint lookup__status">Peeking at the scoreboard…</p>`;
      if (this.status === "error") return `<p class="hint lookup__status lookup__status--error">${esc(this.error)}</p>`;
      if (!this.hits) return "";
      if (!this.hits.length)
        return `<p class="hint lookup__status">Nobody found for “${esc(this.query)}”. ${isMemberId(this.query) ? "Check the number?" : "Try the full last name, or a member number."}</p>`;
      return `<ul class="lookup__results">${this.hits
        .map((h) => {
          const added = !meStep && taken.has(h.memberId);
          return `<li><button class="hit" data-pick="${esc(h.memberId)}" ${added || (full && !added) ? "disabled" : ""}>
            <span class="hit__name">${esc(h.name)}<small>${esc([h.place, h.memberId].filter(Boolean).join(" · "))}</small></span>
            <span class="hit__add">${meStep ? "ME" : added ? "✓" : "+"}</span>
          </button></li>`;
        })
        .join("")}</ul>`;
    })();
    const chips = this.friends
      .map((f) => `<li class="pick"><span>${esc(f.name)}</span><button class="pick__x" data-drop="${esc(f.memberId)}" aria-label="Remove ${esc(f.name)}">✕</button></li>`)
      .join("");
    this.root.innerHTML = `
      <header class="panel__head">
        <div>
          <div class="panel__kicker">${meStep ? "STEP 1 OF 2" : "STEP 2 OF 2"} · LOOK UP</div>
          <h2>${meStep ? "WHO ARE YOU?" : "ADD FRIENDS"}</h2>
        </div>
        ${this.closable ? `<button class="btn" data-close aria-label="Close">✕</button>` : ""}
      </header>
      <div class="lookup__body">
        ${
          meStep
            ? `<p class="hint">Type your name or KNLTB member number (bondsnummer). I'll look up your public tournament results on toernooi.nl.</p>`
            : `<div class="lookup__me"><span class="muted">You:</span> <b>${esc(this.me!.name)}</b> <button class="link" data-change-me>change</button></div>
               <p class="hint">Add up to ${MAX_FRIENDS} friends to hang out on the terrace${this.friends.length ? ` (${this.friends.length} added)` : ""}.</p>
               ${chips ? `<ul class="picks">${chips}</ul>` : ""}`
        }
        <form class="lookup__form" role="search">
          <input name="q" type="search" inputmode="search" autocomplete="off" spellcheck="false" maxlength="60"
            placeholder="${meStep ? "e.g. Jansen or 12345678" : "Friend's name or number"}" value="${esc(this.query)}" aria-label="Name or member number" ${full ? "disabled" : ""} />
          <button class="btn" type="submit" ${full ? "disabled" : ""}>FIND</button>
        </form>
        ${results}
        <div class="lookup__foot">
          ${!meStep ? `<button class="btn btn--go" data-done>LET'S GO ▶</button>` : this.me ? `<button class="btn btn--go" data-next>KEEP ${esc(this.me.name.split(" ")[0].toUpperCase())} ▶</button>` : ""}
          ${this.ownerAvailable ? `<button class="link" data-owner>Back to the club owner's data</button>` : ""}
          <p class="fineprint">Public results from toernooi.nl, fetched through a small lookup service that caches them for 30 minutes. No login. Your picks stay in this browser and the page link.</p>
        </div>
      </div>`;
  }
}
