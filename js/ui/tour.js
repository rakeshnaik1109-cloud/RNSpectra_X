/* ═══════════════════════════════════════════════════════════
   FIRST-USE TOUR AND SAMPLE DATA
   • rxLoadSample(mode): small synthetic datasets made in the browser
     (deterministic, so everyone sees the same numbers; works offline and in
     the standalone file).
   • rxStartTour(mode): a step-by-step spotlight over the main panels.
═══════════════════════════════════════════════════════════ */

function rxRand(seed) {   // mulberry32
  return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function rxGauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

function sampleRamanFiles() {
  const bands = [[621, 7, 70], [1004, 5, 300], [1032, 6, 90], [1128, 9, 70], [1250, 18, 120], [1340, 12, 160], [1450, 13, 220], [1655, 16, 260]];
  const out = [], r = rxRand(20261228);
  ["Control", "Treated"].forEach((grp, gi) => {
    for (let k = 1; k <= 3; k++) {
      let txt = "Raman shift (cm-1)\tIntensity (counts)\n";
      for (let x = 400; x <= 1800; x++) {
        let y = 300 + 0.12 * (x - 400) + 380 * Math.exp(-(x - 400) / 520);
        bands.forEach(([c, w, h]) => {
          let hh = h;
          if (gi === 1 && c === 1340) hh *= 1.7;
          if (gi === 1 && c === 1655) hh *= 0.65;
          y += hh * (0.92 + 0.04 * k) * Math.exp(-((x - c) ** 2) / (2 * w * w));
        });
        y += 6 * rxGauss(r);
        if (gi === 1 && k === 2 && x === 1200) y += 900;   // one cosmic-ray spike to remove
        txt += `${x}\t${y.toFixed(2)}\n`;
      }
      out.push(new File([txt], `${grp}_${k}.txt`, { type: "text/plain" }));
    }
  });
  return out;
}

function sampleXYFiles() {
  const r = rxRand(7), xs = [0, 0.5, 1, 2, 5, 10, 20, 50, 100];
  const mk = (name, K, Bmax, label) => {
    let t = `Concentration (µM),${label},SD\n`;
    xs.forEach(x => { const y = Bmax * x / (K + x) + 1.5 * rxGauss(r); t += `${x},${y.toFixed(3)},2\n`; });
    return new File([t], name, { type: "text/csv" });
  };
  return [mk("Binding_25C.csv", 5, 100, "Response 25 °C"), mk("Binding_37C.csv", 12, 100, "Response 37 °C")];
}

function rxLoadSample(mode) {
  mode = mode || (currentMode === "xy" ? "xy" : "ocean");
  if (mode === "xy") {
    if (currentMode !== "xy") setMode("xy");
    if (typeof setXYTab === "function") setXYTab("file");
    readXYFiles({ target: { files: sampleXYFiles(), value: "" } }).then(() => {
      const m = document.getElementById("fitModel");
      if (m) { m.value = "langmuir"; m.dispatchEvent(new Event("change", { bubbles: true })); }
      const fa = document.getElementById("fitAll"); if (fa) fa.checked = true;
      plotXY();
      rxNotify("Sample data: two binding curves (K = 5 and 12 µM) with error bars, fitted with a Langmuir model. Try ⚖ Compare models or the global fit with shared Bmax.");
    });
  } else {
    if (currentMode === "xy") setMode("ocean");
    const files = sampleRamanFiles(), before = Object.keys(oceanFileNames).length;
    addFiles({ target: { files, value: "" } });
    let tries = 0;
    const wait = setInterval(() => {
      const names = Object.entries(oceanFileNames);
      if (names.length >= before + files.length || ++tries > 40) {
        clearInterval(wait);
        names.forEach(([idx, nm]) => { const g = document.getElementById("group" + idx); if (g && /^(Control|Treated)_\d\.txt$/.test(nm)) g.value = nm.split("_")[0]; });
        plotSpectrum();
        rxNotify("Sample data: 3 Control and 3 Treated synthetic tissue-like spectra (fluorescence background, noise, one cosmic spike). Try despiking, baseline, averaging by group and the Analysis tools.");
      }
    }, 100);
  }
  rxTrack && rxTrack("sample-" + mode);
}

/* ---------- the tour ---------- */
const RX_TOUR = {
  ocean: [
    ["#oceanSecData", "① Data input", "Add spectra here: text exports from any instrument, SPC, JCAMP-DX, and binary Renishaw .wdf or Bruker OPUS files. Give each file a label and a group (e.g. Control / Treated)."],
    ["#oceanSecProcess", "② Processing", "Despiking, baseline removal (ALS, polynomial, rubber-band …), smoothing, normalisation and derivatives, applied in this order. Every ⓘ opens the Methods guide for that step."],
    ["#oceanSecAverage", "③ Averaging", "Show each spectrum, or the mean ± SD / SEM of every group, stacked or overlaid."],
    ["#oceanSecStyle", "④ Style & export", "Fonts, axis titles, journal size presets and colour palettes (including colour-blind-safe ones)."],
    ["#oceanSecAnalysis", "Analysis", "Peak tables, PCA, clustering, statistics, band tracking, unmixing, SERS enhancement factor and mapping."],
    ["#oceanControlPanel .rx-menu", "Export", "Download the figure (PNG/TIFF/SVG at any DPI), the plotted data, every processing stage, or all files at once as a .zip."],
    ["#rxDefaultsBtn", "Undo, defaults & recipes", "Ctrl+Z undoes any setting. ⟲ Default settings resets everything; 📋 Recipes saves a set of settings under a name."],
    [".rx-file-menu", "File menu", "Projects, the Methods text, PDF/Word reports, a link that shares your settings, and this tour."]
  ],
  xy: [
    ["#xySecData", "① Data", "Upload CSV/TXT/Excel files (wide tables become one dataset per column) or paste values. Error columns are drawn and used to weight fits."],
    ["#xySecProcess", "② Processing", "Unit conversions (nm ↔ eV, absorbance ↔ transmittance, Kubelka–Munk), smoothing, derivatives and normalisation."],
    ["#xySecFit", "③ Fitting", "Linear to custom equations, with confidence and prediction bands, residuals, model comparison (AICc, F-test) and global fits with shared parameters."],
    ["#xySecTools", "⑦ Tools", "Unknowns from a calibration curve with confidence intervals, standard addition, area under the curve, Tauc band gap, XRD (Scherrer, Williamson–Hall) and Stern–Volmer."],
    ["#xySecStyle", "Style & export", "Fonts, axes, journal size presets and colour palettes."],
    [".rx-file-menu", "File menu", "Projects, Methods text, reports, a settings link to share, the .zip export of all datasets and this tour."]
  ]
};
let rxTourState = null;

function rxStartTour(mode) {
  mode = mode || (currentMode === "xy" ? "xy" : "ocean");
  if ((currentMode === "xy" ? "xy" : "ocean") !== mode) setMode(mode);
  document.querySelectorAll("details.rx-menu[open]").forEach(d => d.removeAttribute("open"));
  rxEndTour();
  const steps = RX_TOUR[mode].filter(s => { const el = document.querySelector(s[0]); return el && el.getClientRects().length; });
  if (!steps.length) return;
  const spot = document.createElement("div"); spot.id = "rxTourSpot";
  spot.style.cssText = "position:fixed;z-index:9998;border-radius:10px;box-shadow:0 0 0 9999px rgba(15,23,42,.55);outline:3px solid #60a5fa;pointer-events:none;transition:all .25s ease";
  const card = document.createElement("div"); card.id = "rxTourCard"; card.setAttribute("role", "dialog"); card.setAttribute("aria-live", "polite");
  card.style.cssText = "position:fixed;z-index:9999;width:min(340px,calc(100vw - 24px));background:var(--card,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:14px 16px;box-shadow:0 12px 32px rgba(0,0,0,.25);font-size:13.5px;line-height:1.5";
  document.body.append(spot, card);
  rxTourState = { steps, i: 0, mode, onMove: () => rxTourPlace() };
  window.addEventListener("resize", rxTourState.onMove); window.addEventListener("scroll", rxTourState.onMove, true);
  document.addEventListener("keydown", rxTourKey);
  rxTourShow(0);
  rxTrack && rxTrack("tour-" + mode);
}

function rxTourKey(e) {
  if (!rxTourState) return;
  if (e.key === "Escape") rxEndTour();
  else if (e.key === "ArrowRight") rxTourShow(rxTourState.i + 1);
  else if (e.key === "ArrowLeft") rxTourShow(rxTourState.i - 1);
}

function rxTourShow(i) {
  const T = rxTourState; if (!T) return;
  if (i >= T.steps.length) { rxEndTour(); return; }
  T.i = Math.max(0, i);
  const [sel, title, text] = T.steps[T.i], el = document.querySelector(sel);
  if (el) el.scrollIntoView({ block: "nearest", behavior: "auto" });
  const last = T.i === T.steps.length - 1, empty = T.mode === "xy" ? !Object.keys(xyFiles || {}).length : !spectra.some(s => s);
  document.getElementById("rxTourCard").innerHTML =
    `<div style="font-size:11px;color:var(--hint,#64748b);margin-bottom:2px">Step ${T.i + 1} of ${T.steps.length}</div>` +
    `<div style="font-weight:700;font-size:15px;margin-bottom:4px">${title}</div><div>${text}</div>` +
    `<div style="display:flex;gap:6px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">` +
    (last && empty ? `<button class="btn btn-green btn-sm" onclick="rxEndTour();rxLoadSample('${T.mode}')">🧪 Load sample data</button>` : "") +
    `<button class="btn btn-outline btn-sm" onclick="rxEndTour()">${last ? "Close" : "Skip"}</button>` +
    (T.i ? `<button class="btn btn-secondary btn-sm" onclick="rxTourShow(${T.i - 1})">← Back</button>` : "") +
    (last ? "" : `<button class="btn btn-primary btn-sm" onclick="rxTourShow(${T.i + 1})">Next →</button>`) + `</div>`;
  rxTourPlace();
}

function rxTourPlace() {
  const T = rxTourState; if (!T) return;
  const el = document.querySelector(T.steps[T.i][0]), spot = document.getElementById("rxTourSpot"), card = document.getElementById("rxTourCard");
  if (!el || !spot || !card) return;
  const r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, pad = 6;
  const top = Math.max(4, r.top - pad), bottom = Math.min(vh - 4, r.top + Math.min(r.height, vh * 0.6) + pad);
  Object.assign(spot.style, { left: (r.left - pad) + "px", top: top + "px", width: (r.width + 2 * pad) + "px", height: Math.max(24, bottom - top) + "px" });
  const cw = card.offsetWidth, ch = card.offsetHeight;
  let x = r.right + 14, y = top;
  if (x + cw > vw - 8) x = r.left - cw - 14;                        // left of it
  if (x < 8) { x = Math.min(Math.max(8, r.left), vw - cw - 8); y = bottom + 12; if (y + ch > vh - 8) y = Math.max(8, top - ch - 12); }
  card.style.left = x + "px"; card.style.top = Math.min(Math.max(8, y), vh - ch - 8) + "px";
}

function rxEndTour() {
  const T = rxTourState;
  if (T) { window.removeEventListener("resize", T.onMove); window.removeEventListener("scroll", T.onMove, true); }
  document.removeEventListener("keydown", rxTourKey);
  ["rxTourSpot", "rxTourCard"].forEach(id => document.getElementById(id)?.remove());
  rxTourState = null;
  try { localStorage.setItem("rnspx_tour_seen", "1"); } catch (e) {}
}
