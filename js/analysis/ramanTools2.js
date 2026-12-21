/* ═══════════════════════════════════════════════════════════
   MORE RAMAN ANALYSIS TOOLS (🔬 Analysis panel)
   • Outliers      — Hotelling T² and Q residuals of a PCA model, 95 % limits
   • Clustering    — hierarchical (Ward / average / complete) dendrogram,
                     similarity heat map, clusters vs groups
   • Unmixing      — known components by non-negative least squares, or
                     unknown components by MCR-ALS
   • Band tracking — position / height / area / FWHM of one band vs a value
                     read from the group name, with calibration and LOD/LOQ
   • SERS EF       — analytical enhancement factor from a SERS and a
                     normal-Raman spectrum
   Each works on the spectra exactly as processed for the plot.
═══════════════════════════════════════════════════════════ */

// common grid: the first spectrum's points inside the range all spectra share
function rtCommonMatrix(list, lo, hi) {
  lo = Math.max(Number.isFinite(lo) ? lo : -Infinity, ...list.map(s => Math.min(...s.x)));
  hi = Math.min(Number.isFinite(hi) ? hi : Infinity, ...list.map(s => Math.max(...s.x)));
  const sorted = s => { const o = s.x.map((_, i) => i).sort((a, b) => s.x[a] - s.x[b]); return [o.map(i => s.x[i]), o.map(i => s.y[i])]; };
  const [x0] = sorted(list[0]);
  const grid = x0.filter(v => v >= lo && v <= hi);
  const X = list.map(s => { const [xs, ys] = sorted(s); return grid.map(g => interpolate(xs, ys, g)); });
  return { grid, X };
}

function rtCheckList(id, list) {
  const box = document.getElementById(id); if (!box) return;
  const was = new Set([...box.querySelectorAll('input:checked')].map(i => i.value));
  box.innerHTML = list.map(s => `<label class="toggle-item" style="font-size:12px;"><input type="checkbox" value="${s.gIdx}" ${was.has(String(s.gIdx)) ? "checked" : ""}>${rtEsc(s.label)}</label>`).join("") || '<span style="font-size:12px;color:var(--hint)">Load spectra first</span>';
}
function rtChecked(id) { return [...document.querySelectorAll('#' + id + ' input:checked')].map(i => i.value); }

function refreshRamanTools2() {
  const act = spectra.filter(s => s != null).map(s => ({ gIdx: s.gIdx, label: rtLabelOf(s) }));
  rtCheckList("rtUnmixComps", act);
  rtFillSelect("rtUnmixTarget", true);
  rtFillSelect("rtEfSers", false, 0);
  rtFillSelect("rtEfRef", false, 1);
}


/* ───────────────────────── OUTLIERS (T² / Q) ───────────────────────── */

let lastOutliers = null;

