/* ═══════════════════════════════════════════════════════════
   XY TOOLS
   Pipeline steps: unit transforms (nm ↔ eV ↔ cm⁻¹; absorbance ↔
   transmittance; Kubelka–Munk) and Savitzky–Golay derivatives.
   Tools (card ⑦): area under the curve, unknowns from a calibration curve,
   standard addition, optical band gap (Tauc), XRD d-spacing / Scherrer /
   Williamson–Hall, Stern–Volmer quenching.
═══════════════════════════════════════════════════════════ */

const HC_EV_NM = 1239.84198;   // h·c in eV·nm

function xyTransformXY(x, y) {
  const xt = document.getElementById("xyXTransform")?.value || "none";
  const yt = document.getElementById("xyYTransform")?.value || "none";
  let X = x, Y = y;
  if (xt === "nm2ev" || xt === "ev2nm") X = x.map(v => v > 0 ? HC_EV_NM / v : NaN);
  else if (xt === "nm2cm" || xt === "cm2nm") X = x.map(v => v > 0 ? 1e7 / v : NaN);
  const km = R => R > 0 && R <= 1 ? (1 - R) ** 2 / (2 * R) : NaN;
  if (yt === "a2t") Y = y.map(v => 100 * Math.pow(10, -v));
  else if (yt === "t2a") Y = y.map(v => v > 0 ? -Math.log10(v / 100) : NaN);
  else if (yt === "tf2a") Y = y.map(v => v > 0 ? -Math.log10(v) : NaN);
  else if (yt === "r2km") Y = y.map(v => km(v / 100));
  else if (yt === "rf2km") Y = y.map(v => km(v));
  else if (yt === "log10") Y = y.map(v => v > 0 ? Math.log10(v) : NaN);
  else if (yt === "ln") Y = y.map(v => v > 0 ? Math.log(v) : NaN);
  return { x: X, y: Y, changedX: xt !== "none", changedY: yt !== "none" };
}

function xyDerivative(x, y) {
  const d = parseInt(document.getElementById("xyDeriv")?.value) || 0;
  if (!d || y.length < 3) return y;
  // sort by x for the local fits, then return in the original order
  const idx = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
  const xs = idx.map(i => x[i]), ys = idx.map(i => y[i]);
  const ds = sgDerivative(xs, ys, d, parseInt(document.getElementById("xyDerivWin")?.value) || 9, d === 2 ? 3 : 2);
  const out = new Array(y.length); idx.forEach((i, k) => out[i] = ds[k]);
  return out;
}

function xyPipelineActive() {
  return (document.getElementById("xyXTransform")?.value || "none") !== "none" || (document.getElementById("xyYTransform")?.value || "none") !== "none" || (parseInt(document.getElementById("xyDeriv")?.value) || 0) > 0;
}

function updateXYTransformHint() {
  const el = document.getElementById("xyTransformHint"); if (!el) return;
  const xt = document.getElementById("xyXTransform").value, yt = document.getElementById("xyYTransform").value;
  const XL = { nm2ev: "Photon energy (eV)", ev2nm: "Wavelength (nm)", nm2cm: "Wavenumber (cm⁻¹)", cm2nm: "Wavelength (nm)" };
  const YL = { a2t: "Transmittance (%)", t2a: "Absorbance", tf2a: "Absorbance", r2km: "F(R) (Kubelka–Munk)", rf2km: "F(R) (Kubelka–Munk)", log10: "log₁₀ y", ln: "ln y" };
  const parts = [];
  if (XL[xt]) parts.push(`X axis title: <a href="#" onclick="document.getElementById('xyXlabel')&&(document.getElementById('xyXlabel').value='${XL[xt]}');return false">${XL[xt]}</a>`);
  if (YL[yt]) parts.push(`Y axis title: <a href="#" onclick="document.getElementById('xyYlabel')&&(document.getElementById('xyYlabel').value='${YL[yt]}');return false">${YL[yt]}</a>`);
  el.innerHTML = parts.length ? 'Suggested — click to use: ' + parts.join(' · ') : '';
}

/* ---------- tools card ---------- */
function switchXYTool() {
  const v = document.getElementById("xyToolSel").value;
  document.querySelectorAll('[id^="xyToolPane_"]').forEach(el => el.style.display = el.id === 'xyToolPane_' + v ? 'block' : 'none');
}

let lastXYTool = null;

function xyToolSets() {
  if (!window.lastXYFitSets || !window.lastXYFitSets.length) {
    const raw = gatherXYDatasets().filter(ds => ds.x.length && ds.y.length);
    if (!raw.length) return null;
    plotXY();
  }
  return window.lastXYFitSets;
}

