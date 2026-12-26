// The MiniPlayer, following crates/lyra-app/src/ui/mini.rs.
import * as player from "./player.js";
import { LyricsView } from "./lyrics.js";
import { bindPlayer, button, control, queueAction, queueList, scrubber, sortQueue, transport, volume } from "./parts.js";

export function mountMini(host, { restore }) {
  host.className = "mini";
  host.role = "group";
  host.ariaLabel = "MiniPlayer, interactive demo";
  const names = `<div class="names"><b><span data-p="title"></span><span class="e" data-p="explicit">E</span></b><span><span data-p="artist"></span><span class="long"> · <span data-p="album"></span></span></span></div>`;
  const panels = button("mini-lyrics", "lyrics", 15, "Lyrics", `data-panel="lyrics"`) + button("mini-queue", "queue", 15, "Playing next", `data-panel="queue"`);
  const pin = "documentPictureInPicture" in window ? button("mini-pin", "pin", 14, "Keep on top", `aria-pressed="false"`) : "";
  host.innerHTML = `<div class="square"><img class="art" data-p="art" data-size="800" alt="" referrerpolicy="no-referrer">
      <div class="over"><div class="top"><span class="glass">${button("mini-exit", "expand", 14, "Return to main window")}</span><span class="glass">${button("mini-strip", "mini-strip", 14, "Switch to compact strip")}${pin && "<i></i>" + pin}</span></div>
        <div class="card glass">${names}${transport(17, 22, false)}<div class="scrub"><time data-p="elapsed"></time>${scrubber}<time data-p="remaining"></time></div><div class="tools">${volume}<span class="grow"></span>${panels}</div></div></div></div>
    <div class="strip glass"><img class="art" data-p="art" data-size="200" alt="" referrerpolicy="no-referrer">${names}
      <div class="ends"><div>${panels}${button("mini-square", "mini-square", 13, "Switch to square artwork")}${pin}${button("mini-exit", "expand", 13, "Return to main window")}</div>${transport(12, 18, false)}</div>${scrubber}</div>
    <div class="drawer scroll" hidden></div>`;
  let drawer = host.querySelector(".drawer"), panel = "", view;
  bindPlayer(host);
  sortQueue(host);

  function open(name) {
    panel = panel === name ? "" : name;
    view?.destroy();
    view = null;
    const fresh = Object.assign(document.createElement("div"), { className: "drawer scroll", hidden: !panel });
    drawer.replaceWith(fresh);
    drawer = fresh;
    host.classList.toggle("opened", Boolean(panel));
    for (const node of host.querySelectorAll("[data-panel]")) node.setAttribute("aria-pressed", node.dataset.panel === panel);
    if (panel === "lyrics") view = new LyricsView(drawer);
    if (panel === "queue") drawer.innerHTML = queueList();
    size();
  }
  player.on("change", () => { if (panel === "queue") drawer.innerHTML = queueList(); });

  let floating = null;
  const size = () => {
    if (!floating) return;
    const strip = host.classList.contains("is-strip");
    try { floating.resizeTo(340 + floating.outerWidth - floating.innerWidth, (strip ? (panel ? 324 : 84) : panel ? 580 : 340) + floating.outerHeight - floating.innerHeight); } catch { /* the browser keeps its own size */ }
  };
  /** A real always-on-top window, where the browser has one. */
  async function float() {
    if (floating) return floating.close();
    const home = document.createComment("mini");
    try { floating = await documentPictureInPicture.requestWindow({ width: 340, height: 340 }); }
    catch { return; }
    for (const sheet of document.querySelectorAll('link[rel="stylesheet"]')) floating.document.head.append(sheet.cloneNode());
    floating.document.documentElement.style.cssText = document.documentElement.style.cssText;
    if (document.documentElement.dataset.theme) floating.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
    floating.document.body.className = "floating";
    host.replaceWith(home);
    floating.document.body.append(host);
    host.parentNode.style.margin = 0;
    pinned(true);
    player.framesFrom(floating, host);
    size();
    floating.addEventListener("pagehide", () => {
      home.replaceWith(host);
      floating = null;
      pinned(false);
      player.framesFrom(window);
    });
  }
  const pinned = on => host.querySelectorAll('[data-do="mini-pin"]').forEach(node => node.setAttribute("aria-pressed", on));

  host.addEventListener("click", event => {
    const target = event.target.closest("[data-do]");
    if (!target || control(target.dataset.do) || queueAction(target)) return;
    ({
      "mini-lyrics": () => open("lyrics"),
      "mini-queue": () => open("queue"),
      "mini-strip": () => { host.classList.add("is-strip"); size(); },
      "mini-square": () => { host.classList.remove("is-strip"); size(); },
      "mini-pin": float,
      "mini-exit": () => { floating?.close(); restore(); },
    })[target.dataset.do]?.();
  });
}
