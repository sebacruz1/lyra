// What the demo's library holds: favourites, downloads, playlists and Smart Playlists.
import { CURRENTS, HERO_SONG, albums, emit, tracks } from "./player.js";

const all = [...tracks.keys()];
const from = (album, ...numbers) => numbers.map(n => albums.get(album).songs[n - 1]);

export const library = new Set(all.filter(id => ![6819802963, 1874125260].includes(tracks.get(id).album.id)));
export const favourites = new Set([HERO_SONG, ...from(1440838039, 1, 13), ...from(1497230760, 1, 3), ...from(617154241, 8), ...from(1109714933, 4, 10), ...from(663097964, 1), ...from(1836226516, 2, 6)]);
export const downloads = new Set();
export const playlists = [
  { id: "after-hours", name: "After Hours", tint: "#7c3aed", songs: [...from(1440838039, 7, 13), ...from(617154241, 5, 2), ...from(1109714933, 3, 10), ...from(663097964, 12, 11), ...from(1836226516, 6)] },
  { id: "zone", name: "Zone", tint: "#b4472f", songs: [...from(1724935208, 1, 2, 3, 6), ...from(697194953, 1, 3, 4, 9), ...from(850571319, 3, 6, 12)] },
  { id: "slow-sunday", name: "Slow Sunday", tint: "#2f7f8f", songs: [...from(268443092, 1, 3, 5), ...from(1065973975, 4, 5), ...from(1497230760, 1, 8), ...from(1440838039, 4)] },
];

export function toggle(set, id) {
  if (!set.delete(id)) set.add(id);
  emit("library");
}

// ── Smart Playlists: smart_playlist.rs ───────────────────────────────────────
const text = track => value => track.toLowerCase().includes(value);
const textOps = {
  contains: [(a, b) => text(a)(b), "contains"], "not-contains": [(a, b) => !text(a)(b), "does not contain"],
  equals: [(a, b) => a.toLowerCase() === b, "equals"], "not-equals": [(a, b) => a.toLowerCase() !== b, "does not equal"],
};
const greater = [(a, b) => a > b, "greater than"], less = [(a, b) => a < b, "less than"], same = [(a, b) => a === b, "equals"];
const numberOps = { "greater-than": greater, "less-than": less, equals: same };
const dayOps = {
  "within-days": [(a, b) => a <= b, "within days"], "older-than-days": [(a, b) => a > b, "older than days"],
  "less-than": less, "greater-than": greater, equals: same,
};
const flagOps = { "is-true": [a => a, "is true"], "is-false": [a => !a, "is false"] };
const seconds = value => {
  const match = value.match(/^(\d+)(?::([0-5]\d))?$/);
  return match ? (match[2] === undefined ? +match[1] : match[1] * 60 + +match[2]) : NaN;
};
const whole = value => /^\d+$/.test(value) ? +value : NaN;

export const fields = {
  title: { label: "Title", ops: textOps, get: t => t.title, hint: "e.g. Midnight" },
  artist: { label: "Artist", ops: textOps, get: t => t.artist, hint: "e.g. Daft Punk" },
  album: { label: "Album", ops: textOps, get: t => t.album.name, hint: "e.g. Currents" },
  genre: { label: "Genre", ops: textOps, get: t => t.album.genre, hint: "e.g. Electronic" },
  year: { label: "Release Year", ops: numberOps, get: t => t.album.year, hint: "e.g. 2024", read: value => /^[12]\d{3}$/.test(value) ? +value : NaN, error: "Release Year must be a 4-digit year (e.g. 2024)." },
  seconds: { label: "Duration (sec)", short: "Duration", ops: numberOps, get: t => t.seconds, hint: "e.g. 180", read: seconds, error: "Duration must be a number of seconds or M:SS (e.g. 180 or 3:00)." },
  added: { label: "Date Added (days)", short: "Date Added", ops: dayOps, get: t => Math.floor((Date.now() - t.added) / 86400000), hint: "e.g. 30", read: whole, error: "Date Added must be a whole number of days (e.g. 30)." },
  plays: { label: "Play Count", ops: numberOps, get: t => t.plays, hint: "e.g. 5", read: whole, error: "Play Count must be a whole number (e.g. 5)." },
  favourite: { label: "Favorite", ops: flagOps, get: t => favourites.has(t.id) },
  explicit: { label: "Explicit", ops: flagOps, get: t => Boolean(t.explicit) },
  lossless: { label: "Lossless", ops: flagOps, get: t => t.album.lossless },
  hires: { label: "Hi-Res Lossless", ops: flagOps, get: t => t.album.hires },
  atmos: { label: "Dolby Atmos", ops: flagOps, get: t => t.album.atmos },
};
export const sorts = {
  added: ["Date Added", t => t.added], title: ["Title", t => t.title.toLowerCase()], artist: ["Artist", t => t.artist.toLowerCase()],
  album: ["Album", t => t.album.name.toLowerCase()], year: ["Release Year", t => t.album.year], seconds: ["Duration", t => t.seconds], plays: ["Play Count", t => t.plays],
};
const isText = field => fields[field].ops === textOps;
export const isFlag = field => fields[field].ops === flagOps;