function xyToolShow(title) {
  const sec = document.getElementById("xyToolSection");
  sec.style.display = "block";
  if (window.rxShowResult) rxShowResult("xyToolSection");
  document.getElementById("xyToolTitle").textContent = title;
  ["xyToolPlot", "xyToolPlot2"].forEach(id => { Plotly.purge(id); document.getElementById(id).style.display = "none"; });
}

function xyToolPlot(div, traces, layout) {
  const el = document.getElementById(div); el.style.display = "block";
  Plotly.newPlot(el, traces, Object.assign({ plot_bgcolor: "white", paper_bgcolor: "white", height: 400, margin: { l: 75, r: 25, t: 50, b: 60 },
    legend: { x: 0.01, y: 0.99, bgcolor: "rgba(255,255,255,0.85)", bordercolor: "#94a3b8", borderwidth: 1 } }, layout),
    { displaylogo: false, responsive: true, edits: { titleText: true, axisTitleText: true, legendPosition: true } });
}
const xyAx = (t, extra) => Object.assign({ title: { text: t }, showline: true, mirror: true, ticks: "outside", zeroline: false, linecolor: "#334155" }, extra || {});
const xyEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const xyNumOr = (id, d) => { const v = parseFloat(document.getElementById(id)?.value); return Number.isFinite(v) ? v : d; };
const xyLevel = () => parseFloat(document.getElementById("xyToolLevel")?.value) || 0.95;

function sortedXY(s) {
  const idx = s.x.map((_, i) => i).filter(i => Number.isFinite(s.x[i]) && Number.isFinite(s.y[i])).sort((a, b) => s.x[a] - s.x[b]);
  return { x: idx.map(i => s.x[i]), y: idx.map(i => s.y[i]) };
}

function runXYTool() {
  const tool = document.getElementById("xyToolSel").value;
  const sets = xyToolSets();
  if (!sets) { alert("Load or paste XY data first."); return; }
  rxTrack && rxTrack('xy-tool-' + tool);
  ({ area: toolArea, unknown: toolUnknown, stdadd: toolStdAdd, tauc: toolTauc, xrd: toolXRD, sv: toolSternVolmer })[tool](sets);
}

function downloadXYToolCSV() {
  if (!lastXYTool) { alert("Run a tool first."); return; }
  downloadBlob(lastXYTool.csv, `RNSpectraX_${lastXYTool.kind}.csv`, "text/csv");
}

/* ---------- area under the curve ---------- */
function toolArea(sets) {
  const lo = parseFloat(document.getElementById("xyAucLo").value), hi = parseFloat(document.getElementById("xyAucHi").value);
  const base = document.getElementById("xyAucBase").checked;
  const rows = [], traces = [];
  sets.forEach((s, di) => {
    const d = sortedXY(s);
    const keep = d.x.map((v, i) => i).filter(i => (!Number.isFinite(lo) || d.x[i] >= lo) && (!Number.isFinite(hi) || d.x[i] <= hi));
    if (keep.length < 2) { rows.push({ name: s.name, fail: true }); return; }
    const x = keep.map(i => d.x[i]), y0 = keep.map(i => d.y[i]);
    const bl = base ? x.map(v => y0[0] + (y0[y0.length - 1] - y0[0]) * (v - x[0]) / ((x[x.length - 1] - x[0]) || 1)) : x.map(() => 0);
    const y = y0.map((v, i) => v - bl[i]);
    let A = 0, Ax = 0, Aabs = 0;
    for (let i = 1; i < x.length; i++) { const h = x[i] - x[i - 1], m = (y[i] + y[i - 1]) / 2; A += h * m; Ax += h * (x[i] * y[i] + x[i - 1] * y[i - 1]) / 2; Aabs += h * Math.abs(m); }
    let im = 0; y.forEach((v, i) => { if (Math.abs(v) > Math.abs(y[im])) im = i; });
    rows.push({ name: s.name, from: x[0], to: x[x.length - 1], A, centroid: A ? Ax / A : NaN, px: x[im], py: y[im], Aabs });
    const col = GROUP_COLORS[di % GROUP_COLORS.length];
    traces.push({ x, y: bl, mode: "lines", line: { width: 0.8, color: col, dash: "dot" }, showlegend: false, hoverinfo: "skip" });
    traces.push({ x, y: y0, mode: "lines", line: { width: 1.6, color: col }, name: `${s.name} (area ${fmtNum(A)})`, fill: "tonexty", fillcolor: hexToRgba(col, 0.2) });
  });
  xyToolShow("Area under the curve");
  document.getElementById("xyToolBox").innerHTML = `<div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Dataset</th><th>From</th><th>To</th><th>Area</th><th>|Area|</th><th>Centroid x</th><th>Extremum x</th><th>Extremum y</th></tr></thead><tbody>${rows.map(r => r.fail ? `<tr><td>${xyEsc(r.name)}</td><td colspan="7">fewer than 2 points in the range</td></tr>` : `<tr><td>${xyEsc(r.name)}</td><td>${fmtNum(r.from)}</td><td>${fmtNum(r.to)}</td><td><b>${fmtNum(r.A)}</b></td><td>${fmtNum(r.Aabs)}</td><td>${fmtNum(r.centroid)}</td><td>${fmtNum(r.px)}</td><td>${fmtNum(r.py)}</td></tr>`).join('')}</tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Trapezoid rule on the processed data${base ? ', above a straight baseline joining the two ends of the range' : ''}. |Area| counts parts below the baseline as positive.</div>`;
  xyToolPlot("xyToolPlot", traces, { title: { text: "Integrated region", font: { size: 15 } }, xaxis: xyAx(document.getElementById("xyXlabel")?.value || "X"), yaxis: xyAx(document.getElementById("xyYlabel")?.value || "Y") });
  lastXYTool = { kind: "Area", csv: "dataset,from,to,area,abs_area,centroid,extremum_x,extremum_y\n" + rows.filter(r => !r.fail).map(r => [csvq(r.name), r.from, r.to, r.A, r.Aabs, r.centroid, r.px, r.py].join(",")).join("\n") + "\n" };
}

