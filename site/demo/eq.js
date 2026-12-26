// The 10-band equalizer sheet, working on whatever is playing.
import { HZ, calm, eq, on, presets, setEq, spectrum, watch } from "./player.js";
import { icon } from "./icons.js";

const names = HZ.map(hz => hz >= 1000 ? `${hz / 1000}K` : String(Math.round(hz)));
const signed = db => (db > 0 ? "+" : "") + db;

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
  const inputs = [...host.querySelectorAll("[data-band]")], select = find("select"), power = find("[role=switch]");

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

  function sync() {
    select.value = eq.preset;
    power.checked = eq.enabled;
    find(".switch span").textContent = eq.enabled ? "On" : "Off";
    host.classList.toggle("off", !eq.enabled);
    let path = "", last = 0;
    inputs.forEach((input, i) => {
      const db = i ? eq.bands[i - 1] : eq.preamp;
      input.value = db;
      input.ariaValueText = `${signed(db)} dB`;
      input.parentNode.lastElementChild.textContent = signed(db);
      if (!i) return;
      const y = 120 - db * 10;
      path += i > 1 ? `c50 0 50 ${y - last} 100 ${y - last}` : `M50 ${y}`;
      last = y;
    });
    find(".curve").setAttribute("d", path);
  }
  on("eq", sync);
  sync();

  // What comes out of the filters, so a change can be seen as well as heard.
  const canvas = find("canvas"), pen = canvas.getContext("2d");
  let blank = true;
  watch(canvas, () => {
    const bars = calm.matches ? null : spectrum(60);
    if (!bars && blank) return false;
    const width = canvas.width = canvas.clientWidth * 2, height = canvas.height = canvas.clientHeight * 2;
    blank = !bars;
    if (!bars) return false;
    pen.fillStyle = getComputedStyle(canvas).color;
    const step = width / bars.length;
    bars.forEach((level, i) => {
      const tall = level * height * 0.92;
      pen.fillRect(i * step + step * 0.18, height - tall, step * 0.64, tall);
    });
    return true;
  });
}
