// One song plays across the whole page. It runs silently until the visitor turns the sound on.
// Audio is Apple's 30-second preview, so each song has an excerpt: the part that can be heard.
import albumRows from "./albums.js";
import { excerpts } from "./excerpts.js";

const ART = "https://is1-ssl.mzstatic.com/image/thumb/";
const PREVIEW = "https://audio-ssl.itunes.apple.com/itunes-assets/";
const DAY = 86400000;

export const albums = new Map();
export const tracks = new Map();
albumRows.forEach(([id, name, artist, date, genre, art, tint, quality, explicit, songs], at) => {
  const album = { id, name, artist, date, genre, art, tint: "#" + tint, explicit, songs: [], year: +date.slice(0, 4),
    lossless: quality.includes("L"), hires: quality.includes("H"), atmos: quality.includes("A") };
  albums.set(id, album);
  songs.forEach(([songId, title, seconds, songExplicit, preview, songArtist], i) => {
    tracks.set(songId, { id: songId, title, seconds, explicit: songExplicit, preview, artist: songArtist || artist, album, number: i + 1,
      // The demo library needs dates and play counts to sort and filter by.
      added: Date.now() - ((at * 11) % 97 + 2) * DAY, plays: (songId * 7919) % 23 });
    album.songs.push(songId);
  });
});
export const cover = (album, size) => `${ART}${album.art}/${size}x${size}bb.webp`;
export const CURRENTS = albums.get(1440838039);
export const HERO_SONG = 1440838488;

export const bus = new EventTarget();
export const emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));
export const on = (type, run) => bus.addEventListener(type, event => run(event.detail));

export const state = {
  queue: [...CURRENTS.songs], index: CURRENTS.songs.indexOf(HERO_SONG),
  playing: false, muted: true, volume: 0.7, loading: false, shuffle: false, repeat: "one",
};
export const current = () => tracks.get(state.queue[state.index]);

/** The part of the song Apple's preview covers, in seconds. */
export function excerpt(track = current()) {
  const [, from = 0, cue = from] = excerpts[track.id] || [];
  return { from, cue, to: Math.min(track.seconds, from + 29.95) };
}

// ── Clock ────────────────────────────────────────────────────────────────────
// `source` is the sounding preview. Without one, the clock runs on its own.
// Seconds: too close to the end to start playing, and the fade-out.
const EDGE = 1.2, FADE = 0.6;
let ctx, input, output, source, fade, preamp, bands, analyser;
let base = 22, since = null, startedAt = 0, turn = 0;

export function position() {
  const track = current();
  let at = base;
  // What is coming out of the speakers now: the limiter looks 6 ms ahead and the device adds its own delay.
  if (source) at = excerpt().from + ctx.currentTime - (ctx.outputLatency || 0) - 0.006 - startedAt;
  else if (since !== null) at += (performance.now() - since) / 1000;
  return Math.min(track.seconds, Math.max(0, at));
}
export const audible = () => Boolean(source);

function hush() {
  turn++;
  if (!source) return;
  const old = source, gain = fade;
  source = null;
  old.onended = null;
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
  old.stop(ctx.currentTime + 0.05);
}

/** Restart the clock at `at` and bring the audio in line with it. */
function settle(at) {
  hush();
  base = at;
  since = state.playing ? performance.now() : null;
  if (state.playing && !state.muted) sound();
  else state.loading = false;
  emit("change");
}

const buffers = new Map();
function load(track) {
  if (!buffers.has(track.id)) {
    const job = fetch(`${PREVIEW}${track.preview}.plus.aac.p.m4a`, { referrerPolicy: "no-referrer" })
      .then(reply => reply.ok ? reply.arrayBuffer() : Promise.reject(new Error(reply.status)))
      .then(bytes => ctx.decodeAudioData(bytes));
    job.catch(() => buffers.delete(track.id));
    buffers.set(track.id, job);
    if (buffers.size > 3) buffers.delete(buffers.keys().next().value);
  }
  return buffers.get(track.id);
}