/* ---------- unknowns from a calibration curve ---------- */
function toolUnknown(sets) {
  const s = sets[0];
  let model = document.getElementById("fitModel").value;
  if (model === 'none' || model === 'gaussian' || model === 'lorentzian') model = 'linear';
  const fit = fitModel(s.x, s.y, model, parseInt(document.getElementById("fitOrder").value) || 2, s.ey);
  if (!fit) { alert("The calibration could not be fitted with the " + model + " model."); return; }
  const groups = parseReplicateSets(document.getElementById("xyUnkY").value);
  if (!groups.length) { alert("Type the measured response(s) of the unknown, e.g. 0.52, 0.55, 0.53 (replicates); separate unknowns with ;"); return; }
  const level = xyLevel(), dil = xyNumOr("xyUnkDil", 1);
  const res = calibrationUnknowns(fit, groups, level);
  const pct = Math.round(level * 100) + " %";
  xyToolShow("Unknowns from the calibration curve");
  const xn = document.getElementById("xyXlabel")?.value || "x";
  document.getElementById("xyToolBox").innerHTML = `<div class="fit-result"><b>Calibration — ${xyEsc(s.name)}</b><div style="font-size:13px;color:#475569;margin-top:4px;">${xyEsc(fit.eqText)} · R² = ${fit.r2.toFixed(5)} · n = ${fit.n}</div></div>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Unknown</th><th>Replicates</th><th>Mean response</th><th>${xyEsc(xn)}</th><th>SE</th><th>${pct} CI</th>${dil !== 1 ? `<th>× dilution ${dil}</th>` : ''}</tr></thead><tbody>${res.map((r, i) => r.x0 === null
      ? `<tr><td>${i + 1}</td><td>${r.m}</td><td>${fmtNum(r.y0)}</td><td colspan="${dil !== 1 ? 4 : 3}" style="color:var(--danger,#dc2626)">outside the calibrated range — not extrapolated</td></tr>`
      : `<tr><td>${i + 1}</td><td>${r.m}</td><td>${fmtNum(r.y0)}</td><td><b>${fmtNum(r.x0)}</b></td><td>${fmtNum(r.sx)}</td><td>${fmtNum(r.x0 - r.ci)} – ${fmtNum(r.x0 + r.ci)}</td>${dil !== 1 ? `<td>${fmtWithErr(r.x0 * dil, r.sx * dil)}</td>` : ''}</tr>`).join('')}</tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">${model === 'linear' ? 'SE from the standard formula for a straight-line calibration, s<sub>x0</sub> = (s<sub>y/x</sub>/|b|)·√(1/m + 1/n + (ȳ₀ − ȳ)²/(b²·Σ(x − x̄)²)), with m replicate readings of the unknown.' : 'SE by the delta method: the uncertainty of the curve at x₀ plus the scatter of m readings, divided by the local slope.'} The CI uses t with n − k degrees of freedom. Results outside the calibrated range are not extrapolated. Uses the model chosen under ③ Curve Fitting (linear when none).</div>`;
  const lo = Math.min(...fit.x), hi = Math.max(...fit.x), fx = Array.from({ length: 200 }, (_, i) => lo + (hi - lo) * i / 199);
  const ok = res.filter(r => r.x0 !== null);
  xyToolPlot("xyToolPlot", [
    { x: fit.x, y: fit.y, mode: "markers", name: "Standards", marker: { size: 8, color: "#1f77b4" } },
    { x: fx, y: fx.map(fit.predict), mode: "lines", name: "Calibration", line: { color: "#475569", dash: "dash" } },
    { x: ok.map(r => r.x0), y: ok.map(r => r.y0), mode: "markers", name: `Unknowns (± ${pct} CI)`, marker: { size: 10, color: "#d62728", symbol: "diamond" }, error_x: { type: "data", array: ok.map(r => r.ci), visible: true, color: "#d62728" } }
  ], { title: { text: "Calibration and unknowns", font: { size: 15 } }, xaxis: xyAx(xn), yaxis: xyAx(document.getElementById("xyYlabel")?.value || "Response") });
  lastXYTool = { kind: "Unknowns", csv: `model,${csvq(fit.label)}\nunknown,replicates,mean_response,x0,se,ci_low,ci_high,level${dil !== 1 ? ",x0_times_dilution" : ""}\n` + res.map((r, i) => r.x0 === null ? `${i + 1},${r.m},${r.y0},out of range,,,,${level}` : [i + 1, r.m, r.y0, r.x0, r.sx, r.x0 - r.ci, r.x0 + r.ci, level].concat(dil !== 1 ? [r.x0 * dil] : []).join(",")).join("\n") + "\n" };
}