function runOutlierCheck() {
  rxTrack("raman-outliers");
  const list = rtProcessedSpectra();
  if (list.length < 4) { alert("Outlier detection needs at least 4 spectra."); return; }
  const { grid, X } = rtCommonMatrix(list, rtNum("rtOutLo", NaN), rtNum("rtOutHi", NaN));
  if (grid.length < 5) { alert("The spectra share too little of the chosen region."); return; }
  const A = Math.max(1, Math.min(list.length - 2, rtNum("rtOutA", 2) | 0));
  const conf = document.getElementById("rtOutConf").value === "0.99" ? 0.99 : 0.95;
  // leave-one-out avoids masking; above ~60 spectra the single model is used
  const d = list.length <= 60 ? pcaDiagnosticsLOO(X, A, conf) : pcaDiagnostics(X, A, conf);
  const rows = list.map((s, i) => ({ s, t2: d.T[i], q: d.Q[i], hiT: d.T[i] > d.tLim, hiQ: Number.isFinite(d.qLim) && d.Q[i] > d.qLim }));
  lastOutliers = rows;
  const flagged = rows.filter(r => r.hiT || r.hiQ);
  rtShowSection(`Outlier check — PCA with ${A} component${A === 1 ? "" : "s"} (${(100 * d.explained).toFixed(1)} % of the variance)`);
  const pctLim = Math.round(conf * 100);
  document.getElementById("rtBody").innerHTML = `
    <div class="fit-result" style="margin-bottom:8px;">${flagged.length ? `<b>${flagged.length} spectrum${flagged.length === 1 ? "" : "s"} outside the ${pctLim} % limits:</b> ${flagged.map(r => rtEsc(r.s.label)).join(", ")}
      <div style="margin-top:8px;"><button class="btn btn-outline btn-sm" onclick="moveOutliersToGroup()" title="Put the flagged spectra in a group called Outliers so they drop out of the other group averages (Ctrl+Z undoes it)">Move flagged to group “Outliers”</button></div>` : `No spectrum lies outside the ${pctLim} % limits.`}</div>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Spectrum</th><th>Group</th><th>T²</th><th>Q</th><th>Flag</th></tr></thead><tbody>
    ${rows.map(r => `<tr${r.hiT || r.hiQ ? ' style="background:rgba(220,38,38,.08)"' : ""}><td>${rtEsc(r.s.label)}</td><td>${rtEsc(r.s.group)}</td><td>${rtSig(r.t2)}</td><td>${rtSig(r.q)}</td><td>${[r.hiT ? "T² high" : "", r.hiQ ? "Q high" : ""].filter(Boolean).join(", ") || "—"}</td></tr>`).join("")}
    </tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">T² (Hotelling) is how far a spectrum lies from the centre <i>inside</i> the PCA model — an unusually strong but normal-looking spectrum. Q is what the model cannot explain — a spectrum with a feature the others do not have (a cosmic ray, burn mark, substrate band, contamination). ${d.loo ? "Each spectrum is judged against a PCA model built without it (leave-one-out), so a single strong outlier cannot hide inside the model." : "One PCA model of all spectra (more than 60 spectra)."} Limits: T² from the F distribution, Q by Jackson–Mudholkar. Check a flagged spectrum before removing it.</div>`;
  const groups = [...new Set(list.map(s => s.group))], traces = [];
  groups.forEach((g, gi) => {
    const rs = rows.filter(r => r.s.group === g);
    traces.push({ x: rs.map(r => r.t2), y: rs.map(r => r.q), mode: "markers+text", name: g, text: rs.map(r => r.hiT || r.hiQ ? r.s.label : ""), textposition: "top center", textfont: { size: 10 },
      marker: { size: 10, color: GROUP_COLORS[gi % GROUP_COLORS.length], symbol: rs.map(r => r.hiT || r.hiQ ? "x" : "circle"), line: { width: 1, color: "#fff" } },
      hovertext: rs.map(r => r.s.label), hovertemplate: "%{hovertext}<br>T² %{x:.3g}<br>Q %{y:.3g}<extra></extra>" });
  });
  const tMax = Math.max(d.tLim, ...d.T) * 1.15, qMax = Math.max(Number.isFinite(d.qLim) ? d.qLim : 0, ...d.Q) * 1.15;
  rtPlot("rtPlot", traces, { title: { text: "Influence plot: T² vs Q", font: { size: 15 } },
    xaxis: rtAxis("Hotelling T²", { range: [0, tMax] }), yaxis: rtAxis("Q residual", { range: [0, qMax] }),
    shapes: [{ type: "line", x0: d.tLim, x1: d.tLim, y0: 0, y1: qMax, line: { color: "#d62728", dash: "dash", width: 1.5 } }].concat(Number.isFinite(d.qLim) ? [{ type: "line", x0: 0, x1: tMax, y0: d.qLim, y1: d.qLim, line: { color: "#d62728", dash: "dash", width: 1.5 } }] : []),
    annotations: [{ x: d.tLim, y: qMax, text: `T² ${pctLim} %`, showarrow: false, xanchor: "left", yanchor: "top", font: { size: 11, color: "#d62728" } }].concat(Number.isFinite(d.qLim) ? [{ x: tMax, y: d.qLim, text: `Q ${pctLim} %`, showarrow: false, xanchor: "right", yanchor: "bottom", font: { size: 11, color: "#d62728" } }] : []) });
  let csv = `components,${A}\nT2_limit,${d.tLim}\nQ_limit,${d.qLim}\n\nspectrum,group,T2,Q,T2_high,Q_high\n`;
  rows.forEach(r => { csv += [csvq(r.s.label), csvq(r.s.group), r.t2, r.q, r.hiT, r.hiQ].join(",") + "\n"; });
  lastRamanTool = { kind: "Outliers", csv, methods: `Outlying spectra were screened with ${d.loo ? "leave-one-out " : ""}${A}-component PCA models using Hotelling's T² and Q residuals at ${pctLim} % confidence (Jackson & Mudholkar, 1979); ${flagged.length ? `${flagged.length} spectrum${flagged.length === 1 ? " was" : "s were"} flagged` : "none was flagged"}.`, refs: ["jackson"] };
}

function moveOutliersToGroup() {
  if (!lastOutliers) return;
  let n = 0;
  lastOutliers.forEach(r => { if (!(r.hiT || r.hiQ)) return; const box = document.getElementById("group" + r.s.gIdx); if (box) { box.value = "Outliers"; n++; } });
  rxNotify(`${n} spectrum${n === 1 ? "" : "s"} moved to group “Outliers” — press Plot (Ctrl+Z undoes it).`);
}


/* ───────────────────────── HIERARCHICAL CLUSTERING ───────────────────────── */