async function sound() {
  wake();
  const track = current(), mine = turn;
  const { from, to } = excerpt();
  const at = position();
  if (at < from || at > to - EDGE) return;
  // The lyrics wait for the sound.
  base = at;
  since = null;
  state.loading = true;
  let buffer;
  try {
    [buffer] = await Promise.all([load(track), ctx.resume()]);
  } catch {
    if (mine !== turn) return;
    state.loading = false;
    state.muted = true;
    since = performance.now();
    emit("change");
    return emit("notice", "Couldn't load the preview. Check your connection and try again.");
  }
  if (mine !== turn) return;
  state.loading = false;
  const offset = at - from;
  // Firefox keeps the 48 ms of silence that AAC encoders put first. Other browsers drop it.
  const lead = buffer.duration > 29.98 ? 2112 / 44100 : 0;
  const length = Math.min(buffer.duration - lead, to - from);
  fade = new GainNode(ctx, { gain: 0 });
  source = new AudioBufferSourceNode(ctx, { buffer });
  source.connect(fade).connect(input);
  source.start(0, lead + offset, Math.max(0.1, length - offset));
  startedAt = ctx.currentTime - offset;
  fade.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
  const out = startedAt + length - FADE;
  if (out > ctx.currentTime) {
    fade.gain.setValueAtTime(1, out);
    fade.gain.linearRampToValueAtTime(0, out + FADE);
  }
  // Let the last sound reach the speakers before moving on.
  source.onended = () => setTimeout(() => {
    if (mine !== turn) return;
    if (state.repeat === "one") settle(excerpt().from);
    else advance();
  }, (ctx.outputLatency || 0) * 1000);
  emit("change");
}

setInterval(() => {
  if (!state.playing || state.loading) return;
  if (!frameWindow.document.hidden) {
    for (const view of views.values()) if (view.seen && view.progress) view.draw();
  }
  if (source) return;
  const at = position(), { from, to } = excerpt();
  if (at >= current().seconds) state.repeat === "one" ? settle(from) : advance();
  else if (!state.muted && at >= from && at < to - EDGE) sound();
}, 250);

// The silent preview rests while nobody can see it. Music that can be heard keeps going.
document.addEventListener("visibilitychange", () => {
  if (!state.playing || source) return;
  if (document.hidden) { base = position(); since = null; }
  else since = performance.now();
});

// ── Sound: preamp, ten bands, limiter, volume ────────────────────────────────
export const HZ = [31.25, 62.5, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const eq = { enabled: true, preset: "Flat", preamp: 0, bands: Array(10).fill(0) };

// EqualizerPreset::bands in lyra-core, in dB.
export const presets = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  Acoustic: [5, 5, 4, 1, 2, 2, 3, 4, 3, 2],
  "Bass Booster": [5, 4, 3, 2, 1, 0, 0, 0, 0, 0],
  Classical: [5, 4, 3, 2.5, -1.5, -1.5, 0, 2, 3, 4],
  Dance: [4, 7, 5, 0, 2, 3.5, 5, 4.5, 3.5, 0],
  Electronic: [4.5, 4, 1.5, 0, -2, 2, 1, 1.5, 4, 5],
  "Hip-Hop": [5, 4.5, 1.5, 3, -1, -1, 1.5, -0.5, 2, 3],
  Jazz: [4, 3, 1.5, 2, -1.5, -1.5, 0, 1.5, 3, 4],
  Pop: [-1.5, -1, 0, 2, 4, 4, 2, 0, -1.5, -2],
  "R&B": [3, 7, 6, 1.5, -2, -1.5, 2, 3, 3.5, 4],
  Rock: [5, 4, 3, 1.5, -0.5, -1, 0.5, 2.5, 3.5, 4.5],
  "Spoken Word": [-3, -0.5, 0, 1, 3.5, 4.5, 5, 4.5, 2.5, 0],
  "Vocal Booster": [-1.5, -3, -3, 1.5, 3.5, 3.5, 3, 1.5, 0, -1.5],
};