/* ---------- standard addition ---------- */
function toolStdAdd(sets) {
  const s = sets[0], level = xyLevel(), dil = xyNumOr("xySaDil", 1);
  const r = standardAddition(s.x, s.y, level);
  if (!r) { alert("At least 3 points are needed for standard addition."); return; }
  const pct = Math.round(level * 100) + " %";
  xyToolShow("Standard addition");
  const xn = document.getElementById("xyXlabel")?.value || "added concentration";
  document.getElementById("xyToolBox").innerHTML = `<div class="fit-result"><b>Standard addition — ${xyEsc(s.name)}</b><table>
    <tr><td>Line</td><td>${xyEsc(r.fit.eqText)} (R² = ${r.fit.r2.toFixed(5)}, n = ${r.fit.n})</td></tr>
    <tr><td>Concentration in the measured solution</td><td><b>${fmtWithErr(r.c, r.sc)}</b> (${pct} CI ${fmtNum(r.c - r.ci)} – ${fmtNum(r.c + r.ci)})</td></tr>
    ${dil !== 1 ? `<tr><td>In the original sample (× ${dil})</td><td><b>${fmtWithErr(r.c * dil, r.sc * dil)}</b></td></tr>` : ''}</table>
    <div style="font-size:11px;color:var(--hint);margin-top:4px;">c = intercept / slope (the magnitude of the x-intercept); s<sub>c</sub> = (s<sub>y/x</sub>/|b|)·√(1/n + ȳ²/(b²·Σ(x − x̄)²)). X must be the concentration added to equal portions of the sample, in the same unit for the result.</div></div>`;
  const xe = -r.c, hi = Math.max(...r.fit.x);
  xyToolPlot("xyToolPlot", [
    { x: r.fit.x, y: r.fit.y, mode: "markers", name: "Spiked portions", marker: { size: 8, color: "#1f77b4" } },
    { x: [xe, hi], y: [r.fit.predict(xe), r.fit.predict(hi)], mode: "lines", name: "Fit, extrapolated", line: { color: "#475569", dash: "dash" } },
    { x: [xe], y: [0], mode: "markers", name: `−c = ${fmtNum(xe)}`, marker: { size: 11, color: "#d62728", symbol: "x" }, error_x: { type: "data", array: [r.ci], visible: true, color: "#d62728" } }
  ], { title: { text: "Standard addition", font: { size: 15 } }, xaxis: xyAx(xn, { zeroline: true }), yaxis: xyAx(document.getElementById("xyYlabel")?.value || "Response", { zeroline: true }) });
  lastXYTool = { kind: "StandardAddition", csv: `slope,${r.fit.values[1]}\nintercept,${r.fit.values[0]}\nconcentration,${r.c}\nse,${r.sc}\nci_low,${r.c - r.ci}\nci_high,${r.c + r.ci}\nlevel,${level}\ndilution,${dil}\noriginal_sample,${r.c * dil}\n` };
}

/* ---------- optical band gap (Tauc) ---------- */
const TAUC = { da: [2, "direct allowed"], ia: [0.5, "indirect allowed"], df: [2 / 3, "direct forbidden"], if: [1 / 3, "indirect forbidden"] };

function taucData(s) {
  const unit = document.getElementById("xyTaucUnit").value, ykind = document.getElementById("xyTaucY").value;
  const [expo] = TAUC[document.getElementById("xyTaucType").value];
  const isNm = unit === "nm" || (unit === "auto" && Math.max(...s.x.filter(Number.isFinite)) > 50);
  const km = R => R > 0 && R <= 1 ? (1 - R) ** 2 / (2 * R) : NaN;
  const pts = s.x.map((xv, i) => {
    const E = isNm ? HC_EV_NM / xv : xv;
    const a = ykind === "abs" ? s.y[i] : ykind === "rpct" ? km(s.y[i] / 100) : km(s.y[i]);
    const t = a * E > 0 ? Math.pow(a * E, expo) : NaN;
    return { E, t };
  }).filter(p => Number.isFinite(p.E) && Number.isFinite(p.t) && p.E > 0).sort((a, b) => a.E - b.E);
  return { pts, isNm };
}

