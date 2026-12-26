// A working copy of Lyra's window. Sizes are the app's own points; the whole stage is scaled to fit.
import * as player from "./player.js";
import * as library from "./library.js";
import { LyricsView, fonts, setType, sizes, type, weights } from "./lyrics.js";
import { art, badge, bindPlayer, button, control, esc, queueAction, queueList, scrubber, sortQueue, transport, volume } from "./parts.js";
import { icon, wordmark } from "./icons.js";
import { mountEq } from "./eq.js";

const { albums, clock, cover, current, state, tracks } = player;
const { downloads, favourites, fields, isFlag, playlists, smart, sorts } = library;

const DATE = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const ARTIST_PHOTO = "https://is1-ssl.mzstatic.com/image/thumb/AMCArtistImages221/v4/e4/03/c3/e403c38b-184c-8366-0c31-654de82aa620/ami-identity-6fb2b215289b5ed092cabce39aada4e2-2025-07-22T16-12-31.093Z_cropped.png/1600x600cc.webp";
const accents = {
  // Accent::colors_on in theme.rs: fill, text on light, text on dark.
  Purple: ["#8451d4", "#6c35b9", "#be98ff"], Red: ["#e8243e", "#c91430", "#ff7183"], Orange: ["#c55305", "#a34200", "#ffa456"],
  Green: ["#148354", "#096943", "#53d99a"], Blue: ["#1470db", "#075bbf", "#69aeff"], Pink: ["#ce317f", "#ac1f68", "#ff83bc"],
};
let accent = "Purple";
const qualities = { aac: ["High Quality", "AAC 256 kbps"], lossless: ["Lossless", "ALAC up to 24-bit/48 kHz"], hires: ["Hi-Res Lossless", "ALAC up to 24-bit/192 kHz"] };
let quality = "hires";

const byArtist = name => [...albums.values()].filter(album => album.artist === name).sort((a, b) => b.year - a.year);
const pick = ids => [...ids].sort(() => Math.random() - 0.5);
const stations = [
  { id: "tame", name: "Tame Impala & Similar Artists", colors: "#ff8a3d,#e11d48", songs: () => pick(byArtist("Tame Impala").flatMap(({ songs }) => songs)) },
  { id: "discovery", name: "Discovery Station", colors: "#1e1b6e,#12a37f", songs: () => pick(tracks.keys()) },
  { id: "dance", name: "Dance Station", colors: "#ff5f9e,#7c3aed", songs: () => pick([...tracks.values()].filter(({ album }) => /Dance|Electronic|Pop/.test(album.genre)).map(({ id }) => id)) },
  { id: "rock", name: "Rock Station", colors: "#0f766e,#1e293b", songs: () => pick([...tracks.values()].filter(({ album }) => /Rock|Alternative/.test(album.genre)).map(({ id }) => id)) },
];

const total = ids => {
  const minutes = Math.round(ids.reduce((sum, id) => sum + tracks.get(id).seconds, 0) / 60);
  return `${ids.length} ${ids.length === 1 ? "song" : "songs"}, ${minutes >= 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes} min`}`;
};
const format = ({ album }) => quality === "aac" ? "AAC 256 kbps"
  : album === player.CURRENTS ? "ALAC 24-bit/44.1 kHz" : album.hires && quality === "hires" ? "ALAC Hi-Res" : "ALAC";

// ── Pieces of a page ─────────────────────────────────────────────────────────
const head = title => `<h1 tabindex="-1">${esc(title)}</h1>`;
const act = (name, glyph, text, extra = "", kind = "") => `<button type="button" class="act ${kind}" data-do="${name}" ${extra}>${glyph ? icon(glyph, 14) : ""}${text}</button>`;
const albumCard = album => `<div class="card">
  <button type="button" class="open" data-go="album/${album.id}">${art(album, 400)}<b>${esc(album.name)}</b><span>${esc(album.artist)}</span></button>
  <button type="button" class="play" data-do="play-album" data-album="${album.id}" aria-label="Play ${esc(album.name)}">${icon("play", 18)}</button></div>`;
const stationCard = ({ id, name, colors }) => `<div class="card">
  <button type="button" class="open" data-do="station" data-id="${id}" aria-label="Play ${esc(name)}"><span class="art grad" style="background:linear-gradient(145deg,${colors})">${icon("radio", 54)}</span><b>${esc(name)}</b><span>Station</span></button>
  <span class="play">${icon("play", 18)}</span></div>`;
const shelf = (title, cards, all) => `<section class="shelf"><header><h2>${title}</h2>${all ? `<button type="button" data-go="${all}">See All ${icon("chevron-right", 12)}</button>` : ""}</header><div class="cards">${cards.join("")}</div></section>`;
const grid = list => `<div class="grid">${list.map(albumCard).join("")}</div>`;
const lossless = album => album.lossless ? `<span class="tag">${icon("wave", 11)}Lossless</span>${album.atmos ? `<span class="tag">${icon("dolby", 11)}Dolby Atmos</span>` : ""}` : "";
const playlistArt = ({ name, tint }) => `<span class="art auto" style="--c:${tint}"><i>${esc(name)}</i></span>`;

function row(id, i, kind) {
  const track = tracks.get(id);
  return `<div class="row ${kind}" data-id="${id}">
    <button type="button" class="hit" data-do="row" data-i="${i}" aria-label="Play ${esc(track.title)}"></button>
    ${kind === "top" ? "" : `<span class="num"><em>${kind === "track" ? track.number : i + 1}</em>${icon("play", 13)}<span class="bars"><i></i><i></i><i></i></span></span>`}
    ${kind === "track" ? "" : `<span class="thumb">${art(track.album, 200)}<span class="bars"><i></i><i></i><i></i></span></span>`}
    <span class="names"><b>${esc(track.title)}${badge(track)}</b>${kind === "track" && track.artist === track.album.artist ? "" : `<span>${esc(track.artist)}</span>`}</span>
    ${kind === "list" ? `<button type="button" class="where" data-go="album/${track.album.id}">${esc(track.album.name)}</button>` : ""}
    <button type="button" class="ib lib" data-do="library" aria-label="Add to Library">${icon("plus", 14)}${icon("check", 14)}</button>
    ${button("menu", "more", 16, "Track options")}
    <time>${clock(track.seconds)}</time></div>`;
}
const list = (ids, kind) => `<div class="rows" data-list="${ids.join()}">${ids.map((id, i) => row(id, i, kind)).join("")}</div>`;
const table = (ids, sort) => {
  const cell = (key, text) => sort ? `<button type="button" data-do="sort" data-key="${key}">${text}${sort.key === key ? (sort.down ? " ↓" : " ↑") : ""}</button>` : `<span>${text}</span>`;
  return `<div class="thead"><span class="num">#</span><span class="names">${cell("title", "Song")}</span><span class="where">${cell("album", "Album")}</span><span class="t">${cell("seconds", "Time")}</span></div>${list(ids, "list")}`;
};
const hero = (picture, body) => `<div class="hero-head">${picture}<div>${body}</div></div>`;
const blank = (glyph, title, text, extra = "") => `<div class="empty">${icon(glyph, 30)}<b>${title}</b><span>${text}</span>${extra}</div>`;

