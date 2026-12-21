/* ═══════════════════════════════════════════════════════════
   BINDING KINETICS FROM SENSORGRAMS (XY mode → ⑥ Kinetics)
   For SPR / LSPR / BLI sensorgrams: response vs time, one curve per analyte
   concentration, with an association phase (analyte flowing) followed by a
   dissociation phase (buffer). For a 1:1 interaction A + B ⇌ AB:
     association   R(t) = R0 + Req·(1 − e^(−kobs·(t − t0))),  kobs = ka·C + kd
     dissociation  R(t) = R∞ + A·e^(−kd·(t − t1))
   Each curve is fitted on its own; kobs against C is a straight line whose
   slope is ka and intercept kd; kd also comes directly from the
   dissociation fits; KD = kd / ka. Req against C gives an independent
   steady-state KD (Langmuir).
═══════════════════════════════════════════════════════════ */

let lastKinetics = null;
const KIN_UNIT = { M: 1, mM: 1e-3, "µM": 1e-6, nM: 1e-9, pM: 1e-12 };

function kinNum(id) { const v = parseFloat(document.getElementById(id)?.value); return Number.isFinite(v) ? v : NaN; }

function runKinetics() {
  rxTrack("xy-kinetics");
  const raw = gatherXYDatasets().filter(ds => ds.x.length > 5);
  if (!raw.length) { alert("Load the sensorgrams first: time in the first column, one response column per concentration."); return; }
  const data = processXYDatasets(raw);
  let t1 = kinNum("xyKinT1");
  if (!Number.isFinite(t1)) { alert("Enter the time the dissociation starts (buffer injection), e.g. 300."); return; }
  const unit = document.getElementById("xyKinUnit").value, scale = KIN_UNIT[unit] || 1;
  const toBase = document.getElementById("xyKinToBaseline").checked;
  const prev = lastKinetics ? Object.fromEntries(lastKinetics.rows.map(r => [r.name, r])) : {};
  const rows = data.map(ds => {
    const o = ds.x.map((_, i) => i).sort((a, b) => ds.x[a] - ds.x[b]), x = o.map(i => ds.x[i]), y = o.map(i => ds.y[i]);
    const t0 = Number.isFinite(kinNum("xyKinT0")) ? kinNum("xyKinT0") : x[0];
    const t2 = Number.isFinite(kinNum("xyKinT2")) ? kinNum("xyKinT2") : x[x.length - 1];
    const ia = x.map((t, i) => t >= t0 && t <= t1 ? i : -1).filter(i => i >= 0), id = x.map((t, i) => t >= t1 && t <= t2 ? i : -1).filter(i => i >= 0);
    const row = { name: ds.name, conc: prev[ds.name] ? prev[ds.name].conc : concentrationFromName(ds.group || ds.name), use: prev[ds.name] ? prev[ds.name].use : true, x, y, t0, t1, t2 };
    if (ia.length > 4) {
      const ta = ia.map(i => x[i]), ya = ia.map(i => y[i]), R0 = ya[0], span = ta[ta.length - 1] - t0 || 1;
      const fa = (t, p) => p[0] + p[1] * (1 - Math.exp(-Math.abs(p[2]) * (t - t0)));
      const fit = lmFitWithErrors(fa, ta, ya, [R0, (ya[ya.length - 1] - R0) || 1, 3 / span]);
      if (fit) { row.assoc = fit; row.R0 = fit.values[0]; row.Req = fit.values[1]; row.ReqErr = fit.errors[1]; row.kobs = Math.abs(fit.values[2]); row.kobsErr = fit.errors[2]; }
    }
    if (id.length > 4) {
      const td = id.map(i => x[i]), yd = id.map(i => y[i]), span = td[td.length - 1] - t1 || 1;
      const base = toBase && Number.isFinite(row.R0) ? row.R0 : null;
      const fd = base !== null ? (t, p) => base + p[0] * Math.exp(-Math.abs(p[1]) * (t - t1)) : (t, p) => p[2] + p[0] * Math.exp(-Math.abs(p[1]) * (t - t1));
      const p0 = base !== null ? [(yd[0] - base) || 1, 1 / span] : [(yd[0] - yd[yd.length - 1]) || 1, 1 / span, yd[yd.length - 1]];
      const fit = lmFitWithErrors(fd, td, yd, p0);
      if (fit) { row.dissoc = fit; row.kd = Math.abs(fit.values[1]); row.kdErr = fit.errors[1]; }
    }
    return row;
  });
  lastKinetics = { rows, unit, scale, t1 };
  document.getElementById("xyKinSection").style.display = "block";
  if (window.rxShowResult) rxShowResult("xyKinSection");
  renderKinetics();
}