// automatic linear region: the steepest straight stretch (R² ≥ 0.99) of the
// rising edge, among windows of about 1/12 of the points
function taucAutoRange(pts) {
  const n = pts.length, w = Math.max(5, Math.round(n / 12));
  const tMax = Math.max(...pts.map(p => p.t));
  let best = null;
  for (let i = 0; i + w <= n; i++) {
    const seg = pts.slice(i, i + w);
    if (seg[w - 1].t < 0.1 * tMax) continue;
    const f = fitModel(seg.map(p => p.E), seg.map(p => p.t), 'linear', 1, null);
    if (!f || f.values[1] <= 0 || f.r2 < 0.99) continue;
    if (!best || f.values[1] > best.slope) best = { lo: seg[0].E, hi: seg[w - 1].E, slope: f.values[1] };
  }
  return best;
}

function toolTauc(sets) {
  const s = sets[0];
  const { pts, isNm } = taucData(s);
  if (pts.length < 8) { alert("Too few valid points for a Tauc plot. Check that Y is absorbance (or reflectance) and X is wavelength (nm) or energy (eV)."); return; }
  let lo = parseFloat(document.getElementById("xyTaucLo").value), hi = parseFloat(document.getElementById("xyTaucHi").value), auto = false;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    const a = taucAutoRange(pts);
    if (!a) { alert("No straight rising edge was found automatically. Enter the fit range (eV) by hand."); return; }
    lo = a.lo; hi = a.hi; auto = true;
  }
  const seg = pts.filter(p => p.E >= Math.min(lo, hi) && p.E <= Math.max(lo, hi));
  const fit = fitModel(seg.map(p => p.E), seg.map(p => p.t), 'linear', 1, null);
  if (!fit || fit.values[1] === 0) { alert("The fit range needs at least 3 points with a rising signal."); return; }
  const [a, b] = fit.values, C = fit.cov, Eg = -a / b;
  // var(Eg) by the delta method on Eg = −a/b
  const ga = -1 / b, gb = a / (b * b);
  const seEg = Math.sqrt(Math.max(0, ga * ga * C[0][0] + gb * gb * C[1][1] + 2 * ga * gb * C[0][1]));
  const [expo, kind] = TAUC[document.getElementById("xyTaucType").value];
  const yk = document.getElementById("xyTaucY").value === "abs" ? "α" : "F(R)";
  const ylab = `(${yk}·hν)${expo === 2 ? "²" : expo === 0.5 ? "<sup>1/2</sup>" : expo === 2 / 3 ? "<sup>2/3</sup>" : "<sup>1/3</sup>"}`;
  xyToolShow("Optical band gap (Tauc plot)");
  document.getElementById("xyToolBox").innerHTML = `<div class="fit-result"><b>Band gap — ${xyEsc(s.name)}</b><table>
    <tr><td>E<sub>g</sub> (${kind})</td><td><b>${fmtWithErr(Eg, seEg)} eV</b>${Eg > 0 ? ` (λ ≈ ${fmtNum(HC_EV_NM / Eg)} nm)` : ''}</td></tr>
    <tr><td>Linear region${auto ? ' (found automatically)' : ''}</td><td>${fmtNum(Math.min(lo, hi))} – ${fmtNum(Math.max(lo, hi))} eV, ${fit.n} points, R² = ${fit.r2.toFixed(5)}</td></tr>
    <tr><td>X read as</td><td>${isNm ? 'wavelength (nm), converted with E = 1239.84/λ' : 'photon energy (eV)'}</td></tr></table>
    <div style="font-size:11px;color:var(--hint);margin-top:4px;">${ylab} ∝ (hν − E<sub>g</sub>): the straight part of the absorption edge, extended to zero, gives E<sub>g</sub>. ± is the standard error of the intercept from the line's covariance; the choice of region usually matters more, so state it. ${yk === 'F(R)' ? 'Diffuse reflectance is converted with the Kubelka–Munk function F(R) = (1 − R)²/2R.' : 'α is taken as proportional to the absorbance.'}</div></div>`;
  const Ex = [Eg, Math.max(...seg.map(p => p.E)) + 0.15 * (Math.max(lo, hi) - Math.min(lo, hi) + 0.2)];
  xyToolPlot("xyToolPlot", [
    { x: pts.map(p => p.E), y: pts.map(p => p.t), mode: "lines", name: "Tauc plot", line: { color: "#1f77b4", width: 1.6 } },
    { x: seg.map(p => p.E), y: seg.map(p => p.t), mode: "markers", name: "Fitted region", marker: { size: 5, color: "#ff7f0e" } },
    { x: Ex, y: Ex.map(fit.predict), mode: "lines", name: `Extrapolation: Eg = ${fmtNum(Eg)} eV`, line: { color: "#d62728", dash: "dash" } }
  ], { title: { text: `Tauc plot (${kind})`, font: { size: 15 } }, xaxis: xyAx("Photon energy hν (eV)"), yaxis: xyAx(ylab, { rangemode: "tozero" }) });
  lastXYTool = { kind: "BandGap", csv: `transition,${kind}\nEg_eV,${Eg}\nse_eV,${seEg}\nfit_from_eV,${Math.min(lo, hi)}\nfit_to_eV,${Math.max(lo, hi)}\nr2,${fit.r2}\n\nE_eV,tauc_y\n` + pts.map(p => `${p.E},${p.t}`).join("\n") + "\n" };
}