function runClustering() {
  rxTrack("raman-hca");
  const list = rtProcessedSpectra();
  if (list.length < 3) { alert("Clustering needs at least 3 spectra."); return; }
  const { grid, X } = rtCommonMatrix(list, rtNum("rtHcaLo", NaN), rtNum("rtHcaHi", NaN));
  const metric = document.getElementById("rtHcaDist").value, method = document.getElementById("rtHcaMethod").value;
  const n = X.length, k = Math.max(1, Math.min(n, rtNum("rtHcaK", 2) | 0));
  const mean = r => r.reduce((a, v) => a + v, 0) / r.length;
  const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb || 1); };
  const R = X.map(a => X.map(b => corr(a, b)));
  const D = metric === "corr" ? R.map(r => r.map(v => Math.max(0, 1 - v))) : X.map(a => X.map(b => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0))));
  const merges = hclust(D, method), order = hclustLeaves(merges, n), cl = hclustCut(merges, n, k);
  // dendrogram coordinates: leaf i at position of its order index
  const pos = {}; order.forEach((leaf, i) => { pos[leaf] = i; });
  const height = {}; for (let i = 0; i < n; i++) height[i] = 0;
  const lx = [], ly = [];
  merges.forEach((m, s) => {
    const xa = pos[m.a], xb = pos[m.b], ha = height[m.a], hb = height[m.b];
    lx.push(xa, xa, xb, xb, null); ly.push(ha, m.h, m.h, hb, null);
    pos[n + s] = (xa + xb) / 2; height[n + s] = m.h;
  });
  const groups = [...new Set(list.map(s => s.group))];
  const traces = [{ x: lx, y: ly, mode: "lines", line: { color: "#475569", width: 1.4 }, hoverinfo: "skip", showlegend: false }];
  groups.forEach((g, gi) => { const idx = order.map((leaf, i) => [leaf, i]).filter(([leaf]) => list[leaf].group === g);
    traces.push({ x: idx.map(([, i]) => i), y: idx.map(() => 0), mode: "markers", name: g, marker: { size: 10, color: GROUP_COLORS[gi % GROUP_COLORS.length], symbol: "square" }, text: idx.map(([leaf]) => `${list[leaf].label} → cluster ${cl[leaf]}`), hovertemplate: "%{text}<extra></extra>" }); });
  // the cut line
  const hs = merges.map(m => m.h).sort((a, b) => a - b), cutH = k > 1 && k <= n ? (hs[n - k - 1] + hs[n - k]) / 2 : null;
  rtShowSection(`Hierarchical clustering — ${method === "ward" ? "Ward" : method} linkage, ${metric === "corr" ? "correlation" : "Euclidean"} distance`);
  rtPlot("rtPlot", traces, { title: { text: "Dendrogram", font: { size: 15 } }, height: 460,
    xaxis: rtAxis("", { tickvals: order.map((_, i) => i), ticktext: order.map(l => list[l].label.length > 18 ? list[l].label.slice(0, 17) + "…" : list[l].label), tickangle: -60, tickfont: { size: 10 } }),
    yaxis: rtAxis(metric === "corr" ? "Distance (1 − r)" : "Distance"), margin: { l: 70, r: 20, t: 50, b: 130 },
    shapes: cutH !== null ? [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: cutH, y1: cutH, line: { color: "#d62728", dash: "dash" } }] : [] });
  rtPlot("rtPlot2", [{ type: "heatmap", z: order.map(i => order.map(j => R[i][j])), x: order.map(l => list[l].label), y: order.map(l => list[l].label), colorscale: "RdBu", reversescale: true, zmin: Math.min(...R.flat()), zmax: 1, colorbar: { title: { text: "r" } } }],
    { title: { text: "Spectral similarity (correlation), in dendrogram order", font: { size: 15 } }, height: 460, xaxis: { tickangle: -60, tickfont: { size: 9 } }, yaxis: { autorange: "reversed", tickfont: { size: 9 } }, margin: { l: 120, r: 20, t: 50, b: 120 } });
  // clusters × groups table
  const ks = [...new Set(cl)].sort((a, b) => a - b);
  document.getElementById("rtBody").innerHTML = `<div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Cluster</th>${groups.map(g => `<th>${rtEsc(g)}</th>`).join("")}<th>Spectra</th></tr></thead><tbody>
    ${ks.map(c => `<tr><td><b>${c}</b></td>${groups.map(g => `<td>${list.filter((s, i) => cl[i] === c && s.group === g).length}</td>`).join("")}<td style="font-size:11px;color:var(--muted)">${list.filter((s, i) => cl[i] === c).map(s => rtEsc(s.label)).join(", ")}</td></tr>`).join("")}
    </tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Cut into ${k} cluster${k === 1 ? "" : "s"} (red dashed line). Spectra joined lower in the tree are more alike. If each cluster holds one group, the groups are spectrally distinct.</div>`;
  let csv = "spectrum,group,cluster,leaf_order\n"; list.forEach((s, i) => { csv += [csvq(s.label), csvq(s.group), cl[i], order.indexOf(i) + 1].join(",") + "\n"; });
  csv += "\nmerge,a,b,height,size\n"; merges.forEach((m, s) => { csv += [n + s, m.a, m.b, m.h, m.size].join(",") + "\n"; });
  lastRamanTool = { kind: "Clustering", csv, methods: `Hierarchical cluster analysis used ${method === "ward" ? "Ward's minimum-variance" : method} linkage on ${metric === "corr" ? "correlation (1 − r)" : "Euclidean"} distances between ${n} processed spectra.`, refs: method === "ward" ? ["ward"] : [] };
}


