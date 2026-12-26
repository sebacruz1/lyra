// Swaps each screenshot for a working copy of that part of Lyra. The picture stays if this fails.
import * as player from "./player.js";
import { LyraWindow } from "./window.js";
import { applyType } from "./lyrics.js";
import { mountEq } from "./eq.js";
import { mountMini } from "./mini.js";
import { mountTerminal } from "./terminal.js";
import { bindPlayer, control, scrubber, transport, volume } from "./parts.js";
import { icon } from "./icons.js";

const $ = id => document.getElementById(id);
applyType(document.documentElement);

const ready = (box, node) => {
  box.querySelector(".still[loading=lazy]")?.remove();
  box.append(node);
  box.classList.add("ready");
  return node;
};
const mount = (name, make) => {
  const box = document.querySelector(`[data-demo="${name}"]`);
  const node = document.createElement("div");
  ready(box, node);
  return make(node, box);
};

const main = mount("home", node => new LyraWindow(node, { route: "home", panel: "lyrics", scheme: "dark" }));
// Build long lists and extra lyric panels only as they approach the viewport.
const windows = [main];
const pending = new Map([
  ["library", { route: "smart/hires" }],
  ["lyrics", { panel: "lyrics", full: true, scheme: "dark" }],
  ["themes", { route: "albums" }],
]);
const nearby = new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) mountWindow(entry.target.dataset.demo);
}, { rootMargin: "120px 0px" });
function mountWindow(name) {
  if (!pending.has(name)) return;
  const instance = mount(name, node => new LyraWindow(node, pending.get(name)));
  nearby.unobserve(instance.host.parentNode);
  pending.delete(name);
  windows.push(instance);
}
for (const name of pending.keys()) {
  const box = document.querySelector(`[data-demo="${name}"]`);
  box.classList.add("pending");
  box.querySelector(".still")?.remove();
  nearby.observe(box);
}

mount("sound", (node, box) => {
  node.className = "eq";
  mountEq(node);
  const bar = ready(box, document.createElement("div"));
  bar.className = "listen";
  bar.innerHTML = `<img class="art" data-p="art" data-size="200" alt="" referrerpolicy="no-referrer"><div class="names"><b data-p="title"></b><span data-p="artist"></span></div>${transport(15, 20, false)}${scrubber}${volume}`;
  bindPlayer(bar);
  bar.addEventListener("click", event => control(event.target.closest("[data-do]")?.dataset.do));
});
mount("mini", node => mountMini(node, { restore: () => main.host.scrollIntoView({ block: "center" }) }));
mount("terminal", mountTerminal);

// ── The first window's tabs ──────────────────────────────────────────────────
const views = document.querySelector(".views");
const showTabs = () => {
  const full = !main.now.hidden, light = main.host.dataset.scheme === "light";
  for (const button of views.children) {
    const { view } = button.dataset;
    button.setAttribute("aria-pressed", String(view === "light" ? light : view === "now" ? full : !full && (view === "home" ? main.route === "home" : main.route.startsWith("artist"))));
  }
};
views.addEventListener("click", event => {
  const view = event.target.closest("[data-view]")?.dataset.view;
  if (view === "light") main.host.dataset.scheme = main.host.dataset.scheme === "light" ? "dark" : "light";
  else if (view === "now") main.setFull(true, "lyrics");
  else if (view) { main.setPanel(view === "home" && !main.host.classList.contains("narrow") ? "lyrics" : ""); main.go(view === "home" ? "home" : "artist/Tame Impala"); }
  showTabs();
});
main.host.addEventListener("navigate", showTabs);
showTabs();
views.hidden = false;

// ── Full-size windows ────────────────────────────────────────────────────────
const dialog = $("expanded");
let home = null;
for (const button of document.querySelectorAll("[data-expand]")) {
  button.hidden = false;
  button.onclick = () => {
    mountWindow(button.dataset.expand);
    const target = windows.find(({ host }) => host.parentNode.dataset.demo === button.dataset.expand);
    home = target.host.parentNode;
    home.style.height = `${home.offsetHeight}px`;
    dialog.append(target.host);
    dialog.showModal();
    target.host.classList.add("engaged");
  };
}
dialog.addEventListener("close", () => {
  home?.append(dialog.querySelector(".lw"));
  home?.style.removeProperty("height");
  home = null;
});
dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
// Escape first closes a menu or Now Playing inside the window.
dialog.addEventListener("cancel", event => {
  const open = windows.find(({ host }) => dialog.contains(host));
  if (open?.layer.firstChild) { event.preventDefault(); open.closePop(); }
});

// ── The page's own playback bar controls the song while it can be heard ──────
const bar = document.querySelector(".playbar"), seek = $("seek"), sound = $("sound");
const { state } = player;
const tour = { play: $("play").ariaLabel, prev: $("prev").ariaLabel, next: $("next").ariaLabel, thumb: bar.querySelector(".thumb").src, note: bar.querySelector(".title span").textContent };
sound.innerHTML = icon("volume-muted", 20) + icon("volume", 20);
sound.hidden = false;
sound.onclick = player.toggleMute;
const labels = values => { for (const [id, text] of Object.entries(values)) $(id).ariaLabel = text; };
function syncBar() {
  const song = !state.muted, was = bar.classList.contains("song");
  sound.ariaLabel = sound.title = song ? "Mute" : `Play ${player.current().title}`;
  bar.classList.toggle("song", song);
  bar.classList.toggle("audible", song);
  if (song) {
    const track = player.current();
    bar.classList.toggle("playing", state.playing);
    $("track").textContent = track.title;
    bar.querySelector(".title span").textContent = track.artist;
    const cover = player.cover(track.album, 100), thumb = bar.querySelector(".thumb");
    if (thumb.src !== cover) thumb.src = cover;
    labels({ play: state.playing ? "Pause" : "Play", prev: "Previous song", next: "Next song", seek: "Song position" });
    seek.max = track.seconds;
    drawBar();
  } else if (was) {
    bar.classList.remove("playing");
    bar.querySelector(".title span").textContent = tour.note;
    bar.querySelector(".thumb").src = tour.thumb;
    labels({ play: tour.play, prev: tour.prev, next: tour.next, seek: "Scroll position" });
    seek.max = 1000;
    seek.style.removeProperty("--progress");
    dispatchEvent(new Event("scroll"));
  }
}
function drawBar() {
  if (!bar.classList.contains("song")) return;
  const at = player.position(), { seconds } = player.current();
  if (Math.abs(seek.value - at) < 0.2) return;
  seek.value = at;
  seek.style.setProperty("--progress", at / seconds);
  seek.ariaValueText = `${player.clock(at)} of ${player.clock(seconds)}`;
}
bar.addEventListener("click", event => {
  const id = bar.classList.contains("song") && event.target.closest("#play, #prev, #next")?.id;
  if (!id) return;
  event.stopPropagation();
  ({ play: player.toggle, prev: player.prev, next: player.next })[id]();
}, true);
bar.addEventListener("input", event => {
  if (!bar.classList.contains("song")) return;
  event.stopPropagation();
  player.seek(seek.valueAsNumber);
}, true);
player.on("change", syncBar);
player.watchProgress(bar, drawBar);
syncBar();

if (!player.calm.matches) player.preview();