const pages = {
  home: () => head("Home")
    + shelf("Top Picks for You", [stationCard(stations[0]), ...[1836226516, 1724935208].map(id => albumCard(albums.get(id))), stationCard(stations[1]), albumCard(albums.get(1109714933))], "radio")
    + shelf("Recently Played", [player.CURRENTS.id, 617154241, 1065973975, 850571319, 1497230760, 268443092].map(id => albumCard(albums.get(id))), "recent")
    + shelf("2010s", [player.CURRENTS.id, 1440825369, 663097964, 1439752048, 617154241].map(id => albumCard(albums.get(id))), "albums"),
  new: () => {
    const fresh = [...albums.values()].sort((a, b) => b.date.localeCompare(a.date));
    return head("New") + shelf("New Releases", fresh.slice(0, 5).map(albumCard), "albums") + `<h2 class="gap">Songs</h2>` + list([...fresh[0].songs, ...fresh[1].songs, ...fresh[2].songs.slice(0, 6)], "top");
  },
  radio: () => head("Radio") + `<div class="grid">${stations.map(stationCard).join("")}</div>`,
  made: () => head("Made for You") + `<div class="grid">${stations.slice(0, 2).map(stationCard).join("")}</div>`,
  recent: () => head("Recently added") + grid([...albums.values()].sort((a, b) => tracks.get(b.songs[0]).added - tracks.get(a.songs[0]).added)),
  artists: () => head("Artists") + `<div class="people">${library.artists().map(name => `<button type="button" data-go="artist/${esc(name)}">${art(byArtist(name)[0], 200)}<b>${esc(name)}</b>${icon("chevron-right", 13)}</button>`).join("")}</div>`,
  albums: () => head("Albums") + grid([...albums.values()]),
  songs: (_, win) => {
    const sort = win.sort ||= { key: "title", down: false };
    const ids = library.evaluate({ rules: [], limit: { max: 999, sort: sort.key, down: sort.down } });
    return head("Songs") + `<p class="count">${total(ids)}</p>` + table(ids, sort);
  },
  downloaded: () => {
    const ids = [...downloads];
    return head("Downloaded") + (ids.length ? `<p class="count">${total(ids)}</p>` + table(ids) : blank("download", "No downloads yet", "Open the ••• menu next to a song and choose Download."));
  },
  favourites: () => {
    const ids = [...favourites];
    return hero(`<span class="art grad" style="background:linear-gradient(#fb3b53,#e0162f)">${icon("star", 90)}</span>`,
      `${head("Favourite Songs")}<p class="meta">${total(ids)}</p><div class="acts">${act("play-list", "play", "Play", "", "primary")}${act("shuffle-list", "shuffle", "Shuffle", "", "primary")}</div>`) + table(ids);
  },
  album: id => {
    const album = albums.get(+id);
    return { tint: album.tint, html: hero(art(album, 600), `${`<h1 tabindex="-1">${esc(album.name)}${badge(album)}</h1>`}
      <button type="button" class="by" ${byArtist(album.artist).length && !album.artist.includes(",") ? `data-go="artist/${esc(album.artist)}"` : "disabled"}>${esc(album.artist)}</button>
      <p class="meta">${album.genre} · ${DATE.format(new Date(album.date))} ${lossless(album)}</p>
      <div class="acts">${act("play-list", "play", "Play", "", "primary")}${act("shuffle-list", "shuffle", "Shuffle", "", "primary")}${act("album-library", library.library.has(album.songs[0]) ? "check" : "plus", library.library.has(album.songs[0]) ? "In Library" : "Add to Library", `data-album="${album.id}"`)}</div>`)
      + list(album.songs, "track") + `<p class="count">${total(album.songs)}</p>` };
  },
  artist: name => {
    const theirs = byArtist(name), latest = theirs[0], tame = name === "Tame Impala";
    const top = tame ? [1836226731, 1836226730, 1874125269, player.HERO_SONG, 1440838060, 1497231164].filter(id => tracks.has(id)) : theirs.flatMap(({ songs }) => songs).sort((a, b) => tracks.get(b).plays - tracks.get(a).plays).slice(0, 6);
    return { bleed: true, html: `<div class="cover" style="--tint:${latest.tint}"><img src="${tame ? ARTIST_PHOTO : cover(latest, 1000)}" class="${tame ? "" : "soft"}" alt="" referrerpolicy="no-referrer">
      <h1 tabindex="-1">${esc(name)}</h1><p>${latest.genre}</p><div class="acts">${act("play-list", "play", "Play", "", "primary")}${act("shuffle-list", "shuffle", "Shuffle")}</div></div>
      <div class="split"><section><h2>Top Songs</h2>${list(top, "top")}</section><section class="latest"><h2>Latest Release</h2>${albumCard(latest)}</section></div>`
      + shelf("Albums", theirs.map(albumCard), "albums") };
  },
  playlist: id => {
    const playlist = playlists.find(item => item.id === id);
    return hero(playlistArt(playlist), `${head(playlist.name)}<p class="meta">${total(playlist.songs)}</p>
      <div class="acts">${act("play-list", "play", "Play", "", "primary")}${act("shuffle-list", "shuffle", "Shuffle", "", "primary")}</div>`) + table(playlist.songs);
  },
  smart: id => {
    const playlist = smart.find(item => item.id === id), ids = library.evaluate(playlist);
    return hero(`<span class="art grad" style="background:linear-gradient(140deg,var(--accent),color-mix(in srgb,var(--accent) 45%,#222))">${icon("sliders", 86)}</span>`,
      `<p class="kind">SMART PLAYLIST <span class="beta">BETA</span></p>${head(playlist.name)}<p>${esc(playlist.about)}</p>
      <button type="button" class="rules" data-do="edit-rules">${icon("sliders", 12)}${esc(library.summary(playlist))}</button>
      <p class="meta">${total(ids)}</p>
      <div class="acts">${act("play-list", "play", "Play", ids.length ? "" : "disabled", "primary")}${act("shuffle-list", "shuffle", "Shuffle", ids.length ? "" : "disabled", "primary")}${act("edit-rules", "sliders", "Edit Rules")}${act("save-playlist", "playlist", "Save as Playlist", ids.length ? "" : "disabled")}</div>`)
      + (ids.length ? table(ids) : blank("sliders", "No library songs match these rules", "Try loosening your rules or switching from All rules to Any rule."));
  },
  search: (query, win) => {
    if (!query) return head("Search") + `<div class="grid">${library.artists().map(name => albumCard(byArtist(name)[0])).join("")}</div>`;
    const { songs, albums: found } = library.find(query);
    if (!songs.length && !found.length) return head("Search") + blank("search", `No results for “${esc(query)}”`, "This demo library has 15 albums. Try “currents” or “daft punk”.");
    return head("Search") + (found.length ? shelf("Albums", found.slice(0, 6).map(albumCard)) : "") + (songs.length ? `<h2 class="gap">Songs</h2>${list(songs.slice(0, 40), "top")}` : "");
  },
  settings: () => {
    const theme = document.documentElement.dataset.theme || "";
    const choice = (group, value, text, on, extra = "") => `<button type="button" class="chip${on ? " on" : ""}" data-do="${group}" data-value="${value}" aria-pressed="${on}" ${extra}>${text}</button>`;
    return head("Settings") + `<h2 class="gap">Appearance</h2><div class="sheetlike">
      <div><b>Theme</b><p>${[...document.querySelectorAll(".theme")].map(({ dataset, textContent }) => choice("theme", dataset.themeName, textContent, dataset.themeName === theme)).join("")}</p></div>
      <div><b>Accent color</b><p>${Object.entries(accents).map(([name, [color]]) => choice("accent", name, "", name === accent, `aria-label="${name}" title="${name}" style="--dot:${color}"`)).join("")}</p></div>
      <div><b>Lyrics font</b><p>${Object.keys(fonts).map(name => choice("font", name, name, name === type.font)).join("")}</p></div></div>
      <h2 class="gap">Playback</h2><div class="sheetlike">
      <div><b>Audio quality</b><p>${Object.entries(qualities).map(([key, [name]]) => choice("quality", key, name, key === quality)).join("")}</p></div>
      <div><b>Equalizer</b><p>${act("equalizer", "sliders", "Equalizer…")}</p></div></div>`;
  },
};