/* ───────────────────────── UNMIXING (NNLS / MCR-ALS) ───────────────────────── */

function runUnmixing() {
  rxTrack("raman-unmixing");
  const mode = document.getElementById("rtUnmixMode").value;
  if (mode === "mcr") return runMcr();
  const compIds = rtChecked("rtUnmixComps");
  if (compIds.length < 1) { alert("Tick the spectra of the pure components (references) first."); return; }
  const all = rtProcessedSpectra(), comps = compIds.map(id => all.find(s => String(s.gIdx) === id)).filter(Boolean);
  const tv = document.getElementById("rtUnmixTarget").value;
  const targets = tv === "batch" ? all.filter(s => !compIds.includes(String(s.gIdx))) : [rtResolveSpectrum(tv)].filter(Boolean);
  if (!targets.length) { alert("Choose the mixture spectrum (or every other file)."); return; }
  const offset = document.getElementById("rtUnmixOffset").checked;
  const results = targets.map(t => {
    const ord = t.x.map((_, i) => i).sort((a, b) => t.x[a] - t.x[b]);
    let x = ord.map(i => t.x[i]), y = ord.map(i => t.y[i]);
    const lo = Math.max(...comps.map(c => Math.min(...c.x))), hi = Math.min(...comps.map(c => Math.max(...c.x)));
    const keep = x.map((v, i) => v >= lo && v <= hi ? i : -1).filter(i => i >= 0); x = keep.map(i => x[i]); y = keep.map(i => y[i]);
    const cols = comps.map(c => { const o = c.x.map((_, i) => i).sort((a, b) => c.x[a] - c.x[b]); const cx = o.map(i => c.x[i]), cy = o.map(i => c.y[i]); return x.map(v => interpolate(cx, cy, v)); });
    if (offset) { cols.push(x.map(() => 1)); cols.push(x.map(() => -1)); }
    const r = nnls(cols, y);
    const coef = r.x.slice(0, comps.length), off = offset ? r.x[comps.length] - r.x[comps.length + 1] : 0;
    const fit = x.map((_, i) => cols.slice(0, comps.length).reduce((s, c, j) => s + coef[j] * c[i], 0) + off);
    const ybar = y.reduce((a, v) => a + v, 0) / y.length, tot = y.reduce((a, v) => a + (v - ybar) ** 2, 0);
    const sum = coef.reduce((a, v) => a + v, 0) || 1;
    return { t, x, y, fit, coef, frac: coef.map(c => 100 * c / sum), off, r2: tot ? 1 - r.rss / tot : NaN, contrib: cols.slice(0, comps.length).map((c, j) => c.map(v => v * coef[j])) };
  });
  rtShowSection(`Unmixing — ${comps.length} known component${comps.length === 1 ? "" : "s"} (non-negative least squares)`);
  document.getElementById("rtBody").innerHTML = `<div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Mixture</th>${comps.map(c => `<th>${rtEsc(c.label)}<br><span style="font-weight:400">coef · %</span></th>`).join("")}${offset ? "<th>Offset</th>" : ""}<th>R²</th></tr></thead><tbody>
    ${results.map(r => `<tr><td>${rtEsc(r.t.label)}</td>${r.coef.map((c, j) => `<td>${rtSig(c)} · <b>${r.frac[j].toFixed(1)} %</b></td>`).join("")}${offset ? `<td>${rtSig(r.off)}</td>` : ""}<td>${r.r2.toFixed(4)}</td></tr>`).join("")}
    </tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Each mixture is modelled as Σ cⱼ·(reference j)${offset ? " + offset" : ""} with every cⱼ ≥ 0. A coefficient is the amount of that reference spectrum in the mixture; % is its share of the sum. They are amounts of <i>spectra</i>: converting to concentrations needs the references at known concentrations and the same measurement settings.</div>`;
  const r0 = results[0], pal = ["#2ca02c", "#ff7f0e", "#9467bd", "#17becf", "#8c564b", "#e377c2", "#bcbd22"];
  const tr = [{ x: r0.x, y: r0.y, mode: "lines", name: r0.t.label, line: { color: "#334155", width: 1.4 } }, { x: r0.x, y: r0.fit, mode: "lines", name: `Fit (R²=${r0.r2.toFixed(4)})`, line: { color: "#d62728", width: 2, dash: "dash" } }];
  r0.contrib.forEach((c, j) => tr.push({ x: r0.x, y: c, mode: "lines", name: `${comps[j].label} × ${rtSig(r0.coef[j])}`, line: { color: pal[j % pal.length], width: 1.2 }, fill: "tozeroy", fillcolor: hexToRgba(pal[j % pal.length], 0.12) }));
  tr.push({ x: r0.x, y: r0.y.map((v, i) => v - r0.fit[i]), mode: "lines", name: "Residual", line: { color: "#64748b", width: 1 }, yaxis: "y2", showlegend: false });
  rtPlot("rtPlot", tr, { title: { text: `Unmixing — ${rtEsc(r0.t.label)}${results.length > 1 ? ` (first of ${results.length})` : ""}`, font: { size: 15 } }, height: 520,
    xaxis: rtAxis(rtXLabel(), { anchor: "y2" }), yaxis: rtAxis(rtYLabel(), { domain: [0.26, 1] }), yaxis2: rtAxis("Residual", { domain: [0, 0.2], zeroline: true, zerolinecolor: "#cbd5e1" }) });
  let csv = "mixture," + comps.map(c => csvq(c.label) + "_coef," + csvq(c.label) + "_percent").join(",") + (offset ? ",offset" : "") + ",R2\n";
  results.forEach(r => { csv += [csvq(r.t.label)].concat(r.coef.flatMap((c, j) => [c, r.frac[j]])).concat(offset ? [r.off] : []).concat([r.r2]).join(",") + "\n"; });
  lastRamanTool = { kind: "Unmixing", csv, methods: `Mixture spectra were decomposed into ${comps.length} reference spectra (${comps.map(c => c.label).join(", ")}) by non-negative least squares (Lawson & Hanson, 1974)${offset ? " with a free constant offset" : ""}.`, refs: ["nnls"] };
}