/* ---------- XRD: d-spacing, Scherrer, Williamson–Hall ---------- */
function xrdAutoPeaks(d, maxN) {
  const n = d.y.length, ymin = Math.min(...d.y), range = (Math.max(...d.y) - ymin) || 1;
  const cand = [];
  for (let i = 2; i < n - 2; i++) {
    if (!(d.y[i] >= d.y[i - 1] && d.y[i] > d.y[i + 1] && d.y[i] >= d.y[i - 2] && d.y[i] >= d.y[i + 2])) continue;
    // prominence: height above the higher of the two lowest points on either side out to ±1.5°
    let l = d.y[i], r = d.y[i];
    for (let j = i; j >= 0 && d.x[i] - d.x[j] <= 1.5; j--) l = Math.min(l, d.y[j]);
    for (let j = i; j < n && d.x[j] - d.x[i] <= 1.5; j++) r = Math.min(r, d.y[j]);
    const prom = d.y[i] - Math.max(l, r);
    if (prom > 0.05 * range) cand.push({ x: d.x[i], prom });
  }
  cand.sort((a, b) => b.prom - a.prom);
  const out = [];
  cand.forEach(c => { if (out.length < maxN && out.every(o => Math.abs(o.x - c.x) > 0.4)) out.push(c); });
  return out.map(c => c.x).sort((a, b) => a - b);
}