const nav = [["home", "home", "Home"], ["new", "star", "New"], ["radio", "radio", "Radio"], "Library", ["recent", "clock", "Recently added"], ["artists", "artist", "Artists"], ["albums", "album", "Albums"], ["songs", "note", "Songs"], ["made", "made", "Made for You"], ["downloaded", "download", "Downloaded"]];

export class LyraWindow {
  constructor(host, { route = "home", panel = "", full = false, scheme = "page" } = {}) {
    this.host = host;
    this.history = [{ route, top: 0 }];
    this.at = 0;
    host.classList.add("lw");
    host.dataset.scheme = scheme;
    host.role = "group";
    host.ariaLabel = "Lyra, interactive demo";
    host.innerHTML = `<div class="stage">
      <div class="main scroll"><div class="page"></div></div>
      <div class="hist glass">${button("back", "back", 16, "Back")}<i></i>${button("forward", "forward", 16, "Forward")}</div>
      <aside class="side glass"><header>${wordmark}${button("sidebar", "sidebar", 17, "Hide sidebar")}</header>
        <label class="search">${icon("search", 14)}<input type="search" placeholder="Search" aria-label="Search the demo library" autocomplete="off" spellcheck="false"></label>
        <nav class="scroll" aria-label="Demo library"></nav>
        <button type="button" class="item settings" data-go="settings">${icon("settings", 16)}<span>Settings</span></button></aside>
      <button type="button" class="ib glass reveal" data-do="sidebar" aria-label="Show sidebar">${icon("sidebar", 17)}</button>
      <section class="panel glass" aria-label="Side panel" hidden><header><b></b>${button("lyrics-options", "sliders", 15, "Lyrics options")}${button("close-panel", "close", 14, "Close")}</header><div class="body"></div></section>
      <div class="bar glass"><button type="button" class="cover-button" data-do="full" aria-label="Open Now Playing" title="Open Now Playing"><img class="art" data-p="art" data-size="200" alt="" referrerpolicy="no-referrer"></button>
        <div class="names"><b><span data-p="title"></span><span class="e" data-p="explicit">E</span></b><span><button type="button" data-do="go-artist" data-p="artist"></button><i> · </i><button type="button" data-do="go-album" data-p="album"></button></span></div>
        <button type="button" class="ib heart" data-do="heart">${icon("heart-outline", 15)}${icon("heart", 15)}</button>
        <div class="mid">${transport(16, 22)}<div class="scrub"><time data-p="elapsed"></time>${scrubber}<time data-p="remaining"></time></div></div>
        <button type="button" class="tag format" data-do="format"></button>${volume}<i class="sep"></i>
        ${button("output", "airplay", 17, "Audio Output")}${button("lyrics", "lyrics", 16, "Lyrics", `data-panel="lyrics"`)}${button("queue", "queue", 16, "Playing next", `data-panel="queue"`)}${button("bar-menu", "more", 17, "Player options")}</div>
      <div class="now" hidden><div class="wash"><img data-p="art" data-size="200" alt="" referrerpolicy="no-referrer"></div>
        <header>${button("full", "chevron-down", 18, "Close Now Playing")}<span></span><div class="pill">${button("lyrics-options", "sliders", 15, "Lyrics options")}${button("bar-menu", "more", 16, "Player options")}</div>
          <div class="pill seg"><button type="button" data-do="full-tab" data-tab="lyrics">Lyrics</button><button type="button" data-do="full-tab" data-tab="queue">Playing next</button></div></header>
        <div class="record"><img class="art" loading="lazy" decoding="async" data-p="art" data-size="1000" alt="" referrerpolicy="no-referrer">
          <div class="names"><b><span data-p="title"></span><span class="e" data-p="explicit">E</span></b><span><button type="button" data-do="go-artist" data-p="artist"></button> · <button type="button" data-do="go-album" data-p="album"></button></span></div>
          ${scrubber}<div class="times"><time data-p="elapsed"></time><button type="button" class="format" data-do="format"></button><time data-p="remaining"></time></div>
          ${transport(18, 30)}${volume}</div>
        <div class="words"></div></div>
      <div class="layer"></div><div class="toast" role="status"></div></div>`;
    const find = selector => host.querySelector(selector);
    this.stage = find(".stage");
    this.main = find(".main");
    this.page = find(".page");
    this.side = find(".side nav");
    this.search = find(".search input");
    this.panelNode = find(".panel");
    this.now = find(".now");
    this.words = find(".words");
    this.layer = find(".layer");

    bindPlayer(host);
    sortQueue(host);
    host.addEventListener("click", event => this.click(event));
    host.addEventListener("contextmenu", event => {
      const target = event.target.closest("[data-id].row, [data-id].qrow");
      if (!target) return;
      event.preventDefault();
      this.trackMenu(+target.dataset.id, target, event);
    });
    host.addEventListener("keydown", event => this.key(event));
    this.search.addEventListener("input", () => this.go(`search/${this.search.value.trim()}`, { replace: this.route.startsWith("search") }));
    this.search.addEventListener("focus", () => { if (!this.route.startsWith("search")) this.go("search/"); });
    // The page scrolls past the window until the visitor uses it.
    host.addEventListener("pointerdown", () => host.classList.add("engaged"));
    host.addEventListener("focusin", event => { if (event.target.matches(":focus-visible")) host.classList.add("engaged"); });
    document.addEventListener("pointerdown", event => { if (!host.contains(event.target)) host.classList.remove("engaged"); });

    player.on("change", () => this.sync());
    player.on("library", () => {
      this.renderSide();
      if (/^(smart|playlist|favourites|downloaded|songs|album)/.test(this.route)) this.render(true);
      this.marks();
    });
    player.on("notice", text => { if (host.getBoundingClientRect().bottom > 0 && host.getBoundingClientRect().top < innerHeight) this.toast(text); });
    player.on("settings", () => { if (this.route === "settings") this.render(true); this.sync(); });

    new ResizeObserver(() => this.fit()).observe(host);
    this.fit();
    this.renderSide();
    this.render();
    // On a phone the panel would cover the page.
    this.setPanel(host.classList.contains("narrow") ? "" : panel);
    if (full) this.setFull(true);
  }