function runMcr() {
  const list = rtProcessedSpectra();
  const k = Math.max(1, Math.min(8, rtNum("rtUnmixK", 2) | 0));
  if (list.length < k) { alert(`MCR-ALS with ${k} components needs at least ${k} spectra.`); return; }
  const { grid, X } = rtCommonMatrix(list, NaN, NaN);
  const neg = X.flat().some(v => v < 0);
  const Xp = neg ? X.map(r => r.map(v => Math.max(0, v))) : X;
  const res = mcrAls(Xp, k);
  rtShowSection(`MCR-ALS — ${k} resolved component${k === 1 ? "" : "s"} · lack of fit ${res.lof.toFixed(2)} %`);
  const pal = ["#1f77b4", "#d62728", "#2ca02c", "#ff7f0e", "#9467bd", "#8c564b", "#e377c2", "#17becf"];
  rtPlot("rtPlot", res.S.map((s, j) => ({ x: grid, y: s, mode: "lines", name: `Component ${j + 1}`, line: { color: pal[j % pal.length], width: 1.6 } })),
    { title: { text: "Resolved component spectra (each scaled to maximum 1)", font: { size: 15 } }, xaxis: rtAxis(rtXLabel()), yaxis: rtAxis("Relative intensity") });
  const totals = res.C.map(c => c.reduce((a, v) => a + v, 0) || 1);
  rtPlot("rtPlot2", res.S.map((_, j) => ({ type: "bar", x: list.map(s => s.label), y: res.C.map((c, i) => 100 * c[j] / totals[i]), name: `Component ${j + 1}`, marker: { color: pal[j % pal.length] } })),
    { title: { text: "Share of each component in every spectrum (%)", font: { size: 15 } }, barmode: "stack", height: 400, xaxis: { tickangle: -45, tickfont: { size: 10 } }, yaxis: rtAxis("%", { range: [0, 100] }), margin: { l: 70, r: 20, t: 50, b: 120 } });
  document.getElementById("rtBody").innerHTML = `<div style="font-size:12px;">${list.length} spectra resolved into ${k} non-negative components without any reference spectra. Lack of fit <b>${res.lof.toFixed(2)} %</b> (the part of the data the model leaves unexplained; a few % or less is good).${neg ? " Negative intensities (from baseline correction) were set to zero for MCR." : ""}</div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">MCR finds component spectra and amounts that are both non-negative. Compare the component spectra with references to name them; try different numbers of components and keep the smallest that gives a low lack of fit and physically sensible spectra.</div>`;
  let csv = "spectrum,group," + res.S.map((_, j) => `component${j + 1}`).join(",") + "\n";
  list.forEach((s, i) => { csv += [csvq(s.label), csvq(s.group)].concat(res.C[i]).join(",") + "\n"; });
  csv += "\nx," + res.S.map((_, j) => `component${j + 1}_spectrum`).join(",") + "\n"; grid.forEach((g, q) => { csv += [g].concat(res.S.map(s => s[q])).join(",") + "\n"; });
  lastRamanTool = { kind: "MCR", csv, methods: `The spectra were resolved into ${k} components by multivariate curve resolution–alternating least squares (MCR-ALS) with non-negativity of spectra and amounts (lack of fit ${res.lof.toFixed(2)} %).`, refs: ["mcr"] };
}


