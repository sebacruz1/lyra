// The terminal player, following crates/lyra-cli/src/tui.rs: same rows, keys and colours.
import * as player from "./player.js";
import { esc } from "./parts.js";
import { favourites, find, library, playlists } from "./library.js";

const { albums, clock, state, tracks } = player;
const TABS = [["songs", "[1] Songs"], ["albums", "[2] Albums"], ["playlists", "[3] Playlists"], ["favorites", "[4] Favorites"], ["queue", "[5] Queue"], ["search", "[/] Search"]];
const TITLES = { songs: "Library Songs", albums: "Library Albums", playlists: "Library Playlists", favorites: "Favorite Songs", queue: "Up Next Queue" };
const HELP = [["j", "[j/k]", "Move"], ["Enter", "[Enter]", "Open"], [" ", "[Space]", "Pause"], ["n", "[n/p]", "Skip"], ["ArrowRight", "[←/→]", "Seek"], ["+", "[+/-]", "Vol"], ["/", "[/]", "Search"], ["q", "[q]", "Quit"]];
const ROWS = 15;

const pad = (text, width) => {
  const chars = [...text];
  return chars.length > width ? chars.slice(0, width - 1).join("") + "…" : text + " ".repeat(width - chars.length);
};

export function mountTerminal(host) {
  host.className = "term";
  host.tabIndex = 0;
  host.role = "application";
  host.ariaLabel = "Lyra in the terminal, interactive demo. Use J and K to move, Enter to open or play, Space to pause and Q to quit.";
  const songs = [...library].sort((a, b) => tracks.get(a).title.localeCompare(tracks.get(b).title));
  let tab = "queue", detail = null, selected = state.index, scroll = 0, query = "", editing = false, results = [], running = true, cols = 100;

  const list = () => {
    if (detail) return detail.songs;
    return { songs, albums: [...albums.values()], playlists, favorites: [...favourites], queue: state.queue, search: results }[tab];
  };
  const song = (id, i, wide) => {
    const track = tracks.get(id), on = id === player.current().id ? "▶" : " ";
    return ` ${on}${String(i + 1).padStart(3)}. ${pad(track.title, Math.max(12, cols - (wide ? 52 : 34)))}  ${pad(track.artist, 18)}${wide ? `  ${pad(track.album.name, 16)}` : ""}  ${clock(track.seconds).padStart(5)}`;
  };
  function line(item, i) {
    const wide = cols >= 80;
    if (detail || tab === "songs" || tab === "favorites") return song(item, i, wide);
    if (tab === "queue") {
      const track = tracks.get(item);
      return ` ${i === state.index ? "▶" : " "} ${String(i + 1).padStart(2)}. ${pad(track.title, Math.max(12, cols - 34))}  ${pad(track.artist, 18)}  ${clock(track.seconds).padStart(5)}`;
    }
    if (tab === "albums") return ` ${String(i + 1).padStart(3)}. ${pad(item.name, Math.max(12, cols - 34))}  ${pad(item.artist, 20)}  ${item.year}`;
    if (tab === "playlists") return ` ${String(i + 1).padStart(3)}. ${pad(item.name, cols - 8)}`;
    const track = tracks.get(item);
    return track ? ` [Song]     ${pad(track.title, Math.max(8, cols - 40))}  ${pad(track.artist, 18)}  ${clock(track.seconds).padStart(5)}`
      : ` [Album]    ${pad(item.name, Math.max(8, cols - 40))}  ${pad(item.artist, 18)}  ${String(item.year).padStart(5)}`;
  }

  function render() {
    if (!running) {
      host.innerHTML = `<div><u>$</u> lyra<s></s></div><div class="dim">Press Enter to open Lyra again.</div>`;
      return;
    }
    const items = list();
    selected = Math.max(0, Math.min(items.length - 1, selected));
    scroll = Math.min(selected, Math.max(scroll, selected - ROWS + 1));
    const tabs = TABS.map(([key, label]) =>
      `<span data-tab="${key}" class="${!detail && key === tab ? "inv" : ""}">${!detail && key === tab ? ` ${label} ` : label}</span>`).join("  ");
    const title = detail ? `<b>${esc(detail.title)}</b>  <span data-key="Escape">(Esc to go back)</span>`
      : tab !== "search" ? `<b>${TITLES[tab]} (${items.length})</b>`
        : editing ? `<b class="green">Search: ${esc(query)}_  [Enter] Search  [Esc] Done</b>` : `<b>Search: ${esc(query)}</b>  <span data-key="/">[/] Edit query</span>`;
    const empty = tab === "search" && !query ? "Press '/' to search the demo library." : tab === "search" ? "No matching results." : "No items to display.";
    const body = items.slice(scroll, scroll + ROWS).map((item, k) => `<div data-row="${scroll + k}" class="${scroll + k === selected ? "inv" : ""}">${esc(line(item, scroll + k))}</div>`);
    if (!items.length) body.push(`<div class="dim">  ${empty}</div>`);
    while (body.length < ROWS) body.push("<div> </div>");
    host.innerHTML = [`<div class="tabs"> <b class="cyan">LYRA</b>  ${tabs}</div><div> ${title}</div><hr>`, ...body,
      `<hr><div class="split"><b class="np"></b><span class="green vol"></span></div><div class="progress"></div>`,
      `<div class="help"> ${HELP.map(([key, label, text]) => `<span data-key="${key}">${label} ${text}</span>`).join(" ")}</div>`].join("");
    drawn = "";
    status();
  }

  let drawn = "";
  function status() {
    if (!running) return;
    const track = player.current(), at = Math.floor(player.position());
    const time = ` ${clock(at)} / ${clock(track.seconds)} `, width = Math.max(8, cols - time.length - 5);
    const done = Math.floor(at / track.seconds * width);
    const now = `${track.id} ${at} ${state.playing} ${state.muted} ${state.volume} ${cols}`;
    if (now === drawn || !host.querySelector(".np")) return;
    drawn = now;
    host.querySelector(".np").textContent = ` ${state.playing ? "▶" : "⏸"} ${track.title} — ${track.artist} · ${track.album.name}`;
    host.querySelector(".vol").textContent = `${cols >= 80 && track.album === player.CURRENTS ? "[24-bit/44.1 kHz ALAC]  " : ""}Vol ${state.muted ? 0 : Math.round(state.volume * 100)}% `;
    host.querySelector(".progress").textContent = `  [${"█".repeat(done)}${"░".repeat(width - done)}]${time}`;
  }

  const open = (title, ids) => { detail = { title, songs: ids, back: selected }; selected = scroll = 0; };
  function enter() {
    const items = list(), item = items[selected];
    if (item === undefined) return;
    if (!detail && tab === "queue") return selected === state.index ? player.toggle() : player.playAt(selected);
    if (!detail && tab === "albums" || item.artist && item.songs) return open(`Album: ${item.name} — ${item.artist}`, item.songs);
    if (!detail && tab === "playlists") return open(`Playlist: ${item.name}`, item.songs);
    const ids = items.filter(entry => typeof entry === "number");
    player.play(ids, ids.indexOf(item));
  }
  const show = name => { tab = name; detail = null; selected = name === "queue" ? state.index : 0; scroll = 0; editing = false; };
  const loud = by => player.setVolume(Math.max(0, Math.min(1, Math.round(((state.muted ? 0 : state.volume) + by) * 20) / 20)));

  function press(key) {
    if (!running) {
      if (key !== "Enter") return false;
      running = true;
      show("queue");
      render();
      return true;
    }
    if (editing) {
      if (key === "Escape") editing = false;
      else if (key === "Enter") { editing = false; selected = 0; const found = find(query); results = query.trim() ? [...found.songs.slice(0, 40), ...found.albums] : []; }
      else if (key === "Backspace") query = query.slice(0, -1);
      else if (key.length === 1) query += key;
      else return false;
      render();
      return true;
    }
    const run = {
      q: () => { running = false; }, "/": () => { show("search"); editing = true; },
      1: () => show("songs"), 2: () => show("albums"), 3: () => show("playlists"), 4: () => show("favorites"), 5: () => show("queue"),
      j: () => selected++, ArrowDown: () => selected++, k: () => selected--, ArrowUp: () => selected--,
      PageDown: () => { selected += 10; }, PageUp: () => { selected -= 10; },
      g: () => { selected = 0; }, Home: () => { selected = 0; }, G: () => { selected = Infinity; }, End: () => { selected = Infinity; },
      Enter: enter, " ": player.toggle, n: player.next, p: player.prev,
      ArrowLeft: () => player.seek(player.position() - 10), ArrowRight: () => player.seek(player.position() + 10),
      "+": () => loud(0.05), "=": () => loud(0.05), "-": () => loud(-0.05),
      Escape: back, Backspace: back, h: back,
    }[key];
    if (!run) return false;
    run();
    render();
    return true;
  }
  function back() {
    if (detail) { selected = detail.back; detail = null; }
    else host.blur();
  }

  host.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (press(event.key)) event.preventDefault();
  });
  host.addEventListener("click", event => {
    const node = event.target.closest("[data-row], [data-tab], [data-key]");
    if (!node) return running || press("Enter");
    const { row, tab: name, key } = node.dataset;
    if (key) return press(key);
    if (name) { name === "search" ? press("/") : show(name); return render(); }
    if (+row === selected) enter();
    selected = +row;
    render();
  });

  // 93 columns fit every tab. Narrow screens keep a readable size and fewer columns.
  const probe = document.createElement("canvas").getContext("2d");
  const measure = () => {
    const { fontFamily, paddingLeft } = getComputedStyle(host);
    const width = host.clientWidth - parseFloat(paddingLeft) * 2;
    probe.font = `100px ${fontFamily}`;
    const letter = probe.measureText("0").width / 100, size = Math.min(12, Math.max(width > 440 ? 8.8 : 9.5, width / letter / 93));
    host.style.fontSize = `${size}px`;
    cols = Math.max(40, Math.floor(width / letter / size));
    render();
  };
  new ResizeObserver(measure).observe(host);
  document.fonts.load("12px 'Lyra Mono'").then(measure);
  player.on("change", () => { if (tab === "queue" && !detail && document.activeElement !== host) selected = state.index; render(); });
  player.watch(host, () => { status(); return false; });
  measure();
}