  get route() { return this.history[this.at].route; }

  fit() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w) return;
    const z = w < 560 ? 0.82 : w < 900 ? 0.66 : w < 1500 ? 0.8 : 1;
    const width = w / z;
    this.scale = z;
    Object.assign(this.stage.style, { width: `${width}px`, height: `${h / z}px`, transform: `scale(${z})` });
    this.stage.style.setProperty("--stage-h", h / z);
    this.host.classList.toggle("narrow", width < 740);
    this.host.classList.toggle("tight", width < 1240);
    if (width < 740 && !this.wasNarrow) this.host.classList.remove("side-open");
    this.wasNarrow = width < 740;
  }

  // ── Navigation ─────────────────────────────────────────────────────────────
  go(route, { replace = false } = {}) {
    this.closePop();
    this.setFull(false);
    this.host.classList.remove("side-open");
    if (route === this.route) return;
    this.history[this.at].top = this.main.scrollTop;
    if (replace) this.history[this.at] = { route, top: 0 };
    else {
      this.history.splice(this.at + 1, Infinity, { route, top: 0 });
      this.at++;
    }
    this.render();
  }
  step(by) {
    if (!this.history[this.at + by]) return;
    this.history[this.at].top = this.main.scrollTop;
    this.at += by;
    this.closePop();
    this.render();
  }

  render(same = false) {
    const [name, ...rest] = this.route.split("/");
    const made = pages[name](rest.join("/"), this);
    const { html, tint = "", bleed = false } = typeof made === "string" ? { html: made } : made;
    const top = same ? this.main.scrollTop : this.history[this.at].top;
    this.page.innerHTML = html;
    this.page.className = `page${bleed ? " bleed" : ""}${same ? "" : " enter"}`;
    this.main.style.setProperty("--tint", tint || "transparent");
    this.main.scrollTop = top;
    if (name !== "search") this.search.value = "";
    for (const item of this.host.querySelectorAll(".item")) {
      if (item.dataset.go === this.route) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    this.host.querySelector('[data-do="back"]').disabled = !this.at;
    this.host.querySelector('[data-do="forward"]').disabled = !this.history[this.at + 1];
    this.sync();
    this.marks();
    this.host.dispatchEvent(new CustomEvent("navigate"));
  }

  renderSide() {
    const item = (to, picture, text) => `<button type="button" class="item" data-go="${to}" ${to === this.route ? `aria-current="page"` : ""}>${picture}<span>${esc(text)}</span></button>`;
    const top = this.side.scrollTop;
    this.side.innerHTML = nav.map(entry => typeof entry === "string" ? `<h4>${entry}</h4>` : item(entry[0], icon(entry[1], 16), entry[2])).join("")
      + `<h4>Pins</h4>${item("favourites", `<span class="mini-art red">${icon("star", 13)}</span>`, "Favourite Songs")}
      <h4>Playlists${button("new-smart", "sliders", 13, "New Smart Playlist")}</h4>`
      + playlists.map(list => item(`playlist/${list.id}`, playlistArt(list), list.name)).join("")
      + smart.map(list => item(`smart/${list.id}`, `<span class="mini-art">${icon(list.icon || "sliders", 12)}</span>`, list.name)).join("");
    this.side.scrollTop = top;
  }

  // ── State from the player and the library ──────────────────────────────────
  sync() {
    const track = current();
    for (const node of this.host.querySelectorAll(".row")) node.classList.toggle("on", +node.dataset.id === track.id);
    for (const node of this.host.querySelectorAll(".format")) node.innerHTML = icon("wave", 11) + format(track);
    if (this.panel === "queue") this.panelNode.querySelector(".body").innerHTML = queueList();
    if (!this.now.hidden && this.tab === "queue") this.words.innerHTML = queueList();
    this.stage.style.setProperty("--song", track.album.tint);
  }
  marks() {
    for (const node of this.host.querySelectorAll(".row")) {
      const id = +node.dataset.id;
      node.classList.toggle("saved", library.library.has(id));
      node.querySelector(".lib").ariaLabel = library.library.has(id) ? "Remove from Library" : "Add to Library";
    }
  }

  setPanel(name) {
    this.lyrics?.destroy();
    this.lyrics = null;
    this.panel = name;
    this.panelNode.hidden = !name;
    this.host.classList.toggle("with-panel", Boolean(name));
    for (const node of this.host.querySelectorAll("[data-panel]")) node.setAttribute("aria-pressed", node.dataset.panel === name);
    if (!name) return;
    this.panelNode.querySelector("header b").textContent = name === "lyrics" ? "Lyrics" : "Playing next";
    this.panelNode.querySelector('[data-do="lyrics-options"]').hidden = name !== "lyrics";
    const old = this.panelNode.querySelector(".body"), body = document.createElement("div");
    body.className = "body scroll";
    old.replaceWith(body);
    if (name === "lyrics") this.lyrics = new LyricsView(body);
    else this.sync();
  }

  setFull(open, tab = this.tab || "lyrics") {
    this.big?.destroy();
    this.big = null;
    this.now.hidden = !open;
    for (const node of [this.main, this.panelNode, ...this.host.querySelectorAll(".side, .bar, .hist, .reveal")]) node.inert = open;
    this.host.classList.toggle("is-full", open);
    player.refresh();
    if (!open) return this.host.dispatchEvent(new CustomEvent("navigate"));
    this.tab = tab;
    for (const node of this.now.querySelectorAll("[data-tab]")) node.setAttribute("aria-pressed", node.dataset.tab === tab);
    const words = document.createElement("div");
    words.className = "words scroll";
    this.words.replaceWith(words);
    this.words = words;
    if (tab === "lyrics") this.big = new LyricsView(words, { big: true });
    this.sync();
    this.host.dispatchEvent(new CustomEvent("navigate"));
  }

  // ── Input ──────────────────────────────────────────────────────────────────
  key(event) {
    const typing = event.target.matches("input:not([type=range]), textarea, select");
    if (event.key === "Escape") {
      if (this.layer.firstChild) { event.preventDefault(); this.closePop(); }
      else if (!this.now.hidden && !this.host.closest(".keep-full")) this.setFull(false);
    } else if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
    else if (event.key === " " && !event.target.closest("button")) { event.preventDefault(); player.toggle(); }
    else if (event.key.toLowerCase() === "m") player.toggleMute();
  }

  click(event) {
    const target = event.target.closest("[data-do], [data-go]");
    const inside = event.target.closest(".pop, .sheet");
    if (this.layer.firstChild && !inside && !target?.closest(".layer")) {
      this.closePop();
      if (!target) return;
    }
    if (!target || target.disabled) return;
    const { go, do: name } = target.dataset;
    if (go !== undefined) return this.go(go);
    if (control(name) || queueAction(target)) return;
    const holder = target.closest("[data-id]"), id = +holder?.dataset.id;
    const shown = () => (this.page.querySelector("[data-list]")?.dataset.list || "").split(",").filter(Boolean).map(Number);
    const track = current();
    const run = {
      back: () => this.step(-1),
      forward: () => this.step(1),
      sidebar: () => this.host.classList.toggle(this.host.classList.contains("narrow") ? "side-open" : "side-shut"),
      row: () => {
        if (id === track.id) return player.toggle();
        player.play(target.closest("[data-list]").dataset.list.split(",").map(Number), +target.dataset.i);
      },
      "play-album": () => player.play(albums.get(+target.dataset.album).songs),
      "play-list": () => player.play(shown()),
      "shuffle-list": () => player.play(pick(shown())),
      station: () => { const station = stations.find(item => item.id === target.dataset.id); player.play(station.songs()); this.toast(`Playing ${station.name}`); },
      library: () => { library.toggle(library.library, id); this.toast(library.library.has(id) ? "Added to Library" : "Removed from Library"); },
      "album-library": () => {
        const { songs } = albums.get(+target.dataset.album), add = !library.library.has(songs[0]);
        songs.forEach(song => add ? library.library.add(song) : library.library.delete(song));
        player.emit("library");
      },
      menu: () => this.trackMenu(id, target),
      "bar-menu": () => this.trackMenu(track.id, target),
      full: () => this.setFull(this.now.hidden),
      "full-tab": () => this.setFull(true, target.dataset.tab),
      "go-artist": () => library.artists().includes(track.album.artist) ? this.go(`artist/${track.album.artist}`) : this.go(`album/${track.album.id}`),
      "go-album": () => this.go(`album/${track.album.id}`),
      lyrics: () => this.setPanel(this.panel === "lyrics" ? "" : "lyrics"),
      queue: () => this.setPanel(this.panel === "queue" ? "" : "queue"),
      "close-panel": () => this.setPanel(""),
      format: () => this.formatMenu(target),
      output: () => this.pop(target, `<h5>Audio Output</h5><button type="button" class="mi on" data-do="close">${icon("speaker", 15)}<span><b>This device</b><small>System default</small></span>${icon("check", 13)}</button>`),
      "lyrics-options": () => this.lyricsMenu(target),
      equalizer: () => this.equalizer(),
      sort: () => { const { key } = target.dataset; this.sort = { key, down: this.sort.key === key && !this.sort.down }; this.render(true); },
      theme: () => document.querySelector(`.theme[data-theme-name="${target.dataset.value}"]`).click(),
      accent: () => {
        accent = target.dataset.value;
        const [fill, light, dark] = accents[accent], { style } = document.documentElement;
        style.setProperty("--lw-fill", fill);
        style.setProperty("--lw-ink-light", light);
        style.setProperty("--lw-ink-dark", dark);
        player.emit("settings");
      },
      font: () => { setType({ font: target.dataset.value }); player.emit("settings"); },
      quality: () => { quality = target.dataset.value; player.emit("settings"); },
      "edit-rules": () => this.editRules(smart.find(item => `smart/${item.id}` === this.route)),
      "new-smart": () => this.editRules(null),
      "save-playlist": () => {
        const { name } = smart.find(item => `smart/${item.id}` === this.route), songs = shown();
        playlists.push({ id: `saved-${playlists.length}`, name, tint: albums.get(tracks.get(songs[0]).album.id).tint, songs });
        player.emit("library");
        this.toast(`Saved “${name}” to Playlists`);
      },
      close: () => this.closePop(),
    }[name];
    run?.();
  }

  // ── Popovers and sheets ────────────────────────────────────────────────────
  closePop() {
    if (!this.layer.firstChild) return;
    const held = this.layer.contains(document.activeElement);
    this.layer.className = "layer";
    this.layer.replaceChildren();
    if (held && this.opener?.isConnected) this.opener.focus?.({ preventScroll: true });
    this.opener = null;
  }

  pop(anchor, html, { point, className = "" } = {}) {
    if (this.opener === anchor && !point) return this.closePop();
    const node = document.createElement("div");
    node.className = `pop glass ${className}`;
    node.innerHTML = html;
    this.layer.replaceChildren(node);
    this.layer.className = "layer";
    this.opener = anchor;
    const stage = this.stage.getBoundingClientRect(), z = stage.width / this.stage.offsetWidth;
    const box = point ? { left: point.clientX, right: point.clientX, top: point.clientY, bottom: point.clientY } : anchor.getBoundingClientRect();
    const width = this.stage.offsetWidth, height = this.stage.offsetHeight;
    const x = (box.left + box.right) / 2 / z - stage.left / z - node.offsetWidth / 2;
    const above = (box.top - stage.top) / z - node.offsetHeight - 8, below = (box.bottom - stage.top) / z + 8;
    node.style.left = `${Math.max(10, Math.min(width - node.offsetWidth - 10, x))}px`;
    node.style.top = `${Math.max(10, below + node.offsetHeight < height - 10 ? below : above)}px`;
    return node;
  }

  trackMenu(id, anchor, point) {
    const track = tracks.get(id);
    const item = (key, glyph, text, on) => `<button type="button" class="mi${on ? " on" : ""}" data-m="${key}">${icon(glyph, 15)}<span>${text}</span></button>`;
    const node = this.pop(anchor, [
      item("play", "play", "Play"), item("next", "queue", "Play Next"), item("last", "playlist", "Play Last"), "<hr>",
      item("love", favourites.has(id) ? "heart" : "heart-outline", favourites.has(id) ? "Favourited" : "Favourite", favourites.has(id)),
      item("save", library.library.has(id) ? "check" : "plus", library.library.has(id) ? "Remove from Library" : "Add to Library"),
      item("download", "download", downloads.has(id) ? "Remove download" : "Download", downloads.has(id)), "<hr>",
      item("album", "album", "Go to Album"), item("artist", "artist", "Go to Artist"),
      `<a class="mi" href="https://music.apple.com/us/song/${id}" target="_blank" rel="noopener">${icon("note", 15)}<span>Open in Apple Music</span></a>`,
    ].join(""), { point, className: "menu" });
    if (!node) return;
    node.onclick = event => {
      const key = event.target.closest("[data-m]")?.dataset.m;
      if (!key) return;
      event.stopPropagation();
      this.closePop();
      ({
        play: () => id === current().id ? player.toggle() : player.play([id]),
        next: () => { player.enqueue([id], "next"); this.toast("Playing next"); },
        last: () => { player.enqueue([id], "last"); this.toast("Added to the end of the queue"); },
        love: () => library.toggle(favourites, id),
        save: () => library.toggle(library.library, id),
        download: () => { library.toggle(downloads, id); this.toast(downloads.has(id) ? "Added to Downloaded" : "Download removed"); },
        album: () => this.go(`album/${track.album.id}`),
        artist: () => this.go(library.artists().includes(track.album.artist) ? `artist/${track.album.artist}` : `album/${track.album.id}`),
      })[key]();
    };
  }

  formatMenu(anchor) {
    const track = current(), aac = quality === "aac", known = track.album === player.CURRENTS;
    const node = this.pop(anchor, `<header><span class="mini-art">${icon("wave", 15)}</span><span><b>${aac ? "High Quality" : format(track) === "ALAC Hi-Res" ? "Hi-Res Lossless" : "Lossless"}</b><small>${format(track)}</small></span></header>
      <dl><dt>Codec</dt><dd>${aac ? "AAC" : "ALAC (Apple Lossless)"}</dd>${known && !aac ? "<dt>Bit Depth</dt><dd>24-bit</dd><dt>Sample Rate</dt><dd>44.1 kHz</dd>" : ""}<dt>Channels</dt><dd>Stereo</dd><dt>Output</dt><dd>System default</dd></dl>
      <h5>Audio Quality</h5>${Object.entries(qualities).map(([key, [name, detail]]) => `<button type="button" class="mi${key === quality ? " on" : ""}" data-q="${key}"><span><b>${name}</b><small>${detail}</small></span>${key === quality ? icon("check", 13) : ""}</button>`).join("")}
      <p>This is what Lyra streams. This page plays Apple's AAC previews.</p>`, { className: "format-pop" });
    if (node) node.onclick = event => {
      const key = event.target.closest("[data-q]")?.dataset.q;
      if (!key) return;
      event.stopPropagation();
      quality = key;
      player.emit("settings");
      this.closePop();
    };
  }

  lyricsMenu(anchor) {
    const step = (name, set) => `<div class="stepper"><span>${name}</span><button type="button" data-t="${name}" data-by="-1" aria-label="Smaller ${name}">−</button><b>${type[name.toLowerCase()]}</b><button type="button" data-t="${name}" data-by="1" aria-label="Larger ${name}">+</button></div>`;
    const body = () => `<h5>Font</h5><div class="fontlist">${Object.entries(fonts).map(([name, [family]]) => `<button type="button" class="mi${name === type.font ? " on" : ""}" data-font="${name}" style="font-family:'${family}',Inter;${name === "Poetic" ? "font-style:italic" : ""}">${name}</button>`).join("")}</div>${step("Size")}${step("Weight")}`;
    const node = this.pop(anchor, body(), { className: "type-pop" });
    if (node) node.onclick = event => {
      const target = event.target.closest("[data-font], [data-t]");
      event.stopPropagation();
      if (!target) return;
      if (target.dataset.font) setType({ font: target.dataset.font });
      else {
        const key = target.dataset.t.toLowerCase(), steps = Object.keys(key === "size" ? sizes : weights);
        setType({ [key]: steps[Math.max(0, Math.min(steps.length - 1, steps.indexOf(type[key]) + +target.dataset.by))] });
      }
      node.innerHTML = body();
      player.emit("settings");
    };
  }

  sheet(label) {
    this.pop(this.host, "");
    const node = document.createElement("div");
    node.className = "sheet";
    node.role = "dialog";
    node.ariaLabel = label;
    this.layer.replaceChildren(node);
    this.layer.className = "layer modal";
    return node;
  }

  equalizer() {
    const node = this.sheet("Equalizer");
    this.eqNode ||= Object.assign(document.createElement("div"), { className: "eq" });
    if (!this.eqNode.firstChild) mountEq(this.eqNode, { close: () => this.closePop() });
    node.append(this.eqNode);
  }

  editRules(existing) {
    const draft = existing ? structuredClone(existing) : { id: `smart-${smart.length}`, name: "", about: "", any: false, rules: [{ field: "genre", op: "contains", value: "" }], limit: null };
    const node = this.sheet(existing ? "Edit Smart Playlist" : "New Smart Playlist");
    let open = "", error = "";
    const chips = (kind, options, on) => `<div class="tray">${options.map(([key, text]) => `<button type="button" class="chip${key === on ? " on" : ""}" data-e="set-${kind}" data-value="${key}">${text}</button>`).join("")}</div>`;
    const count = () => {
      const found = library.evaluate({ ...draft, rules: draft.rules.filter(rule => !library.ruleError(rule)) }).length;
      return `Matches ${found} ${found === 1 ? "song" : "songs"} in your library`;
    };
    const draw = () => {
      node.innerHTML = `<header><b>${existing ? "Edit Smart Playlist" : "New Smart Playlist"}</b><span class="beta">BETA</span><span class="grow"></span><button type="button" class="ib" data-e="cancel" aria-label="Close">${icon("close", 14)}</button></header>
        <div class="fields scroll"><input class="field" data-f="name" value="${esc(draft.name)}" placeholder="Smart Playlist Name" aria-label="Smart Playlist Name"><input class="field small" data-f="about" value="${esc(draft.about)}" placeholder="Description (optional)" aria-label="Description"><hr>
        <div class="fline"><small>Match</small><button type="button" class="chip${draft.any ? "" : " on"}" data-e="all">All rules</button><button type="button" class="chip${draft.any ? " on" : ""}" data-e="any">Any rule</button><span class="grow"></span><button type="button" class="chip add" data-e="add">${icon("plus", 12)}Add Rule</button></div>
        ${draft.rules.length ? "" : `<p class="note">No rules, so every song in your library matches.</p>`}
        ${draft.rules.map((rule, i) => `<div class="rule" data-i="${i}"><div class="fline"><button type="button" class="pick${open === `field-${i}` ? " open" : ""}" data-e="field">${fields[rule.field].label}${icon("chevron-down", 11)}</button><button type="button" class="pick${open === `op-${i}` ? " open" : ""}" data-e="op">${fields[rule.field].ops[rule.op][1]}${icon("chevron-down", 11)}</button>
          ${isFlag(rule.field) ? `<span class="grow"></span>` : `<input class="field small grow" data-f="value" value="${esc(rule.value)}" placeholder="${fields[rule.field].hint}" aria-label="Value for rule ${i + 1}">`}<button type="button" class="ib" data-e="remove" aria-label="Remove rule">${icon("close", 12)}</button></div>
          ${open === `field-${i}` ? chips("field", Object.entries(fields).map(([key, { label }]) => [key, label]), rule.field) : ""}${open === `op-${i}` ? chips("op", Object.entries(fields[rule.field].ops).map(([key, [, text]]) => [key, text]), rule.op) : ""}</div>`).join("")}<hr>
        <div class="fline"><button type="button" class="chip${draft.limit ? " on" : ""}" data-e="limit" aria-pressed="${Boolean(draft.limit)}">${draft.limit ? icon("check", 11) : ""}Limit to</button>
          ${draft.limit ? `<input class="field small max" data-f="max" inputmode="numeric" value="${draft.limit.max}" aria-label="Maximum songs"><small>songs sorted by</small><button type="button" class="pick${open === "sort" ? " open" : ""}" data-e="sort">${sorts[draft.limit.sort][0]}${icon("chevron-down", 11)}</button><button type="button" class="chip" data-e="down">${draft.limit.down ? "Desc ↓" : "Asc ↑"}</button>` : ""}</div>
        ${open === "sort" && draft.limit ? chips("sort", Object.entries(sorts).map(([key, [text]]) => [key, text]), draft.limit.sort) : ""}
        <p class="note count" role="status">${icon("note", 13)}<span>${count()}</span></p></div>
        ${error ? `<p class="error" role="alert">${error}</p>` : ""}
        <footer><button type="button" class="act" data-e="cancel">Cancel</button><button type="button" class="act primary" data-e="save">Save Smart Playlist</button></footer>`;
    };
    draw();
    node.oninput = event => {
      const { f } = event.target.dataset, { value } = event.target;
      if (f === "value") draft.rules[event.target.closest(".rule").dataset.i].value = value;
      else if (f === "max") draft.limit.max = Math.max(1, parseInt(value, 10) || 1);
      else draft[f] = value;
      node.querySelector(".count span").textContent = count();
    };
    node.onclick = event => {
      const target = event.target.closest("[data-e]");
      event.stopPropagation();
      if (!target) return;
      const { e, value } = target.dataset, i = +(target.closest(".rule")?.dataset.i ?? -1), rule = draft.rules[i];
      const flip = key => { open = open === key ? "" : key; };
      error = "";
      ({
        cancel: () => this.closePop(),
        all: () => { draft.any = false; },
        any: () => { draft.any = true; },
        add: () => draft.rules.push({ field: "genre", op: "contains", value: "" }),
        remove: () => { draft.rules.splice(i, 1); open = ""; },
        field: () => flip(`field-${i}`),
        op: () => flip(`op-${i}`),
        sort: () => flip("sort"),
        "set-field": () => { Object.assign(rule, { field: value, op: Object.keys(fields[value].ops)[0], value: "" }); open = ""; },
        "set-op": () => { rule.op = value; open = ""; },
        "set-sort": () => { draft.limit.sort = value; open = ""; },
        limit: () => { draft.limit = draft.limit ? null : { max: 25, sort: "added", down: true }; },
        down: () => { draft.limit.down = !draft.limit.down; },
        save: () => {
          error = draft.name.trim() ? draft.rules.map(library.ruleError).find(Boolean) || "" : "Enter a name for this Smart Playlist.";
          if (error) return;
          library.saveSmart(draft);
          this.closePop();
          if (existing) this.render(true);
          else this.go(`smart/${draft.id}`);
        },
      })[e]();
      if (!this.layer.contains(node)) return;
      const [scroll, key] = [node.querySelector(".fields").scrollTop, `[data-e="${e}"]`];
      draw();
      node.querySelector(".fields").scrollTop = scroll;
      ((i >= 0 && node.querySelector(`.rule[data-i="${i}"] ${key}`)) || node.querySelector(key))?.focus({ preventScroll: true });
    };
  }

  toast(text) {
    const node = this.host.querySelector(".toast");
    node.textContent = text;
    node.classList.add("on");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => node.classList.remove("on"), 3200);
  }
}
