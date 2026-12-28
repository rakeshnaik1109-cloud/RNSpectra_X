/* ═══════════════════════════════════════════════════════════
   2D CORRELATION SPECTROSCOPY (🔬 Analysis panel → 2D-COS)
   Generalised 2D correlation (Noda, 1993) of a series of spectra taken
   under a perturbation — concentration, time, temperature, pH, potential.
   • Dynamic spectra ỹⱼ(ν) = yⱼ(ν) − reference(ν), j = 1…m in series order
   • Synchronous  Φ(ν₁,ν₂) = 1/(m−1) Σⱼ ỹⱼ(ν₁) ỹⱼ(ν₂)
       — bands whose intensities change together (Φ > 0) or oppositely
   • Asynchronous Ψ(ν₁,ν₂) = 1/(m−1) Σⱼ Σₖ ỹⱼ(ν₁) Nⱼₖ ỹₖ(ν₂),
       Nⱼₖ = 1/(π(k−j)) for j ≠ k (Hilbert–Noda matrix; Noda, 2000)
       — bands whose changes are out of step
   • Noda's rules give the sequence: if Φ(ν₁,ν₂) and Ψ(ν₁,ν₂) have the same
     sign, the change at ν₁ happens before the change at ν₂ along the
     perturbation; opposite signs, after.
   The series value is read from each group name (as in band tracking);
   replicates of a step are averaged first.
═══════════════════════════════════════════════════════════ */

let lastCos2d = null;

// Φ and Ψ of the dynamic spectra D (m × p, rows in series order)
function cos2dCompute(D) {
  const m = D.length, p = D[0].length;
  // N·D, computed once: (ND)ⱼ = Σₖ Nⱼₖ Dₖ
  const ND = Array.from({ length: m }, (_, j) => {
    const r = new Float64Array(p);
    for (let k = 0; k < m; k++) { if (k === j) continue; const c = 1 / (Math.PI * (k - j)), dk = D[k]; for (let q = 0; q < p; q++) r[q] += c * dk[q]; }
    return r;
  });
  const sync = Array.from({ length: p }, () => new Float64Array(p)), asyn = Array.from({ length: p }, () => new Float64Array(p));
  const f = 1 / Math.max(1, m - 1);
  for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) {
    let s = 0, t = 0;
    for (let j = 0; j < m; j++) { s += D[j][a] * D[j][b]; t += D[j][a] * ND[j][b]; }
    sync[a][b] = s * f; asyn[a][b] = t * f;
  }
  return { sync, asyn };
}

// Sequential order of two bands from the signs of Φ and Ψ (Noda's rules)
function cos2dOrder(phi, psi, psiTol) {
  if (Math.abs(psi) <= psiTol) return "together";
  return phi * psi > 0 ? "before" : "after";
}

function runCos2d() {
  rxTrack("raman-2dcos");
  const list = rtProcessedSpectra();
  if (list.length < 3) { alert("2D correlation needs a series of at least 3 spectra."); return; }
  const orderBy = document.getElementById("rtCosOrder").value;
  // series steps: one per group (value read from the name), or one per file in load order
  let steps;
  if (orderBy === "file") steps = list.map((s, i) => ({ key: s.label, val: i, members: [s] }));
  else {
    const by = {}; list.forEach(s => { (by[s.group] = by[s.group] || []).push(s); });
    steps = Object.keys(by).map(g => ({ key: g, val: concentrationFromName(g), members: by[g] }));
    const missing = steps.filter(st => st.val === null);
    if (missing.length) { alert(`The series value could not be read from these group names: ${missing.map(m => m.key).join(", ")}. Name the groups by their value (e.g. 10, 2.5 mM, 30 min, 45 °C), or order by file.`); return; }
    steps.sort((a, b) => a.val - b.val);
  }
  if (steps.length < 3) { alert("2D correlation needs at least 3 steps in the series (3 groups with different values, or 3 files)."); return; }
  // common grid, then resample evenly to at most N points so the maps stay light
  const { grid: g0, X: X0 } = rtCommonMatrix(list, rtNum("rtCosLo", NaN), rtNum("rtCosHi", NaN));
  if (g0.length < 5) { alert("The spectra share too little of the chosen region."); return; }
  const N = Math.max(50, Math.min(600, rtNum("rtCosPts", 300) | 0));
  const grid = g0.length <= N ? g0.slice() : Array.from({ length: N }, (_, i) => g0[0] + (g0[g0.length - 1] - g0[0]) * i / (N - 1));
  const rowOf = {}; list.forEach((s, i) => { rowOf[s.gIdx] = X0[i]; });
  const Y = steps.map(st => {
    const rows = st.members.map(s => grid.length === g0.length ? rowOf[s.gIdx] : grid.map(v => interpolate(g0, rowOf[s.gIdx], v)));
    return grid.map((_, q) => rows.reduce((a, r) => a + r[q], 0) / rows.length);
  });
  const refMode = document.getElementById("rtCosRef").value;
  const ref = refMode === "first" ? Y[0] : refMode === "zero" ? grid.map(() => 0) : grid.map((_, q) => Y.reduce((a, r) => a + r[q], 0) / Y.length);
  const D = Y.map(r => r.map((v, q) => v - ref[q]));
  const { sync, asyn } = cos2dCompute(D);
  lastCos2d = { grid, steps, Y, ref, refMode, sync, asyn, orderBy };
  renderCos2d();
}

