/* ═══════════════════════════════════════════════════════════
   COLOUR PALETTES — one-click trace colours for both modes.
   Colour-blind-safe sets (Okabe & Ito 2008; Tol 2021) and journal-style
   sets (the ggsci NPG / AAAS / Lancet colour lists). The choice is kept in
   this browser and applies to files loaded afterwards as well.
═══════════════════════════════════════════════════════════ */

const RX_PALETTES = {
  default: { name: "Default (Tableau 10 + black/grey)", colors: GROUP_COLORS.slice() },
  okabe: { name: "Okabe–Ito (colour-blind safe)", colors: ["#0072B2", "#D55E00", "#009E73", "#E69F00", "#56B4E9", "#CC79A7", "#000000", "#F0E442"] },
  tolbright: { name: "Tol bright (colour-blind safe)", colors: ["#4477AA", "#EE6677", "#228833", "#CCBB44", "#66CCEE", "#AA3377", "#BBBBBB"] },
  tolmuted: { name: "Tol muted (colour-blind safe)", colors: ["#332288", "#88CCEE", "#44AA99", "#117733", "#999933", "#DDCC77", "#CC6677", "#882255", "#AA4499"] },
  viridis: { name: "Viridis (ordered series, e.g. concentration)", colors: ["#440154", "#472F7D", "#39568C", "#2A788E", "#1F988B", "#35B779", "#7AD151", "#C2DF23"] },
  grey: { name: "Greyscale (print)", colors: ["#000000", "#4D4D4D", "#808080", "#A6A6A6"] },
  npg: { name: "NPG-style (Nature journals)", colors: ["#E64B35", "#4DBBD5", "#00A087", "#3C5488", "#F39B7F", "#8491B4", "#91D1C2", "#DC0000", "#7E6148", "#B09C85"] },
  aaas: { name: "AAAS-style (Science)", colors: ["#3B4992", "#EE0000", "#008B45", "#631879", "#008280", "#BB0021", "#5F559B", "#A20056", "#808180", "#1B1919"] },
  lancet: { name: "Lancet-style", colors: ["#00468B", "#ED0000", "#42B540", "#0099B4", "#925E9F", "#FDAF91", "#AD002A", "#ADB6B6", "#1B1919"] }
};
const PALETTE_KEY = "rnspx_palette";

function currentPalette() { try { return localStorage.getItem(PALETTE_KEY) || "default"; } catch (e) { return "default"; } }

function paletteSwatches(key) {
  return RX_PALETTES[key].colors.map(c => `<span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c};margin-right:2px;vertical-align:middle"></span>`).join("");
}

// recolour = also give the loaded files the new colours and replot
function applyPalette(key, recolour) {
  if (!RX_PALETTES[key]) key = "default";
  const pal = RX_PALETTES[key].colors;
  GROUP_COLORS.length = 0; pal.forEach(c => GROUP_COLORS.push(c));
  try { if (key === "default") localStorage.removeItem(PALETTE_KEY); else localStorage.setItem(PALETTE_KEY, key); } catch (e) {}
  document.querySelectorAll(".paletteSel").forEach(sel => { sel.value = key; });
  document.querySelectorAll(".paletteSwatch").forEach(el => { el.innerHTML = paletteSwatches(key); });
  if (!recolour) return;
  const low = c => String(c).toLowerCase();
  // Raman: the colour box on every file card, in card order
  document.querySelectorAll('#spectrumControls input[type=color][id^="color"]').forEach((el, k) => { el.value = low(pal[k % pal.length]); });
  // XY: uploaded datasets and pasted datasets
  if (typeof xyFiles !== "undefined") Object.keys(xyFiles).map(Number).sort((a, b) => a - b).forEach((k, i) => {
    const f = xyFiles[k]; if (!f) return; f.color = low(pal[i % pal.length]);
    const el = document.getElementById("xyFileColor" + k); if (el) el.value = f.color;
  });
  document.querySelectorAll('input[type=color][id^="xyColor"]').forEach(el => { const n = parseInt(el.id.slice(7)) || 1; el.value = low(pal[(n - 1) % pal.length]); });
  const rw = document.getElementById("plot-wrapper"), xw = document.getElementById("xy-plot-wrapper");
  if (rw && rw.data && rw.data.length && typeof plotSpectrum === "function") plotSpectrum();
  if (xw && xw.data && xw.data.length && typeof plotXY === "function") plotXY();
  rxTrack && rxTrack("palette-" + key);
}

function paletteSelectHtml(id) {
  return `<select id="${id}" class="paletteSel" onchange="applyPalette(this.value, true)">` +
    Object.keys(RX_PALETTES).map(k => `<option value="${k}"${k === "default" ? " selected" : ""}>${RX_PALETTES[k].name}</option>`).join("") + `</select>`;
}

document.addEventListener("DOMContentLoaded", () => {
  ["paletteSlot", "xyPaletteSlot"].forEach(slot => {
    const el = document.getElementById(slot); if (!el) return;
    el.innerHTML = `<label>Colour palette</label>${paletteSelectHtml(slot === "paletteSlot" ? "paletteSel" : "xyPaletteSel")}<div class="paletteSwatch" style="margin-top:4px"></div>`;
  });
  applyPalette(currentPalette(), false);
});