/* ───────────────────────── BAND TRACKING ───────────────────────── */

let lastTrack = null;
const TRACK_LABEL = { position: "Band position", height: "Band height", area: "Band area", fwhm: "Band FWHM" };

function runBandTracking() {
  rxTrack("raman-band-tracking");
  const list = rtProcessedSpectra();
  if (!list.length) { alert("Load spectra first."); return; }
  let lo = rtNum("rtTrkLo", 990), hi = rtNum("rtTrkHi", 1020); if (lo > hi) [lo, hi] = [hi, lo];
  const opts = { lo, hi, type: "peak", method: "parabola", halfWidth: rtNum("rtTrkHW", 0) };
  const order = [], buckets = {};
  list.forEach(s => {
    const ix = s.x.map((_, i) => i).sort((a, b) => s.x[a] - s.x[b]), x = ix.map(i => s.x[i]), y = ix.map(i => s.y[i]);
    const r = findResonance(x, y, opts), sh = r ? resonanceShape(x, y, opts, r.pos, r.value) : {};
    const v = { name: s.label, position: r ? r.pos : NaN, height: sh.depth, area: rtBandValue(x, y, [lo, hi], "area", true), fwhm: sh.fwhm };
    if (!buckets[s.group]) { buckets[s.group] = []; order.push(s.group); } buckets[s.group].push(v);
  });
  const prev = lastTrack ? Object.fromEntries(lastTrack.rows.map(r => [r.key, r])) : {};
  const rows = order.map(g => {
    const m = {}; Object.keys(TRACK_LABEL).forEach(k => { m[k] = metricStats(buckets[g].map(v => v[k])); });
    return { key: g, label: g, reps: buckets[g], m, conc: prev[g] ? prev[g].conc : concentrationFromName(g), use: prev[g] ? prev[g].use : true };
  }).sort((a, b) => (a.conc === null) - (b.conc === null) || (a.conc ?? 0) - (b.conc ?? 0));
  lastTrack = { rows, lo, hi };
  renderBandTracking();
}

