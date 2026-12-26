// Pieces shared by the window, the MiniPlayer and the page's own playback bar.
import * as player from "./player.js";
import { favourites, toggle } from "./library.js";
import { icon } from "./icons.js";

const { clock, cover, current, state } = player;

export const esc = text => String(text).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const badge = track => track.explicit ? `<span class="e" title="Explicit">E</span>` : "";
export const art = (album, size, extra = "") =>
  `<img class="art" src="${cover(album, size)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" style="background-color:${album.tint}" ${extra}>`;
export const button = (action, glyph, size, label, extra = "") =>
  `<button type="button" class="ib" data-do="${action}" aria-label="${label}" title="${label}" ${extra}>${icon(glyph, size)}</button>`;

export const transport = (small, large, extras = true) => `<div class="transport">
  ${extras ? button("shuffle", "shuffle", small * 0.94, "Shuffle") : ""}
  ${button("prev", "prev", small * 1.3, "Previous")}
  <button type="button" class="ib pp" data-do="toggle" aria-label="Play">${icon("play", large)}${icon("pause", large)}</button>
  ${button("next", "next", small * 1.3, "Next")}
  ${extras ? `<button type="button" class="ib" data-do="repeat">${icon("repeat", small * 0.94)}${icon("repeat-one", small * 0.94)}</button>` : ""}
</div>`;
export const scrubber = `<input class="rng" data-p="seek" type="range" min="0" step="0.1" aria-label="Song position">`;
export const volume = `<div class="volume"><button type="button" class="ib mute" data-do="mute">${icon("volume-muted", 15)}${icon("volume", 15)}</button><input class="rng" data-p="volume" type="range" min="0" max="1" step="0.01" aria-label="Volume"></div>`;

const actions = {
  toggle: player.toggle, next: player.next, prev: player.prev, mute: player.toggleMute,
  shuffle: player.toggleShuffle, repeat: player.cycleRepeat,
  heart: () => toggle(favourites, current().id),
};
/** Runs a player control named by `data-do`. */
export function control(name) {
  actions[name]?.();
  return name in actions;
}

const fill = (range, value) => {
  range.value = value;
  range.style.setProperty("--f", (value - range.min) / (range.max - range.min) || 0);
};

/** Keeps every `data-p` element and player button under `root` up to date. */
export function bindPlayer(root) {
  root.addEventListener("input", event => {
    const kind = event.target.dataset.p;
    if (kind === "seek") { player.seek(event.target.valueAsNumber); draw(); }
    if (kind === "volume") player.setVolume(event.target.valueAsNumber);
  });

  let shown;
  function draw() {
    const at = Math.floor(player.position() * 4) / 4;
    if (at === shown) return;
    shown = at;
    const { seconds } = current();
    for (const node of root.querySelectorAll("[data-p]")) {
      const kind = node.dataset.p;
      if (kind === "seek") {
        fill(node, at);
        node.ariaValueText = `${clock(at)} of ${clock(seconds)}`;
      } else if (kind === "elapsed") node.textContent = clock(at);
      else if (kind === "remaining") node.textContent = `-${clock(seconds - at)}`;
    }
  }

  function sync() {
    const track = current(), { from, to } = player.excerpt(track);
    root.classList.toggle("playing", state.playing);
    root.classList.toggle("muted", state.muted);
    root.classList.toggle("loading", state.loading);
    root.classList.toggle("shuffled", state.shuffle);
    root.dataset.repeat = state.repeat;
    root.classList.toggle("loved", favourites.has(track.id));
    for (const node of root.querySelectorAll("[data-p]")) {
      switch (node.dataset.p) {
        case "title": node.textContent = track.title; break;
        case "artist": node.textContent = track.artist; break;
        case "album": node.textContent = track.album.name; break;
        case "explicit": node.hidden = !track.explicit; break;
        case "art": {
          const src = cover(track.album, node.dataset.size);
          if (node.getAttribute("src") !== src) { node.src = src; node.style.backgroundColor = track.album.tint; }
          break;
        }
        case "seek":
          node.max = track.seconds;
          node.style.setProperty("--from", from / track.seconds);
          node.style.setProperty("--to", to / track.seconds);
          break;
        case "volume":
          fill(node, state.muted ? 0 : state.volume);
          node.ariaValueText = state.muted ? "Muted" : `${Math.round(state.volume * 100)}%`;
      }
    }
    const label = (name, text) => root.querySelectorAll(`[data-do="${name}"]`).forEach(node => { node.ariaLabel = node.title = text; });
    label("toggle", state.playing ? "Pause" : "Play");
    label("mute", state.muted ? "Unmute" : "Mute");
    label("repeat", { off: "Repeat", all: "Repeat all", one: "Repeat one" }[state.repeat]);
    label("heart", favourites.has(track.id) ? "Favourited" : "Favourite");
    shown = null;
    draw();
  }
  player.on("change", sync);
  player.on("library", sync);
  player.watch(root, () => draw());
  sync();
  return sync;
}

/** The queue: the current song, then what follows. */
export function queueList() {
  const rows = state.queue.map((id, i) => {
    const track = player.tracks.get(id), now = i === state.index;
    if (i < state.index) return "";
    return `${i === state.index + 1 ? `<h4>Playing next<button type="button" data-do="queue-clear">Clear</button></h4>` : ""}
    <div class="qrow${now ? " on" : ""}" data-id="${id}" data-at="${i}" ${now ? "" : `draggable="true"`}>
      <button type="button" class="hit" data-do="queue-play" data-at="${i}" aria-label="Play ${esc(track.title)}"></button>
      ${art(track.album, 200)}<div class="names"><b>${esc(track.title)}</b><span>${esc(track.artist)}</span></div>
      ${now ? `<span class="bars"><i></i><i></i><i></i></span>` : button("queue-remove", "close", 12, "Remove from Queue", `data-at="${i}"`) + `<span class="grip">${icon("grip", 14)}</span>`}
    </div>`;
  });
  return `<div class="queue"><h4>Now playing</h4>${rows.join("")}${state.index + 1 < state.queue.length ? "" : `<div class="empty"><b>Nothing playing next</b><span>Play an album or playlist to build a queue.</span></div>`}</div>`;
}
export function queueAction(node) {
  const at = +node.dataset.at;
  if (node.dataset.do === "queue-play") at === state.index ? player.toggle() : player.playAt(at);
  else if (node.dataset.do === "queue-remove") player.remove(at);
  else if (node.dataset.do === "queue-clear") player.clearQueue();
  else return false;
  return true;
}
/** Drag songs into a new order. */
export function sortQueue(root) {
  let from = null;
  const row = event => event.target.closest?.(".qrow[draggable]");
  const clear = () => root.querySelectorAll(".drop").forEach(node => node.classList.remove("drop"));
  root.addEventListener("dragstart", event => {
    const node = row(event);
    if (!node) return;
    from = +node.dataset.at;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", "");
  });
  root.addEventListener("dragover", event => {
    const node = from !== null && row(event);
    if (!node) return;
    event.preventDefault();
    clear();
    node.classList.add("drop");
  });
  root.addEventListener("drop", event => {
    const node = from !== null && row(event);
    if (node) { event.preventDefault(); player.move(from, +node.dataset.at); }
  });
  root.addEventListener("dragend", () => { from = null; clear(); });
}

// A cover that can't load leaves its colour instead of a broken image.
document.addEventListener("error", ({ target }) => {
  if (target.matches?.("img[referrerpolicy]")) target.src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
}, true);