// Browsers only start audio from a click, so nothing is created before the first one.
function wake() {
  if (ctx) return void ctx.resume();
  if (navigator.audioSession) navigator.audioSession.type = "playback";
  ctx = new AudioContext({ latencyHint: "playback" });
  input = preamp = new GainNode(ctx);
  // Same filters as eq.rs: peaking, one octave wide.
  bands = HZ.map(frequency => new BiquadFilterNode(ctx, { type: "peaking", frequency, Q: Math.SQRT2 }));
  const limiter = new DynamicsCompressorNode(ctx, { threshold: -1, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
  output = new GainNode(ctx);
  analyser = new AnalyserNode(ctx, { fftSize: 4096, smoothingTimeConstant: 0.82, minDecibels: -78, maxDecibels: -14 });
  [preamp, ...bands, limiter, output, ctx.destination].reduce((from, to) => from.connect(to));
  limiter.connect(analyser);
  tune(0);
}

function tune(glide = 0.02) {
  if (!ctx) return;
  const set = (param, value) => glide ? param.setTargetAtTime(value, ctx.currentTime, glide) : (param.value = value);
  set(preamp.gain, 10 ** ((eq.enabled ? eq.preamp : 0) / 20));
  bands.forEach((band, i) => set(band.gain, eq.enabled ? eq.bands[i] : 0));
  set(output.gain, state.muted ? 0 : state.volume ** 2);
}

export function setEq(change) {
  if (change.preset) change.bands = [...presets[change.preset]];
  Object.assign(eq, change);
  tune();
  emit("eq");
}

let bins, edges, levels;
/** Loudness from 0 to 1 in `count` equal steps of pitch, after the equalizer. */
export function spectrum(count) {
  if (!source) return null;
  bins ||= new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(bins);
  if (levels?.length !== count) {
    const hz = ctx.sampleRate / analyser.fftSize, low = Math.log(22), span = Math.log(22627) - low;
    edges = Uint32Array.from({ length: count + 1 }, (_, i) => Math.exp(low + span * i / count) / hz);
    levels = new Float32Array(count);
  }
  for (let i = 0; i < count; i++) {
    let peak = 0;
    const end = Math.min(bins.length - 1, edges[i + 1]);
    for (let k = edges[i]; k <= end; k++) peak = Math.max(peak, bins[k]);
    levels[i] = peak / 255;
  }
  return levels;
}

// ── Controls ─────────────────────────────────────────────────────────────────
let mutedByHand = false;

function unmute() {
  state.muted = false;
  mutedByHand = false;
  if (!state.volume) state.volume = 0.7;
  wake();
  tune();
}

export function toggleMute() {
  if (!state.muted) {
    state.muted = mutedByHand = true;
    tune();
    return emit("change");
  }
  unmute();
  if (source) return emit("change");
  state.playing = true;
  const { from, cue, to } = excerpt(), at = position();
  // Late in the excerpt there is little left to hear, so go back to the best part.
  settle(at >= from && at < to - 8 ? at : cue);
}

export function setVolume(value) {
  state.volume = value;
  if (!value) state.muted = mutedByHand = true;
  else if (state.muted) return toggleMute();
  tune();
  emit("change");
}

/** Play a list. Choosing a song turns the sound on, unless it was muted by hand. */
export function play(ids, index = 0) {
  if (!ids.length) return;
  if (state.muted && !mutedByHand) unmute();
  state.queue = [...ids];
  state.index = index;
  if (state.shuffle) mix();
  state.playing = true;
  settle(excerpt().from);
}

export function toggle() {
  const at = position();
  if (!state.playing && state.muted && !mutedByHand) return toggleMute();
  state.playing = !state.playing;
  settle(at);
}

/** Start the silent preview, unless the visitor already chose something. */
export function preview() {
  if (!state.playing && state.muted) { state.playing = true; settle(position()); }
}
export function pausePreview() {
  if (state.playing && state.muted) { state.playing = false; settle(position()); }
}

function advance() {
  if (state.index + 1 < state.queue.length) state.index++;
  else {
    state.index = 0;
    state.playing = state.repeat === "all";
  }
  settle(excerpt().from);
}
export function next() {
  state.index = (state.index + 1) % state.queue.length;
  settle(excerpt().from);
}
export function prev() {
  if (position() < excerpt().from + 3) state.index = (state.index - 1 + state.queue.length) % state.queue.length;
  settle(excerpt().from);
}
export function playAt(index) {
  state.index = index;
  state.playing = true;
  if (state.muted && !mutedByHand) unmute();
  settle(excerpt().from);
}

export function seek(at) {
  const { from, to } = excerpt();
  settle(Math.min(current().seconds, Math.max(0, at)));
  if (!state.muted && state.playing && (at < from || at > to - EDGE)) {
    emit("notice", `Apple's preview covers ${clock(from)} to ${clock(to)}. Lyra plays the whole song.`);
  }
}

function mix() {
  const [now] = state.queue.splice(state.index, 1);
  for (let i = state.queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [state.queue[i], state.queue[j]] = [state.queue[j], state.queue[i]];
  }
  state.queue.unshift(now);
  state.index = 0;
}
export function toggleShuffle() {
  state.shuffle = !state.shuffle;
  if (state.shuffle) mix();
  else {
    const { id, album } = current();
    if (state.queue.every(other => tracks.get(other).album === album)) {
      state.queue.sort((a, b) => tracks.get(a).number - tracks.get(b).number);
      state.index = state.queue.indexOf(id);
    }
  }
  emit("change");
}
export function cycleRepeat() {
  state.repeat = { off: "all", all: "one", one: "off" }[state.repeat];
  emit("change");
}

export function enqueue(ids, where) {
  state.queue.splice(where === "next" ? state.index + 1 : state.queue.length, 0, ...ids);
  emit("change");
}
export function move(from, to) {
  const now = state.index;
  state.queue.splice(to, 0, ...state.queue.splice(from, 1));
  if (from === now) state.index = to;
  else if (from < now && to >= now) state.index--;
  else if (from > now && to <= now) state.index++;
  emit("change");
}
export function remove(index) {
  if (index === state.index) return;
  state.queue.splice(index, 1);
  if (index < state.index) state.index--;
  emit("change");
}
export function clearQueue() {
  state.queue.length = state.index + 1;
  emit("change");
}

export const clock = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// ── Frames ───────────────────────────────────────────────────────────────────
// Views redraw every frame while the song runs and they are on screen, and once after a change.
export const calm = matchMedia("(prefers-reduced-motion: reduce)");
const views = new Map();
const sight = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) if (views.has(target)) {
    const view = views.get(target);
    view.seen = view.dirty = isIntersecting;
  }
  tick();
});
let queued = false, frameWindow = window, last = 0;

