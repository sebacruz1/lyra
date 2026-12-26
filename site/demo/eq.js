// The 10-band equalizer sheet, working on whatever is playing.
import { HZ, audible, calm, eq, on, presets, refresh, setEq, spectrum, watch } from "./player.js";
import { icon } from "./icons.js";

const BARS = 60;
// ~30 fps on 60/90/120 Hz displays without phase-beat jitter or idle rAF ticks between draws.
const FRAME_MS = 27;
const FRAME_DELAY = 26;

const names = HZ.map(hz => hz >= 1000 ? `${hz / 1000}K` : String(Math.round(hz)));
const signed = db => (db > 0 ? "+" : "") + db;

// Shared cadence, spectrum cache and theme version across all mounted EQ sheets.
const root = document.documentElement;
let themeVersion = 0;
let cachedBars = null, cachedAt = -Infinity, timer = 0;

function clearSchedule() {
  if (!timer) return;
  clearTimeout(timer);
  timer = 0;
}
function schedule(delay = FRAME_DELAY) {
  if (timer) return;
  timer = setTimeout(() => {
    timer = 0;
    if (audible() && !calm.matches && !document.hidden) refresh();
  }, delay);
}
function bumpTheme() {
  themeVersion++;
  if (audible()) refresh();
}

if (typeof MutationObserver === "function" && root) {
  new MutationObserver(bumpTheme).observe(root, { attributes: true, attributeFilter: ["data-theme", "data-scheme", "class"] });
}
on("settings", bumpTheme);
on("change", () => {
  cachedBars = null;
  if (!audible()) clearSchedule();
});
const darkScheme = typeof matchMedia === "function" ? matchMedia("(prefers-color-scheme: dark)") : null;
darkScheme?.addEventListener?.("change", bumpTheme);
calm.addEventListener?.("change", () => {
  cachedBars = null;
  if (calm.matches) clearSchedule();
  refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) clearSchedule();
  else refresh();
});