function renderBandTracking() {
  const T = lastTrack; if (!T) return;
  const metric = document.getElementById("rtTrkMetric").value, model = document.getElementById("rtTrkFit").value, errKind = document.getElementById("rtTrkErr").value;
  const unit = (document.getElementById("rtTrkUnit").value || "").trim(), xName = (document.getElementById("rtTrkXName").value || "").trim() || "Concentration";
  rtShowSection(`Band tracking — ${TRACK_LABEL[metric]} in ${T.lo}–${T.hi} vs ${xName.toLowerCase()}`);
  const f = v => Number.isFinite(v) ? (+v.toFixed(3)).toString() : "—";
  const pts = T.rows.filter(r => r.use && r.conc !== null && Number.isFinite(r.conc) && Number.isFinite(r.m[metric].mean)).map(r => ({ x: r.conc, y: r.m[metric].mean, err: errKind === "sem" ? r.m[metric].sem : r.m[metric].sd, label: r.label, n: r.m[metric].n })).sort((a, b) => a.x - b.x);
  const traces = [{ x: pts.map(p => p.x), y: pts.map(p => p.y), mode: "markers", name: TRACK_LABEL[metric], marker: { size: 9, color: "#1f77b4" }, error_y: { type: "data", array: pts.map(p => p.err), visible: true, thickness: 1.5, width: 5, color: "#1f77b4" }, text: pts.map(p => `${p.label} (n=${p.n})`), hovertemplate: "%{text}<br>%{x}<br>%{y:.4g} ± %{error_y.array:.3g}<extra></extra>" }];
  let fitHtml = "", fitCsv = "";
  T.fit = null;
  if (model !== "none" && pts.length >= 3) {
    const sig = pts.map(p => p.err), fit = fitModel(pts.map(p => p.x), pts.map(p => p.y), model, 2, sig.every(v => v > 0) ? sig : null);
    if (fit) {
      T.fit = fit;
      const lo = Math.min(...pts.map(p => p.x)), hi = Math.max(...pts.map(p => p.x)), fx = []; for (let k = 0; k <= 200; k++) fx.push(lo + (hi - lo) * k / 200);
      traces.push({ x: fx, y: fx.map(fit.predict), mode: "lines", name: `${fit.label} fit (R²=${fit.r2.toFixed(4)})`, line: { color: "#d62728", dash: "dash", width: 2 } });
      let extra = "";
      if (model === "linear") {
        const slope = fit.values[1]; extra += `<tr><td>Sensitivity (slope)</td><td><b>${fmtWithErr(slope, fit.errors[1])}</b> per ${unit || "unit"}</td></tr>`;
        const blank = T.rows.find(r => r.conc === 0), bm = blank && blank.m[metric];
        if (bm && bm.n >= 2 && slope) extra += `<tr><td>LOD / LOQ (3σ / 10σ of the blank)</td><td><b>${fmtNum(3 * bm.sd / Math.abs(slope))}</b> / <b>${fmtNum(10 * bm.sd / Math.abs(slope))}</b> ${unit}</td></tr>`;
        if (fit.n > 2 && slope) { const sr = Math.sqrt(fit.ssRes / (fit.n - 2)); extra += `<tr><td>LOD / LOQ from calibration residuals (ICH Q2)</td><td>${fmtNum(3.3 * sr / Math.abs(slope))} / ${fmtNum(10 * sr / Math.abs(slope))} ${unit}</td></tr>`; }
      }
      fitHtml = `<div class="fit-result"><b>${fit.label} fit</b><div style="font-size:13px;color:#475569;margin-top:4px;">${fit.eqText}</div><table>${extra}${fit.names.map((nm, j) => `<tr><td>${nm}</td><td>${fmtWithErr(fit.values[j], fit.errors[j])}</td></tr>`).join("")}<tr><td>R²</td><td>${fit.r2.toFixed(5)}</td></tr></table></div>`;
      fitCsv = `\nfit,${csvq(fit.label)}\n` + fit.names.map((nm, j) => `${csvq(nm)},${fit.values[j]},${fit.errors[j]}`).join("\n") + `\nR2,${fit.r2}\n`;
    }
  }
  document.getElementById("rtBody").innerHTML = `<div style="font-size:12px;color:var(--muted);margin-bottom:6px;">The ${xName.toLowerCase()} is read from each group name (e.g. "0", "2.5 mM", "60 min"); edit any value or untick a row. Position: parabola vertex at the band top; height and FWHM: above the window edges; area: above a straight line joining the window ends.</div>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Use</th><th>Group</th><th>${rtEsc(xName)}</th><th>n</th><th>Position</th><th>Height</th><th>Area</th><th>FWHM</th></tr></thead><tbody>
    ${T.rows.map((r, i) => `<tr><td><input type="checkbox" ${r.use ? "checked" : ""} onchange="lastTrack.rows[${i}].use=this.checked;renderBandTracking()"></td><td>${rtEsc(r.label)}</td>
      <td><input type="number" step="any" value="${r.conc ?? ""}" placeholder="enter" style="width:80px" onchange="lastTrack.rows[${i}].conc=this.value===''?null:Number(this.value);renderBandTracking()"></td><td>${r.reps.length}</td>
      ${["position", "height", "area", "fwhm"].map(k => `<td${k === metric ? ' style="font-weight:700"' : ""}>${f(r.m[k].mean)} ± ${f(errKind === "sem" ? r.m[k].sem : r.m[k].sd)}</td>`).join("")}</tr>`).join("")}
    </tbody></table></div>${fitHtml}`;
  rtPlot("rtPlot", traces, { title: { text: `${TRACK_LABEL[metric]} vs ${xName.toLowerCase()}`, font: { size: 15 } }, xaxis: rtAxis(`${xName}${unit ? " (" + unit + ")" : ""}`), yaxis: rtAxis(TRACK_LABEL[metric] + (metric === "position" || metric === "fwhm" ? " (cm⁻¹)" : "")) });
  let csv = `group,${csvq(xName)},n,position_mean,position_sd,height_mean,height_sd,area_mean,area_sd,fwhm_mean,fwhm_sd\n`;
  T.rows.forEach(r => { csv += [csvq(r.label), r.conc ?? "", r.reps.length].concat(["position", "height", "area", "fwhm"].flatMap(k => [r.m[k].mean, r.m[k].sd])).join(",") + "\n"; });
  lastRamanTool = { kind: "BandTracking", csv: csv + fitCsv, methods: `The ${TRACK_LABEL[metric].toLowerCase()} in the ${T.lo}–${T.hi} cm⁻¹ window was measured in every spectrum and averaged per group (mean ± ${errKind === "sem" ? "SEM" : "SD"})${T.fit ? ` and fitted against ${xName.toLowerCase()} with a ${T.fit.label.toLowerCase()} model (R² = ${T.fit.r2.toFixed(4)})` : ""}.`, refs: T.fit && model === "linear" ? ["ich"] : [] };
}


/* ───────────────────────── SERS ENHANCEMENT FACTOR ───────────────────────── */