function toolXRD(sets) {
  const d = sortedXY(sets[0]);
  const lamSel = document.getElementById("xyXrdLam").value;
  const lam = lamSel === "custom" ? xyNumOr("xyXrdLamC", NaN) : parseFloat(lamSel);   // Å
  const K = xyNumOr("xyXrdK", 0.9), inst = xyNumOr("xyXrdInst", 0), win = xyNumOr("xyXrdWin", 0.6);
  if (!(lam > 0)) { alert("Enter the X-ray wavelength in Å."); return; }
  let pos = String(document.getElementById("xyXrdPeaks").value || "").split(/[,;\s]+/).filter(t => t !== '').map(Number).filter(Number.isFinite);
  const auto = !pos.length;
  if (auto) pos = xrdAutoPeaks(d, 12);
  if (!pos.length) { alert("No peaks found. Type the 2θ positions of the peaks to analyse."); return; }
  const rad = Math.PI / 180;
  const rows = pos.map(p0 => {
    const idx = d.x.map((_, i) => i).filter(i => Math.abs(d.x[i] - p0) <= win);
    if (idx.length < 6) return { p0, fail: "too few points in the window" };
    const f = fitModel(idx.map(i => d.x[i]), idx.map(i => d.y[i]), 'gaussian', 0, null);
    if (!f || f.values[0] <= 0) return { p0, fail: "the peak could not be fitted" };
    const tth = f.values[1], fwhm = 2.35482 * Math.abs(f.values[2]), seT = f.errors[1], seW = 2.35482 * f.errors[2];
    const th = tth / 2 * rad;
    const dsp = lam / (2 * Math.sin(th)), seD = lam * Math.cos(th) / (2 * Math.sin(th) ** 2) * (seT / 2 * rad);
    const betaDeg = fwhm * fwhm > inst * inst ? Math.sqrt(fwhm * fwhm - inst * inst) : NaN;
    const beta = betaDeg * rad;
    const D = Number.isFinite(beta) ? K * lam / (beta * Math.cos(th)) / 10 : NaN;   // nm
    const seDsize = Number.isFinite(D) ? D * (fwhm / betaDeg ** 2) * seW : NaN;
    return { p0, tth, seT, fwhm, seW, dsp, seD, D, seDsize, beta, th, area: f.values[0] * Math.abs(f.values[2]) * Math.sqrt(2 * Math.PI) };
  });
  const good = rows.filter(r => !r.fail && Number.isFinite(r.beta));
  let wh = null;
  if (good.length >= 3) {
    const f = fitModel(good.map(r => 4 * Math.sin(r.th)), good.map(r => r.beta * Math.cos(r.th)), 'linear', 1, null);
    if (f && f.values[0] > 0) wh = { f, D: K * lam / f.values[0] / 10, seD: K * lam / (f.values[0] ** 2) * f.errors[0] / 10, eps: f.values[1], seEps: f.errors[1] };
  }
  xyToolShow("XRD: d-spacing and crystallite size");
  document.getElementById("xyToolBox").innerHTML = `<div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>2θ (°)</th><th>d (Å)</th><th>FWHM (°)</th><th>Scherrer size D (nm)</th><th>Rel. area</th></tr></thead><tbody>${rows.map(r => r.fail ? `<tr><td>${fmtNum(r.p0)}</td><td colspan="4" style="color:var(--danger,#dc2626)">${r.fail}</td></tr>` : `<tr><td>${fmtWithErr(r.tth, r.seT)}</td><td><b>${fmtWithErr(r.dsp, r.seD)}</b></td><td>${fmtWithErr(r.fwhm, r.seW)}</td><td>${Number.isFinite(r.D) ? `<b>${fmtWithErr(r.D, r.seDsize)}</b>` : 'narrower than the instrument'}</td><td>${(100 * r.area / Math.max(...rows.filter(q => !q.fail).map(q => q.area))).toFixed(0)}</td></tr>`).join('')}</tbody></table></div>
    ${wh ? `<div class="fit-result"><b>Williamson–Hall</b><table><tr><td>Crystallite size</td><td><b>${fmtWithErr(wh.D, wh.seD)} nm</b></td></tr><tr><td>Microstrain ε</td><td><b>${fmtWithErr(wh.eps, wh.seEps)}</b></td></tr><tr><td>Line</td><td>β·cosθ = ${fmtNum(wh.f.values[0])} ${wh.f.values[1] < 0 ? '−' : '+'} ${fmtNum(Math.abs(wh.f.values[1]))}·4sinθ, R² = ${wh.f.r2.toFixed(4)}</td></tr></table></div>` : ''}
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Each peak is fitted with a Gaussian in ±${win}° (${auto ? 'peaks found automatically' : 'your positions'}). d = λ/(2 sinθ) with λ = ${lam} Å; Scherrer D = Kλ/(β cosθ) with K = ${K} and β = √(FWHM² − ${inst}²) in radians (instrument broadening removed). Scherrer gives a lower bound when strain also broadens the peaks; Williamson–Hall (β cosθ against 4 sinθ, ≥ 3 peaks) separates size (intercept Kλ/D) from strain (slope ε).</div>`;
  const ok = rows.filter(r => !r.fail);
  xyToolPlot("xyToolPlot", [
    { x: d.x, y: d.y, mode: "lines", name: sets[0].name, line: { color: "#334155", width: 1.2 } },
    { x: ok.map(r => r.tth), y: ok.map(r => interpolate(d.x, d.y, r.tth)), mode: "markers+text", name: "Analysed peaks", text: ok.map(r => r.dsp.toFixed(3) + " Å"), textposition: "top center", textfont: { size: 10 }, marker: { size: 8, color: "#d62728", symbol: "triangle-down" } }
  ], { title: { text: "Peaks analysed", font: { size: 15 } }, xaxis: xyAx("2θ (°)"), yaxis: xyAx(document.getElementById("xyYlabel")?.value || "Intensity", { range: [Math.min(...d.y), Math.max(...d.y) + 0.15 * (Math.max(...d.y) - Math.min(...d.y))] }), legend: { x: 0.99, xanchor: "right", y: 0.99, bgcolor: "rgba(255,255,255,0.85)", bordercolor: "#94a3b8", borderwidth: 1 } });
  if (wh) {
    const xs = good.map(r => 4 * Math.sin(r.th)), lo = Math.min(...xs), hi = Math.max(...xs);
    xyToolPlot("xyToolPlot2", [
      { x: xs, y: good.map(r => r.beta * Math.cos(r.th)), mode: "markers", name: "Peaks", marker: { size: 9, color: "#1f77b4" } },
      { x: [0, hi * 1.05], y: [wh.f.predict(0), wh.f.predict(hi * 1.05)], mode: "lines", name: "Linear fit", line: { color: "#d62728", dash: "dash" } }
    ], { title: { text: "Williamson–Hall plot", font: { size: 15 } }, height: 340, xaxis: xyAx("4 sinθ", { rangemode: "tozero" }), yaxis: xyAx("β cosθ (rad)") });
  }
  lastXYTool = { kind: "XRD", csv: `wavelength_A,${lam}\nK,${K}\ninstrument_fwhm_deg,${inst}\n\ntwo_theta,se,d_A,se_d,fwhm_deg,se_fwhm,scherrer_nm,se_nm\n` + ok.map(r => [r.tth, r.seT, r.dsp, r.seD, r.fwhm, r.seW, r.D, r.seDsize].join(",")).join("\n") + (wh ? `\n\nwilliamson_hall_size_nm,${wh.D}\nse,${wh.seD}\nstrain,${wh.eps}\nse,${wh.seEps}` : "") + "\n" };
}