export function mountEq(host, { close } = {}) {
  const fader = (label, text, id) => `<label class="fader"><input type="range" min="-12" max="12" step="0.5" data-band="${id}" aria-label="${label}"><span>${text}</span><b></b></label>`;
  host.innerHTML = `<header>${icon("sliders", 16)}<b>Equalizer</b><span class="grow"></span>
      <label class="switch"><span></span><input type="checkbox" role="switch" aria-label="Enable Equalizer"><i></i></label>
      ${close ? `<button type="button" class="ib" data-close aria-label="Close">${icon("close", 14)}</button>` : ""}</header>
    <div class="preset"><label>Preset <select>${[...Object.keys(presets), "Custom"].map(name => `<option${name === "Custom" ? " disabled" : ""}>${name}</option>`).join("")}</select></label><button type="button" class="act" data-reset>Reset</button></div>
    <div class="deck"><div class="scale" aria-hidden="true"><span>+12 dB</span><span>0 dB</span><span>-12 dB</span></div>
      ${fader("Preamp", "Pre", "pre")}<i class="sep"></i>
      <div class="bands"><canvas aria-hidden="true"></canvas><svg viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true"><path class="zero" d="M0 120H1000"/><path class="curve"/></svg>
      ${HZ.map((hz, i) => fader(`${Math.round(hz)} Hz`, names[i], i)).join("")}</div></div>`;
  const find = selector => host.querySelector(selector);
  const inputs = [...host.querySelectorAll("[data-band]")];
  const readouts = inputs.map(input => input.parentNode.lastElementChild);
  const select = find("select"), power = find("[role=switch]");
  const switchText = find(".switch span"), curve = find(".curve");

  host.addEventListener("input", ({ target }) => {
    const { band } = target.dataset;
    if (band === "pre") setEq({ preamp: target.valueAsNumber });
    else if (band) {
      eq.bands[band] = target.valueAsNumber;
      eq.preset = "Custom";
      setEq({ enabled: true });
    }
  });
  select.onchange = () => setEq({ preset: select.value, enabled: true });
  power.onchange = () => setEq({ enabled: power.checked });
  find("[data-reset]").onclick = () => setEq({ preset: "Flat", preamp: 0 });
  if (close) find("[data-close]").onclick = event => { event.stopPropagation(); close(); };

  const lastDb = new Float64Array(inputs.length).fill(NaN);
  let lastPath = "";
  function sync() {
    if (select.value !== eq.preset) select.value = eq.preset;
    if (power.checked !== eq.enabled) power.checked = eq.enabled;
    const label = eq.enabled ? "On" : "Off";
    if (switchText.textContent !== label) switchText.textContent = label;
    host.classList.toggle("off", !eq.enabled);
    let bandsChanged = !lastPath;
    for (let i = 0; i < inputs.length; i++) {
      const db = i ? eq.bands[i - 1] : eq.preamp;
      if (db !== lastDb[i]) {
        lastDb[i] = db;
        const text = signed(db);
        inputs[i].value = db;
        inputs[i].ariaValueText = `${text} dB`;
        readouts[i].textContent = text;
        if (i) bandsChanged = true;
      }
    }
    if (bandsChanged) {
      let path = "", last = 0;
      for (let i = 0; i < eq.bands.length; i++) {
        const y = 120 - eq.bands[i] * 10;
        path += i ? `c50 0 50 ${y - last} 100 ${y - last}` : `M50 ${y}`;
        last = y;
      }
      if (path !== lastPath) {
        lastPath = path;
        curve.setAttribute("d", path);
      }
    }
  }
  on("eq", sync);
  sync();

  // What comes out of the filters, so a change can be seen as well as heard.
  const canvas = find("canvas");
  let pen = null, blank = true;
  let cssWidth = 0, cssHeight = 0, width = 0, height = 0, barW = 0, maxTall = 0;
  let fill = "", appliedFill = "", drawnTheme = -1, drawnAccent = "", lastDrawnAt = -Infinity;
  const barX = new Float32Array(BARS);
  const prev = new Float32Array(BARS).fill(-1);

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(entries => {
      const { width: nextW, height: nextH } = entries[entries.length - 1].contentRect;
      if (nextW === cssWidth && nextH === cssHeight) return;
      const wasZero = !cssWidth || !cssHeight;
      cssWidth = nextW;
      cssHeight = nextH;
      if (wasZero) drawnTheme = -1;
      if (nextW > 0 && nextH > 0 && (!blank || audible())) refresh();
    }).observe(canvas);
  }

  watch(canvas, () => {
    if (canvas.ownerDocument.hidden) return false;
    if (calm.matches || !audible()) {
      cachedBars = null;
      clearSchedule();
      if (!blank && pen) {
        pen.clearRect(0, 0, width, height);
        prev.fill(-1);
        blank = true;
      }
      lastDrawnAt = -Infinity;
      return false;
    }

    if (!cssWidth || !cssHeight) {
      cssWidth = canvas.clientWidth;
      cssHeight = canvas.clientHeight;
    }
    if (!cssWidth || !cssHeight) return false;

    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const targetW = Math.max(1, Math.round(cssWidth * dpr));
    const targetH = Math.max(1, Math.round(cssHeight * dpr));
    const needsResize = targetW !== width || targetH !== height;
    const accent = root ? root.style.getPropertyValue("--lw-fill") : "";
    const needsColor = drawnTheme !== themeVersion || drawnAccent !== accent || !fill;

    const now = performance.now();
    const stale = !cachedBars || now - cachedAt >= FRAME_MS;
    if (!stale && lastDrawnAt === cachedAt && (blank || (!needsResize && !needsColor))) {
      schedule(Math.max(1, FRAME_DELAY - (now - cachedAt)));
      return false;
    }
    if (stale) {
      cachedBars = spectrum(BARS);
      cachedAt = now;
      if (!cachedBars) {
        clearSchedule();
        if (!blank && pen) {
          pen.clearRect(0, 0, width, height);
          prev.fill(-1);
          blank = true;
        }
        lastDrawnAt = -Infinity;
        return false;
      }
    }

    const bars = cachedBars;
    const count = Math.min(BARS, bars.length);
    let changed = false, active = false;
    for (let i = 0; i < count; i++) {
      const level = bars[i];
      if (level > 0) active = true;
      if (level !== prev[i]) {
        prev[i] = level;
        changed = true;
      }
    }
    lastDrawnAt = cachedAt;

    if (!active) {
      if (!blank && pen) {
        pen.clearRect(0, 0, width, height);
        blank = true;
      }
      schedule(Math.max(1, FRAME_DELAY - (now - cachedAt)));
      return false;
    }

    if (!changed && !needsResize && !needsColor && !blank) {
      schedule(Math.max(1, FRAME_DELAY - (now - cachedAt)));
      return false;
    }

    pen ||= canvas.getContext("2d");
    if (!pen) return false;

    let resized = false;
    if (needsResize) {
      width = canvas.width = targetW;
      height = canvas.height = targetH;
      maxTall = height * 0.92;
      const step = width / BARS;
      barW = step * 0.64;
      const offset = step * 0.18;
      for (let i = 0; i < BARS; i++) barX[i] = i * step + offset;
      resized = true;
    }

    let colorChanged = false;
    if (needsColor) {
      const nextFill = getComputedStyle(canvas).color;
      drawnTheme = themeVersion;
      drawnAccent = accent;
      if (nextFill !== fill) {
        fill = nextFill;
        colorChanged = true;
      }
    }
    if (resized || colorChanged || appliedFill !== fill) {
      pen.fillStyle = fill;
      appliedFill = fill;
    }

    if (changed || resized || colorChanged || blank) {
      if (!resized && !blank) pen.clearRect(0, 0, width, height);
      pen.beginPath();
      for (let i = 0; i < count; i++) {
        const tall = prev[i] * maxTall;
        if (tall > 0) pen.rect(barX[i], height - tall, barW, tall);
      }
      pen.fill();
      blank = false;
    }

    schedule(Math.max(1, FRAME_DELAY - (now - cachedAt)));
    return false;
  });
}