function frame(now) {
  queued = false;
  const step = Math.min(0.1, (now - last) / 1000);
  last = now;
  let busy = false;
  for (const view of views.values()) {
    if (!view.seen) continue;
    if (view.progress) {
      if (view.dirty || !state.playing) view.draw();
      view.dirty = false;
    } else if (view.draw(step)) busy = true;
  }
  if (busy) tick();
}
function tick() {
  if (queued) return;
  queued = true;
  frameWindow.requestAnimationFrame(frame);
}
/** Call `draw(secondsSinceLastFrame)` while `element` is visible. Returning true asks for another frame. */
export function watch(element, draw) {
  views.set(element, { draw, seen: false });
  sight.observe(element);
}
// Scrubbers and clocks share the existing quarter-second playback timer.
export function watchProgress(element, draw) {
  watch(element, draw);
  views.get(element).progress = true;
}
export function unwatch(element) {
  views.delete(element);
  sight.unobserve(element);
}
/** Frames follow the picture-in-picture window while one is open, because the page may be hidden. */
export function framesFrom(win, element) {
  frameWindow = win;
  queued = false;
  if (element && views.has(element)) { sight.unobserve(element); views.get(element).seen = true; }
  tick();
}
export const refresh = tick;
on("change", tick);
on("eq", tick);