function runSersEF() {
  rxTrack("raman-sers-ef");
  const S = rtResolveSpectrum(document.getElementById("rtEfSers").value), R = rtResolveSpectrum(document.getElementById("rtEfRef").value);
  if (!S || !R) { alert("Choose the SERS spectrum and the normal-Raman reference spectrum."); return; }
  const range = rtBandRange(document.getElementById("rtEfBand").value, rtNum("rtEfWin", 15));
  if (!range) { alert("Type the band, e.g. 1075 or 1060-1090."); return; }
  const metric = document.getElementById("rtEfMetric").value;
  const val = sp => { const o = sp.x.map((_, i) => i).sort((a, b) => sp.x[a] - sp.x[b]); return rtBandValue(o.map(i => sp.x[i]), o.map(i => sp.y[i]), range, metric, true); };
  const Is = val(S), Ir = val(R);
  const cS = rtNum("rtEfCs", NaN), cR = rtNum("rtEfCr", NaN);
  if (!(cS > 0) || !(cR > 0)) { alert("Enter both concentrations (same unit), e.g. SERS 1e-6 and reference 1 (mol/L)."); return; }
  const ps = rtNum("rtEfPs", 1) * rtNum("rtEfTs", 1), pr = rtNum("rtEfPr", 1) * rtNum("rtEfTr", 1);
  const EF = (Is / (cS * ps)) / (Ir / (cR * pr));
  // relative uncertainty from the group SDs at the band maximum, if the inputs are averages
  const relSd = sp => { if (!sp.sd) return 0; const o = sp.x.map((_, i) => i).filter(i => sp.x[i] >= range[0] && sp.x[i] <= range[1]); let m = o[0]; o.forEach(i => { if (sp.y[i] > sp.y[m]) m = i; }); return m === undefined || !sp.y[m] ? 0 : sp.sd[m] / Math.abs(sp.y[m]); };
  const rel = Math.sqrt(relSd(S) ** 2 + relSd(R) ** 2), efErr = rel ? EF * rel : NaN;
  rtShowSection(`SERS enhancement factor — band ${+range[0].toFixed(1)}–${+range[1].toFixed(1)} cm⁻¹`);
  document.getElementById("rtBody").innerHTML = `<div class="fit-result" style="font-size:14px;">Analytical enhancement factor <b>EF = ${EF.toExponential(2)}</b>${Number.isFinite(efErr) ? ` ± ${efErr.toExponential(1)}` : ""} &nbsp;(log₁₀ EF = ${Math.log10(EF).toFixed(2)})</div>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th></th><th>Spectrum</th><th>Band ${metric}</th><th>Concentration</th><th>Power × time</th></tr></thead><tbody>
    <tr><td>SERS</td><td>${rtEsc(S.label)}</td><td>${rtSig(Is)}</td><td>${rtSig(cS)}</td><td>${rtSig(ps)}</td></tr>
    <tr><td>Normal Raman</td><td>${rtEsc(R.label)}</td><td>${rtSig(Ir)}</td><td>${rtSig(cR)}</td><td>${rtSig(pr)}</td></tr></tbody></table></div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">EF = (I<sub>SERS</sub> / c<sub>SERS</sub>) / (I<sub>RS</sub> / c<sub>RS</sub>), each intensity divided by laser power × integration time (Le Ru et al., 2007). Measure both spectra with the same instrument, objective and band; the band ${metric} is taken above a straight line joining the window ends. ± from the group SDs at the band, when the inputs are group averages.</div>`;
  rtPlot("rtPlot", [{ x: S.x, y: S.y, mode: "lines", name: `SERS: ${S.label}`, line: { color: "#d62728", width: 1.4 } }, { x: R.x, y: R.y, mode: "lines", name: `Normal Raman: ${R.label}`, line: { color: "#1f77b4", width: 1.4 }, yaxis: "y2" }],
    { title: { text: "SERS and normal-Raman spectra", font: { size: 15 } }, xaxis: rtAxis(rtXLabel()), yaxis: rtAxis("SERS intensity", { titlefont: { color: "#d62728" } }), yaxis2: rtAxis("Raman intensity", { overlaying: "y", side: "right", mirror: false }),
      shapes: [{ type: "rect", xref: "x", yref: "paper", x0: range[0], x1: range[1], y0: 0, y1: 1, fillcolor: "rgba(224,168,46,.18)", line: { width: 0 } }], margin: { l: 80, r: 80, t: 50, b: 65 } });
  const csv = `band_from,${range[0]}\nband_to,${range[1]}\nmetric,${metric}\nI_SERS,${Is}\nI_RS,${Ir}\nc_SERS,${cS}\nc_RS,${cR}\npower_time_SERS,${ps}\npower_time_RS,${pr}\nEF,${EF}\nEF_sd,${Number.isFinite(efErr) ? efErr : ""}\n`;
  lastRamanTool = { kind: "SERS_EF", csv, methods: `The analytical SERS enhancement factor, EF = (I_SERS/c_SERS)/(I_RS/c_RS) with intensities normalised to laser power and integration time (Le Ru et al., 2007), was ${EF.toExponential(2)} for the ${+range[0].toFixed(0)}–${+range[1].toFixed(0)} cm⁻¹ band.`, refs: ["leru"] };
}