function renderCos2d() {
  const R = lastCos2d; if (!R) return;
  const { grid, steps, sync, asyn } = R, p = grid.length;
  const xName = (document.getElementById("rtCosXName").value || "").trim() || "perturbation";
  rtShowSection(`2D correlation — ${steps.length} steps along ${xName}, ${p} points (${grid[0].toFixed(0)}–${grid[p - 1].toFixed(0)})`);
  const maxAbs = M => { let m = 0; for (const r of M) for (const v of r) if (Math.abs(v) > m) m = Math.abs(v); return m || 1; };
  const sMax = maxAbs(sync), aMax = maxAbs(asyn);
  const contour = (Z, mx, title) => ({ type: "contour", x: grid, y: grid, z: Z.map(r => Array.from(r)), zmin: -mx, zmax: mx, colorscale: "RdBu", reversescale: true,
    contours: { coloring: "heatmap", showlines: true, start: -mx, end: mx, size: mx / 8 }, line: { width: 0.4, color: "rgba(0,0,0,0.35)" }, colorbar: { title: { text: title, side: "right" }, thickness: 12 } });
  const mean = grid.map((_, q) => R.Y.reduce((a, r) => a + r[q], 0) / R.Y.length);
  const lay = (title) => ({ title: { text: title, font: { size: 15 } }, height: 520, margin: { l: 70, r: 20, t: 50, b: 60 },
    xaxis: rtAxis(`ν₁ — ${rtXLabel()}`), yaxis: rtAxis(`ν₂ — ${rtXLabel()}`, { scaleanchor: "x", scaleratio: 1 }) });
  rtPlot("rtPlot", [contour(sync, sMax, "Φ")], lay("Synchronous Φ(ν₁, ν₂) — changes in step (red: same direction, blue: opposite)"));
  // z[i][j] is drawn at (x = grid[j], y = grid[i]): put ν₁ on x, ν₂ on y
  const asynT = grid.map((_, b) => grid.map((__, a) => asyn[a][b]));
  rtPlot("rtPlot2", [contour(asynT, aMax, "Ψ")], lay("Asynchronous Ψ(ν₁, ν₂) — changes out of step"));

  // autopeaks: local maxima of the diagonal Φ(ν, ν), the bands that change most
  const auto = grid.map((_, q) => sync[q][q]);
  const cand = []; for (let q = 1; q < p - 1; q++) if (auto[q] >= auto[q - 1] && auto[q] >= auto[q + 1] && auto[q] > 0.05 * Math.max(...auto)) cand.push(q);
  cand.sort((a, b) => auto[b] - auto[a]);
  const peaks = []; for (const q of cand) { if (peaks.every(r => Math.abs(grid[r] - grid[q]) > 12)) peaks.push(q); if (peaks.length >= 6) break; }
  peaks.sort((a, b) => grid[a] - grid[b]);
  // direction of each band's change: sign of the correlation of its dynamic intensity with the series value
  const sv = steps.map((st, j) => R.orderBy === "file" ? j : st.val), svm = sv.reduce((a, v) => a + v, 0) / sv.length;
  const dir = q => { let s = 0; R.Y.forEach((r, j) => { s += (r[q] - R.ref[q]) * (sv[j] - svm); }); return s >= 0 ? "rises" : "falls"; };
  const tol = 0.05 * aMax, pairs = [];
  for (let i = 0; i < peaks.length; i++) for (let j = i + 1; j < peaks.length; j++) {
    const a = peaks[i], b = peaks[j], o = cos2dOrder(sync[a][b], asyn[a][b], tol);
    pairs.push({ a: grid[a], b: grid[b], phi: sync[a][b], psi: asyn[a][b], o });
  }
  const f = v => (v / sMax).toFixed(2), g = v => (v / aMax).toFixed(2);
  const sent = pr => pr.o === "together" ? `${pr.a.toFixed(0)} and ${pr.b.toFixed(0)} change together` : `${pr.a.toFixed(0)} changes <b>${pr.o}</b> ${pr.b.toFixed(0)}`;
  document.getElementById("rtBody").innerHTML = `
    <div id="rtCosSeries" style="min-height:260px"></div>
    ${peaks.length ? `<h4 style="margin:10px 0 4px;font-size:13px;">Bands that change most (autopeaks of Φ)</h4>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Position</th><th>Autopeak Φ(ν,ν)</th><th>Along the ${rtEsc(xName)}</th><th>Assignment</th></tr></thead><tbody>
      ${peaks.map(q => { const as = typeof lookUpDefaultBiomolecularAssignment === "function" ? lookUpDefaultBiomolecularAssignment(grid[q]) : { assign: "" }; return `<tr><td>${grid[q].toFixed(0)}</td><td>${f(auto[q])}</td><td>${dir(q)}</td><td>${rtEsc(as.assign)}</td></tr>`; }).join("")}</tbody></table></div>` : ""}
    ${pairs.length ? `<h4 style="margin:10px 0 4px;font-size:13px;">Sequence of changes (Noda's rules)</h4>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>ν₁</th><th>ν₂</th><th>Φ</th><th>Ψ</th><th>Reading</th></tr></thead><tbody>
      ${pairs.map(pr => `<tr><td>${pr.a.toFixed(0)}</td><td>${pr.b.toFixed(0)}</td><td>${f(pr.phi)}</td><td>${g(pr.psi)}</td><td>${sent(pr)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Series order: ${R.orderBy === "file" ? "files in load order" : `group values ${steps.map(s => `${rtEsc(s.key)}`).join(" → ")}`}. Reference: ${R.refMode === "first" ? "the first step" : R.refMode === "zero" ? "none (raw spectra)" : "the mean of all steps"}. Φ and Ψ in the tables are scaled to the largest |Φ| and |Ψ| of each map. Before / after follow Noda's rules and refer to the direction of increasing ${rtEsc(xName)}; pairs whose |Ψ| is under 5 % of its maximum count as simultaneous. Asynchronous peaks are sensitive to noise and to baseline drift, so smooth and baseline-correct first, and check that a sequence repeats on a second series.</div>`;
  // the series itself, so the reader sees what was correlated
  Plotly.newPlot("rtCosSeries", R.Y.map((r, j) => ({ x: grid, y: r, mode: "lines", name: steps[j].key, line: { width: 1.3, color: `hsl(${Math.round(240 - 240 * j / Math.max(1, R.Y.length - 1))},70%,45%)` } })).concat([{ x: grid, y: mean, mode: "lines", name: "mean", line: { width: 1.4, color: "#111827", dash: "dash" } }]),
    { title: { text: "The series (each step averaged over its replicates)", font: { size: 14 } }, height: 280, margin: { l: 60, r: 10, t: 45, b: 50 }, xaxis: rtAxis(rtXLabel()), yaxis: rtAxis(rtYLabel()), legend: { font: { size: 10 } }, plot_bgcolor: "white", paper_bgcolor: "white" },
    { displaylogo: false, responsive: true });

  let csv = "step,series_value\n" + steps.map((s, j) => [csvq(s.key), R.orderBy === "file" ? j + 1 : s.val].join(",")).join("\n") + "\n";
  csv += "\nautopeak,phi_diag,direction\n" + peaks.map(q => [grid[q], auto[q], dir(q)].join(",")).join("\n") + "\n";
  csv += "\nnu1,nu2,phi,psi,order\n" + pairs.map(pr => [pr.a, pr.b, pr.phi, pr.psi, pr.o].join(",")).join("\n") + "\n";
  csv += "\nsynchronous (rows nu2, columns nu1)," + grid.join(",") + "\n" + grid.map((v, a) => [v].concat(Array.from(sync[a])).join(",")).join("\n") + "\n";
  csv += "\nasynchronous (rows nu2, columns nu1)," + grid.join(",") + "\n" + grid.map((v, b) => [v].concat(grid.map((_, a) => asyn[a][b])).join(",")).join("\n") + "\n";
  lastRamanTool = { kind: "2D-COS", csv,
    methods: `Generalised two-dimensional correlation analysis (Noda, 1993) was applied to ${steps.length} spectra ordered by ${xName}${R.orderBy === "file" ? " (load order)" : ""}, with replicates of each step averaged, on the ${grid[0].toFixed(0)}–${grid[p - 1].toFixed(0)} cm⁻¹ region (${p} points). Dynamic spectra were obtained by subtracting ${R.refMode === "first" ? "the first spectrum of the series" : R.refMode === "zero" ? "nothing (raw spectra were used)" : "the mean spectrum"}; the asynchronous spectrum was computed with the Hilbert–Noda transformation matrix (Noda, 2000), and the sequence of intensity changes was read with Noda's rules.`,
    refs: ["noda", "nodahilbert"] };
}