/* ---------- Stern–Volmer ---------- */
function toolSternVolmer(sets) {
  const d = sortedXY(sets[0]);
  const zero = d.x.map((v, i) => i).filter(i => d.x[i] === 0);
  if (!zero.length) { alert("Include the unquenched sample: a point at quencher concentration 0 (it gives F₀)."); return; }
  const F0 = zero.reduce((a, i) => a + d.y[i], 0) / zero.length;
  const pts = d.x.map((q, i) => ({ q, r: F0 / d.y[i] })).filter(p => Number.isFinite(p.r));
  const fit = fitModel(pts.map(p => p.q), pts.map(p => p.r), 'linear', 1, null);
  if (!fit) { alert("At least 3 points are needed."); return; }
  const quad = fitModel(pts.map(p => p.q), pts.map(p => p.r), 'poly', 2, null);
  let curv = null;
  if (quad && quad.n - quad.k > 0 && quad.ssRes > 0) {
    const F = (fit.ssRes - quad.ssRes) / (quad.ssRes / (quad.n - quad.k)), p = fUpperP(Math.max(0, F), 1, quad.n - quad.k);
    curv = { p, up: quad.values[2] > 0 };
  }
  const tau = xyNumOr("xySvTau", NaN);   // ns
  const Ksv = fit.values[1], se = fit.errors[1];
  const qn = document.getElementById("xyXlabel")?.value || "[Q]";
  xyToolShow("Stern–Volmer quenching");
  document.getElementById("xyToolBox").innerHTML = `<div class="fit-result"><b>Stern–Volmer — ${xyEsc(sets[0].name)}</b><table>
    <tr><td>K<sub>SV</sub> (slope)</td><td><b>${fmtWithErr(Ksv, se)}</b> per unit of ${xyEsc(qn)}</td></tr>
    <tr><td>Intercept (ideal 1)</td><td>${fmtWithErr(fit.values[0], fit.errors[0])}</td></tr>
    <tr><td>F₀</td><td>${fmtNum(F0)} (mean of ${zero.length} point${zero.length > 1 ? 's' : ''} at [Q] = 0)</td></tr>
    <tr><td>R²</td><td>${fit.r2.toFixed(5)}</td></tr>
    ${Number.isFinite(tau) && tau > 0 ? `<tr><td>k<sub>q</sub> = K<sub>SV</sub>/τ₀</td><td><b>${fmtWithErr(Ksv / (tau * 1e-9), se / (tau * 1e-9))}</b> per (unit of [Q] · s)${Ksv / (tau * 1e-9) > 2e10 ? ' — above the diffusion limit (~10¹⁰ M⁻¹ s⁻¹ in water): static quenching likely contributes' : ''}</td></tr>` : ''}
    ${curv ? `<tr><td>Curvature (quadratic vs linear)</td><td>${fmtP(curv.p)}${curv.p < 0.05 ? (curv.up ? ' — upward curvature: combined static and dynamic quenching' : ' — downward curvature: only part of the fluorophores are accessible (consider a modified Stern–Volmer plot)') : ' — linear, consistent with one quenching mechanism'}</td></tr>` : ''}</table>
    <div style="font-size:11px;color:var(--hint);margin-top:4px;">F₀/F = 1 + K<sub>SV</sub>[Q]. For [Q] in M, K<sub>SV</sub> is in M⁻¹; with the unquenched lifetime τ₀ (ns) the bimolecular quenching constant k<sub>q</sub> follows. Lifetime measurements (τ₀/τ) distinguish dynamic from static quenching.</div></div>`;
  const lo = 0, hi = Math.max(...pts.map(p => p.q));
  xyToolPlot("xyToolPlot", [
    { x: pts.map(p => p.q), y: pts.map(p => p.r), mode: "markers", name: "F₀/F", marker: { size: 9, color: "#1f77b4" } },
    { x: [lo, hi], y: [fit.predict(lo), fit.predict(hi)], mode: "lines", name: `K<sub>SV</sub> = ${fmtNum(Ksv)}`, line: { color: "#d62728", dash: "dash" } }
  ], { title: { text: "Stern–Volmer plot", font: { size: 15 } }, xaxis: xyAx(qn), yaxis: xyAx("F₀ / F") });
  lastXYTool = { kind: "SternVolmer", csv: `F0,${F0}\nKsv,${Ksv}\nse,${se}\nintercept,${fit.values[0]}\nr2,${fit.r2}\n` + (Number.isFinite(tau) && tau > 0 ? `kq,${Ksv / (tau * 1e-9)}\n` : "") + "\nQ,F0_over_F\n" + pts.map(p => `${p.q},${p.r}`).join("\n") + "\n" };
}
