// Synced lyrics, following crates/lyra-app/src/ui/lyrics.rs. The words are fetched from LRCLIB
// while the page is open; excerpts.js only holds the timing of each word inside the preview.
import { calm, current, excerpt, on, position, refresh, seek, state, unwatch, watch } from "./player.js";
import { excerpts } from "./excerpts.js";

export const fonts = {
  // Size and line height next to Sans, weight, tracking: LyricsFont::style in theme.rs.
  Sans: ["Inter", 1, 700, -0.015, 1.32],
  Serif: ["Lyra Serif", 1.1, 640, -0.005, 1.3],
  Poetic: ["Lyra Poetic", 1.04, 620, -0.003, 1.32],
  Editorial: ["Lyra Editorial", 1.28, 500, 0.004, 1.3],
  Display: ["Lyra Display", 1.12, 720, -0.015, 1.24],
  Script: ["Lyra Script", 1.3, 560, 0, 1.3],
  Rounded: ["Lyra Rounded", 1.08, 700, 0, 1.32],
  Mono: ["Lyra Mono", 0.92, 620, -0.01, 1.42],
};
export const sizes = { Small: 0.85, Default: 1, Large: 1.15, Larger: 1.3 };
export const weights = { Light: -220, Default: 0, Bold: 160 };
export const type = { font: "Sans", size: "Default", weight: "Default" };

const GAP = 5, HOLD = 5000;
const songs = new Map();
export function lyricsFor(track) {
  const [id, , cue, timing = {}] = excerpts[track.id] || [];
  if (!id) return Promise.resolve(null);
  if (!songs.has(id)) {
    const job = fetch(`https://lrclib.net/api/get/${id}`, { referrerPolicy: "no-referrer" })
      .then(reply => reply.ok ? reply.json() : Promise.reject(new Error(reply.status)))
      .then(song => ({ lines: parse(song.syncedLyrics, timing, track.seconds), estimated: cue === undefined, lineOnly: excerpts[track.id].length < 4 }));
    job.catch(() => songs.delete(id));
    songs.set(id, job);
  }
  return songs.get(id).catch(() => null);
}

function parse(text, timing, seconds) {
  const lines = [];
  for (const row of text.split("\n")) {
    const match = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (match) lines.push({ start: match[1] * 60 + +match[2], text: match[3].trim() });
  }
  lines.forEach((line, i) => {
    const words = line.text.split(/\s+/).filter(Boolean);
    const limit = lines[i + 1]?.start ?? seconds;
    const known = timing[i];
    let starts, end;
    if (known && known.length === words.length + 1) {
      starts = known.slice(0, -1);
      end = known.at(-1);
      line.start = starts[0];
    } else {
      // Share the line between its words by length.
      const weight = words.map(word => word.length + 2.5), total = weight.reduce((a, b) => a + b, 0);
      end = line.start + Math.min((limit - line.start) * 0.92, total * 0.115);
      let at = line.start;
      starts = weight.map(w => { const start = at; at += (end - line.start) * w / total; return start; });
    }
    line.end = end;
    line.words = words.map((word, k) => ({ text: word, start: starts[k], end: starts[k + 1] ?? end }));
  });
  return lines.filter(line => line.words.length);
}

export class LyricsView {
  /** `big` is the full-screen layout: large type, blurred neighbours and a centred line. */
  constructor(host, { big = false } = {}) {
    this.host = host;
    this.big = big;
    host.classList.add("lyrics");
    host.classList.toggle("big", big);
    this.active = -2;
    this.holdUntil = 0;
    host.addEventListener("wheel", () => this.hold(), { passive: true });
    host.addEventListener("touchmove", () => this.hold(), { passive: true });
    host.addEventListener("click", event => {
      const line = event.target.closest("[data-line]");
      if (!line) return;
      this.holdUntil = 0;
      seek(this.lines[line.dataset.line].start);
    });
    host.addEventListener("keydown", event => {
      const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
      const line = step && event.target.closest("[data-line]");
      if (!line) return;
      event.preventDefault();
      const target = this.nodes[+line.dataset.line + step];
      if (target) { target.click(); target.focus({ preventScroll: true }); }
    });
    this.resize = new ResizeObserver(() => { this.measure(); refresh(); });
    this.resize.observe(host);
    watch(host, step => this.draw(step));
    this.load();
  }

  destroy() {
    this.resize.disconnect();
    unwatch(this.host);
    this.host = null;
  }

  hold() {
    if (this.host.closest(".engaged, .mini")) this.holdUntil = performance.now() + HOLD;
  }

  async load() {
    const track = this.track = current();
    this.lines = null;
    this.host.classList.remove("line-only");
    this.host.replaceChildren();
    const song = await lyricsFor(track);
    if (!this.host || this.track !== track) return;
    if (!song) {
      const [title, text] = track.id in excerpts && !excerpts[track.id] ? ["Instrumental", "This song has no words."]
        : ["No lyrics available", "Play a song with synced lyrics to follow along here."];
      this.host.innerHTML = `<div class="empty"><b>${title}</b><span>${text}</span></div>`;
      return;
    }
    const { lines, estimated } = song;
    this.lineOnly = song.lineOnly;
    this.host.classList.toggle("line-only", this.lineOnly);
    this.lines = lines;
    this.active = -2;
    const column = document.createElement("div");
    column.className = "column";
    column.role = "group";
    column.ariaLabel = "Jump to a lyric";
    if (estimated) {
      const hint = document.createElement("div");
      hint.className = "sync-hint";
      hint.textContent = "Estimated line timing";
      column.append(hint);
    }
    this.gaps = [];
    this.nodes = lines.map((line, i) => {
      const gapFrom = i ? lines[i - 1].end : 0;
      if (line.start - gapFrom >= GAP) {
        const dots = document.createElement("div");
        dots.className = "dots";
        dots.innerHTML = "<i></i><i></i><i></i>";
        column.append(dots);
        this.gaps.push({ node: dots, before: i, from: gapFrom, to: line.start });
      }
      const node = document.createElement("button");
      node.type = "button";
      node.dataset.line = i;
      node.tabIndex = i === 0 ? 0 : -1;
      // Timing data is shared across panels. Keep word elements local to this view.
      line.words.forEach((word, k) => {
        const span = document.createElement("span");
        span.textContent = word.text;
        if (k) node.append(" ");
        node.append(span);
      });
      column.append(node);
      return node;
    });
    this.host.append(column);
    this.measure();
    this.jump = true;
    refresh();
  }