export function ruleError({ field, value }) {
  const spec = fields[field];
  if (isText(field)) return value.trim() ? null : `Enter a value for ${spec.label}.`;
  return spec.read && Number.isNaN(spec.read(value.trim())) ? spec.error : null;
}
function matches(track, { field, op, value }) {
  const spec = fields[field];
  const wanted = spec.read ? spec.read(value.trim()) : value.trim().toLowerCase();
  return !Number.isNaN(wanted) && spec.ops[op][0](spec.get(track), wanted);
}
export function evaluate({ any, rules, limit }) {
  const check = any ? "some" : "every";
  const found = all.filter(id => library.has(id) && (!rules.length || rules[check](rule => matches(tracks.get(id), rule))));
  const key = sorts[limit?.sort || "added"][1], down = limit ? limit.down : true;
  found.sort((a, b) => {
    const x = key(tracks.get(a)), y = key(tracks.get(b));
    return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1);
  });
  return limit ? found.slice(0, limit.max) : found;
}
export function summary({ any, rules, limit }) {
  const parts = rules.map(({ field, op, value }) => {
    const { label, short = label } = fields[field], v = value.trim();
    if (isFlag(field)) return op === "is-true" ? label : `Not ${label}`;
    if (op === "within-days") return `Added within ${v} days`;
    if (op === "older-than-days") return `Added over ${v} days ago`;
    if (isText(field)) return `${short} ${{ contains: "contains", "not-contains": "doesn't contain", equals: "is", "not-equals": "isn't" }[op]} “${v}”`;
    return `${short} ${{ "greater-than": ">", "less-than": "<", equals: "=" }[op]} ${v}${field === "seconds" && !v.includes(":") ? "s" : ""}`;
  });
  const text = !parts.length ? "All library songs" : parts.length === 1 ? parts[0] : `${any ? "Any of" : "All of"}: ${parts.join(" · ")}`;
  return limit ? `${text} · Limit ${limit.max} · ${sorts[limit.sort][0]} ${limit.down ? "↓" : "↑"}` : text;
}

const flag = field => ({ field, op: "is-true", value: "" });
export const smart = [
  { id: "recent", name: "Recently Added (30 Days)", about: "Songs added to your library within the past 30 days.", any: false, rules: [{ field: "added", op: "within-days", value: "30" }], limit: { max: 100, sort: "added", down: true }, icon: "clock" },
  { id: "hires", name: "Hi-Res & Lossless", about: "Library songs available in Lossless or Hi-Res Lossless ALAC.", any: true, rules: [flag("lossless"), flag("hires")], limit: null, icon: "wave" },
  { id: "atmos", name: "Dolby Atmos", about: "Spatial Audio songs mixed in Dolby Atmos.", any: false, rules: [flag("atmos")], limit: null, icon: "dolby" },
];
export function saveSmart(draft) {
  const at = smart.findIndex(({ id }) => id === draft.id);
  if (at >= 0) smart[at] = draft;
  else smart.push(draft);
  emit("library");
}

export function find(query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = value => words.every(word => value.toLowerCase().includes(word));
  return {
    songs: all.filter(id => { const t = tracks.get(id); return hit(`${t.title} ${t.artist} ${t.album.name}`); })
      .sort((a, b) => hit(tracks.get(b).title) - hit(tracks.get(a).title)),
    albums: [...albums.values()].filter(album => hit(`${album.name} ${album.artist}`)),
  };
}
export const artists = () => [...new Set([...albums.values()].map(({ artist }) => artist))].filter(name => !name.includes(",")).sort();
export const CURRENTS_ID = CURRENTS.id;