function renderKinetics() {
  const K = lastKinetics; if (!K) return;
  const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const f = v => Number.isFinite(v) ? fmtNum(v) : "—", pm = (v, e) => Number.isFinite(v) ? fmtWithErr(v, e) : "—";
  const use = K.rows.filter(r => r.use && r.conc !== null && Number.isFinite(r.conc) && Number.isFinite(r.kobs));
  // ka, kd from kobs = ka·C + kd (C in M), weighted by the kobs errors
  let ka = NaN, kaErr = NaN, kdLin = NaN, kdLinErr = NaN, linFit = null;
  if (use.length >= 2) {
    const C = use.map(r => r.conc * K.scale), kob = use.map(r => r.kobs), sig = use.map(r => r.kobsErr);
    linFit = fitModel(C, kob, "linear", 1, sig.every(v => v > 0) ? sig : null);   // needs ≥ 3 points
    if (linFit) { kdLin = linFit.values[0]; kdLinErr = linFit.errors[0]; ka = linFit.values[1]; kaErr = linFit.errors[1]; }
    else if (use.length === 2) { ka = (kob[1] - kob[0]) / (C[1] - C[0]); kdLin = kob[0] - ka * C[0]; }
  }
  const kds = K.rows.filter(r => r.use && Number.isFinite(r.kd)).map(r => r.kd);
  const kdD = kds.length ? kds.reduce((a, v) => a + v, 0) / kds.length : NaN;
  const kdDsd = kds.length > 1 ? Math.sqrt(kds.reduce((a, v) => a + (v - kdD) ** 2, 0) / (kds.length - 1)) : NaN;
  const KD = kdD / ka, KDerr = Number.isFinite(kdDsd) && Number.isFinite(kaErr) ? KD * Math.sqrt((kdDsd / kdD) ** 2 + (kaErr / ka) ** 2) : NaN;
  // steady state: Req vs C
  let ss = null;
  const reqPts = use.filter(r => Number.isFinite(r.Req));
  if (reqPts.length >= 4) ss = fitModel(reqPts.map(r => r.conc), reqPts.map(r => r.Req), "langmuir", 1, null);
  K.summary = { ka, kaErr, kdLin, kdLinErr, kdD, kdDsd, KD, KDerr, ss };
  const KDinUnit = KD / K.scale, KDinUnitErr = KDerr / K.scale;
  document.getElementById("xyKinBox").innerHTML = `<div class="fit-result"><b>1:1 binding kinetics</b><table>
    <tr><td>Association rate constant k<sub>a</sub> (k<sub>on</sub>)</td><td><b>${pm(ka, kaErr)}</b> M⁻¹ s⁻¹ <span style="color:var(--muted);font-size:11px">= slope of k<sub>obs</sub> vs C</span></td></tr>
    <tr><td>Dissociation rate constant k<sub>d</sub> (k<sub>off</sub>)</td><td><b>${pm(kdD, kdDsd)}</b> s⁻¹ <span style="color:var(--muted);font-size:11px">mean ± SD of the dissociation fits</span>${Number.isFinite(kdLin) ? `; intercept of k<sub>obs</sub> vs C: ${pm(kdLin, kdLinErr)} s⁻¹` : ""}</td></tr>
    <tr><td>Equilibrium dissociation constant K<sub>D</sub> = k<sub>d</sub>/k<sub>a</sub></td><td><b>${f(KD)}</b>${Number.isFinite(KDerr) ? ` ± ${f(KDerr)}` : ""} M &nbsp;= <b>${f(KDinUnit)}</b>${Number.isFinite(KDinUnitErr) ? ` ± ${f(KDinUnitErr)}` : ""} ${K.unit}</td></tr>
    ${ss ? `<tr><td>Steady-state K<sub>D</sub> (Langmuir fit of R<sub>eq</sub> vs C)</td><td>${pm(ss.values[2], ss.errors[2])} ${K.unit}; R<sub>max</sub> ≈ ${f(ss.values[0] + ss.values[1])} <span style="color:var(--muted);font-size:11px">— reliable only when the association curves reach a plateau</span></td></tr>` : ""}
    ${linFit ? `<tr><td>k<sub>obs</sub> vs C</td><td>R² = ${linFit.r2.toFixed(4)} over ${use.length} concentrations</td></tr>` : ""}
    </table><div style="font-size:11px;color:var(--hint);margin-top:4px;">Concentrations in ${K.unit} (read from the dataset or group names; edit in the table). ± are 1σ standard errors. Assumes a 1:1 interaction without mass-transport limitation — check that the fits follow the curves.</div></div>`;
  document.getElementById("xyKinTableBody").innerHTML = K.rows.map((r, i) => `<tr>
      <td><input type="checkbox" ${r.use ? "checked" : ""} onchange="lastKinetics.rows[${i}].use=this.checked;renderKinetics()"></td><td>${esc(r.name)}</td>
      <td><input type="number" step="any" value="${r.conc ?? ""}" placeholder="enter" style="width:80px" onchange="lastKinetics.rows[${i}].conc=this.value===''?null:Number(this.value);renderKinetics()"></td>
      <td>${pm(r.kobs, r.kobsErr)}</td><td>${pm(r.Req, r.ReqErr)}</td><td>${pm(r.kd, r.kdErr)}</td><td>${r.assoc ? r.assoc.r2.toFixed(4) : "—"} / ${r.dissoc ? r.dissoc.r2.toFixed(4) : "—"}</td></tr>`).join("");
  // sensorgrams with fits
  const tr = [];
  K.rows.forEach((r, i) => {
    const col = GROUP_COLORS[i % GROUP_COLORS.length];
    tr.push({ x: r.x, y: r.y, mode: "markers", marker: { size: 3, color: col }, name: r.name, legendgroup: "k" + i, opacity: r.use ? 1 : 0.35 });
    [["assoc", r.t0, r.t1], ["dissoc", r.t1, r.t2]].forEach(([k, a, b]) => { if (!r[k]) return; const xs = []; for (let s = 0; s <= 150; s++) xs.push(a + (b - a) * s / 150);
      tr.push({ x: xs, y: xs.map(r[k].predict), mode: "lines", line: { color: col, width: 2 }, showlegend: false, legendgroup: "k" + i, hoverinfo: "skip" }); });
  });
  const ax = (t, e) => Object.assign({ title: { text: t }, showline: true, mirror: true, ticks: "outside", zeroline: false }, e || {});
  Plotly.newPlot("xyKinPlot", tr, { title: { text: "Sensorgrams with 1:1 fits", font: { size: 15 } }, height: 440, plot_bgcolor: "white", paper_bgcolor: "white", margin: { l: 70, r: 20, t: 50, b: 60 },
    xaxis: ax(document.getElementById("xyXlabel").value || "Time (s)"), yaxis: ax(document.getElementById("xyYlabel").value || "Response"),
    shapes: [{ type: "line", x0: K.t1, x1: K.t1, yref: "paper", y0: 0, y1: 1, line: { color: "#94a3b8", dash: "dot" } }], legend: { x: 1.01, y: 1 } }, { displaylogo: false, responsive: true });
  const pts = use.map(r => ({ c: r.conc, k: r.kobs, e: r.kobsErr, n: r.name }));
  const t2 = [{ x: pts.map(p => p.c), y: pts.map(p => p.k), mode: "markers", name: "k<sub>obs</sub>", marker: { size: 9, color: "#1f77b4" }, error_y: { type: "data", array: pts.map(p => p.e), visible: true }, text: pts.map(p => p.n), hovertemplate: "%{text}<br>C %{x}<br>kobs %{y:.4g}<extra></extra>" }];
  if (Number.isFinite(ka)) { const cs = [0, Math.max(...pts.map(p => p.c))]; t2.push({ x: cs, y: cs.map(c => kdLin + ka * c * K.scale), mode: "lines", name: "linear fit", line: { color: "#d62728", dash: "dash" } }); }
  Plotly.newPlot("xyKinPlot2", t2, { title: { text: "k<sub>obs</sub> vs concentration", font: { size: 15 } }, height: 360, plot_bgcolor: "white", paper_bgcolor: "white", margin: { l: 70, r: 20, t: 50, b: 60 },
    xaxis: ax(`Concentration (${K.unit})`), yaxis: ax("k<sub>obs</sub> (s⁻¹)"), legend: { x: 0.02, y: 0.98 } }, { displaylogo: false, responsive: true });
}

function downloadKineticsCSV() {
  const K = lastKinetics; if (!K) { alert("Run the kinetics analysis first."); return; }
  const q = s => `"${String(s).replace(/"/g, '""')}"`, S = K.summary || {};
  let csv = `curve,concentration_${K.unit},kobs_per_s,kobs_se,Req,Req_se,kd_per_s,kd_se,R2_assoc,R2_dissoc\n`;
  K.rows.forEach(r => { csv += [q(r.name), r.conc ?? "", r.kobs, r.kobsErr, r.Req, r.ReqErr, r.kd, r.kdErr, r.assoc ? r.assoc.r2 : "", r.dissoc ? r.dissoc.r2 : ""].join(",") + "\n"; });
  csv += `\nka_per_M_per_s,${S.ka},${S.kaErr}\nkd_per_s,${S.kdD},${S.kdDsd}\nkd_intercept_per_s,${S.kdLin},${S.kdLinErr}\nKD_M,${S.KD},${S.KDerr}\n`;
  downloadBlob(csv, "RNSpectraX_Kinetics.csv", "text/csv");
}