  measure() {
    if (!this.lines) return;
    this.height = this.host.clientHeight;
    this.centers = this.nodes.map(node => node.offsetTop + node.offsetHeight / 2);
    this.dotCenters = this.gaps.map(({ node }) => node.offsetTop + node.offsetHeight / 2);
    const anchor = this.anchor();
    this.host.firstChild.style.paddingBlock = `${this.big ? anchor : 16}px ${this.height - anchor}px`;
    this.centers = this.nodes.map(node => node.offsetTop + node.offsetHeight / 2);
    this.dotCenters = this.gaps.map(({ node }) => node.offsetTop + node.offsetHeight / 2);
    this.jump = true;
  }
  anchor() {
    return this.big ? this.height * 0.36 : Math.min(96, this.height * 0.35);
  }

  draw(step) {
    if (current() !== this.track) { this.load(); return false; }
    if (!this.lines || this.host.closest("[inert]")) return false;
    const at = position(), lines = this.lines;
    let line = lines.findLastIndex(({ start }) => start <= at);

    // The next line starts to rise a moment before it is sung.
    const ahead = lines.findLastIndex(({ start }) => start <= at + 0.23);
    const gap = this.gaps.findIndex(({ from, to }) => at + 0.1 >= from && at < to - 0.23);
    // During an instrumental break, clear the preceding line while the dots are active.
    if (this.lineOnly && this.gaps.some(({ from, to }) => at >= from && at < to)) line = -1;
    if (line !== this.active) this.focus(line);
    if (!this.lineOnly) this.paint(line, at);
    this.gaps.forEach(({ node, from, to }, i) => {
      node.classList.toggle("on", i === gap);
      if (i === gap) node.style.setProperty("--f", (at - from) / (to - from));
    });
    if (performance.now() < this.holdUntil) return true;
    const center = gap >= 0 ? this.dotCenters[gap] : this.centers[Math.max(0, ahead)];
    const target = Math.max(0, center - this.anchor());
    this.y = this.jump || calm.matches ? target
      : Math.abs(this.host.scrollTop - this.y) > 2 ? this.host.scrollTop : this.y;
    this.jump = false;
    this.y += (target - this.y) * (1 - Math.exp(-step / 0.15));
    this.host.scrollTop = this.y;
    return state.playing || Math.abs(target - this.y) > 0.5;
  }

  focus(line) {
    const old = this.nodes[this.active];
    if (old) for (const span of old.children) span.removeAttribute("style");
    this.nodes.forEach((node, i) => {
      const distance = Math.abs(i - line);
      node.style.setProperty("--a", i === line ? 1 : line < 0 ? 0.5 : i < line ? 0.38 : 0.49);
      node.style.setProperty("--b", line < 0 || !distance || distance > 6 || calm.matches ? "0px" : `${[0, 0.65, 1.15][distance] ?? 1.65}px`);
      if (i === line) node.setAttribute("aria-current", "true");
      else node.removeAttribute("aria-current");
      node.tabIndex = i === Math.max(0, line) ? 0 : -1;
    });
    this.active = line;
  }

  paint(line, at) {
    const now = this.lines[line];
    if (!now) return;
    now.words.forEach((word, k) => {
      const span = this.nodes[line].children[k], long = (word.end - word.start) * 1000;
      const p = Math.min(1, Math.max(0, (at - word.start) / (word.end - word.start)));
      // Only the word being sung changes on every frame.
      if ((p === 0 || p === 1) && span.style.getPropertyValue("--p") === String(p)) return;
      // emphasis() in lyrics.rs: long notes lift and glow more than quick ones.
      const lift = calm.matches || p <= 0 || p >= 1 ? 0
        : Math.sin(Math.PI * p) ** 2 * (0.12 + 0.88 * Math.min(1, Math.max(0, (long - 160) / 750)));
      span.style.setProperty("--p", p);
      span.style.transform = lift ? `translateY(${-0.085 * lift}em) scale(${1 + 0.042 * lift})` : "";
      span.style.filter = lift > 0.05 ? `drop-shadow(0 0 ${0.21 * lift}em color-mix(in srgb, var(--lit) ${50 * lift}%, transparent))` : "";
    });
  }
}

export function setType(change) {
  Object.assign(type, change);
  applyType(document.documentElement);
}
export function applyType(root) {
  const [family, scale, weight, tracking, height] = fonts[type.font];
  root.style.setProperty("--ly-font", `"${family}", Inter, sans-serif`);
  root.style.setProperty("--ly-scale", scale * sizes[type.size]);
  root.style.setProperty("--ly-weight", Math.min(900, Math.max(300, weight + weights[type.weight])));
  root.style.setProperty("--ly-tracking", tracking + "em");
  root.style.setProperty("--ly-height", height);
  root.style.setProperty("--ly-style", type.font === "Poetic" ? "italic" : "normal");
}
