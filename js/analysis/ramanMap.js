/* ═══════════════════════════════════════════════════════════
   RAMAN / SERS MAPS (🔬 Analysis → Raman / SERS map)
   Reads a map export with one spectrum per (x, y) position:
   • long format  — four columns X, Y, Raman shift, intensity (Renishaw WiRE
                    "#X #Y #Wave #Intensity", most "export as text" options)
   • wide format  — first row: the Raman shifts (after two empty or label
                    cells); every other row: x, y, then the intensities
                    (Horiba LabSpec, WITec and many others)
   Every pixel spectrum goes through the same processing as the plot, then
   one number per pixel is mapped: band height/area, a band ratio, the total
   intensity or the first principal-component score. The statistics include
   the relative standard deviation (RSD), the usual measure of SERS substrate
   uniformity. Click a pixel to see its spectrum.
═══════════════════════════════════════════════════════════ */

let rtMap = null;   // { name, xs, ys, wave, pixels: [{x, y, raw}], processed, values }

function parseRamanMap(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^[#;%]/.test(l) || /^#?\s*x\b/i.test(l));
  const nums = l => l.split(/[\t,; ]+/).filter(t => t !== "").map(Number);
  const rows = lines.map(l => ({ l, n: nums(l.replace(/^#/, "")) }));
  const data = rows.filter(r => r.n.length && r.n.every(Number.isFinite));
  // long format: 4 numeric columns and repeated (x, y)
  if (data.length > 10 && data.every(r => r.n.length === 4)) {
    const key = r => r.n[0] + "," + r.n[1], px = new Map();
    data.forEach(r => { const k = key(r); if (!px.has(k)) px.set(k, { x: r.n[0], y: r.n[1], w: [], v: [] }); const p = px.get(k); p.w.push(r.n[2]); p.v.push(r.n[3]); });
    if (px.size > 1) return [...px.values()].map(p => { const o = p.w.map((_, i) => i).sort((a, b) => p.w[a] - p.w[b]); return { x: p.x, y: p.y, wave: o.map(i => p.w[i]), raw: o.map(i => p.v[i]) }; });
  }
  // wide format: the line with the most numbers that is not a data row is the axis
  const first = rows.findIndex(r => r.l.split(/[\t,;]+/).filter(Boolean).length > 10);
  if (first >= 0) {
    const head = rows[first].l.split(/[\t,;]+/).map(t => t.trim()).filter(t => t !== "").map(Number).filter(Number.isFinite);
    const pix = rows.slice(first + 1).filter(r => r.n.length >= head.length + 2 && r.n.every(Number.isFinite)).map(r => ({ x: r.n[0], y: r.n[1], raw: r.n.slice(2, 2 + head.length) }));
    if (pix.length > 1) {
      const o = head.map((_, i) => i).sort((a, b) => head[a] - head[b]);
      return pix.map(p => ({ x: p.x, y: p.y, wave: o.map(i => head[i]), raw: o.map(i => p.raw[i]) }));
    }
  }
  return null;
}

function loadRamanMapFile(e) {
  const file = e.target.files && e.target.files[0]; e.target.value = "";
  if (!file) return;
  const r = new FileReader();
  const wdf = /\.wdf$/i.test(file.name);
  r.onload = () => {
    let pixels;
    if (wdf) {
      try {
        const w = parseWdf(r.result);
        pixels = w.spectra.filter(sp => sp.pos).map(sp => { const a = ascendingXY(sp.x, sp.y); return { x: sp.pos.x, y: sp.pos.y, wave: a.x, raw: a.y }; });
        if (pixels.length < 2) { alert("This .wdf file holds no map positions (it is a single spectrum or a series). Load it under ① Data Input instead."); return; }
      } catch (err) { alert("Could not read the .wdf file: " + (err.message || err)); return; }
    } else pixels = parseRamanMap(stripProvenance(String(r.result)));
    if (!pixels) { alert("This file does not look like a map export: expected four columns (X, Y, Raman shift, intensity) or a table of x, y and intensities under a row of Raman shifts."); return; }
    const xs = [...new Set(pixels.map(p => p.x))].sort((a, b) => a - b), ys = [...new Set(pixels.map(p => p.y))].sort((a, b) => a - b);
    rtMap = { name: file.name, xs, ys, pixels, processed: null };
    document.getElementById("rtMapInfo").textContent = `${file.name}: ${pixels.length} spectra, ${xs.length} × ${ys.length} positions, ${pixels[0].wave.length} points each (${pixels[0].wave[0].toFixed(0)}–${pixels[0].wave[pixels[0].wave.length - 1].toFixed(0)} cm⁻¹).`;
    rxTrack("raman-map-load");
    runRamanMap();
  };
  if (wdf) r.readAsArrayBuffer(file); else r.readAsText(file);
}

function runRamanMap() {
  if (!rtMap) { alert("Choose a map file first."); return; }
  rxTrack("raman-map");
  const M = rtMap, metric = document.getElementById("rtMapMetric").value, win = rtNum("rtMapWin", 15);
  const ra = rtBandRange(document.getElementById("rtMapBandA").value, win), rb = rtBandRange(document.getElementById("rtMapBandB").value, win);
  if ((metric === "height" || metric === "area" || metric === "ratio") && !ra) { alert("Type band A, e.g. 1004 or 990-1020."); return; }
  if (metric === "ratio" && !rb) { alert("Type band B for a ratio."); return; }
  // the same processing as the plot, for every pixel
  M.processed = M.pixels.map(p => { const r = processSpec({ x: p.wave, y: p.raw }); const o = r.xx.map((_, i) => i).sort((a, b) => r.xx[a] - r.xx[b]); return { x: o.map(i => r.xx[i]), y: o.map(i => r.yy[i]) }; });
  let values;
  if (metric === "total") values = M.processed.map(s => s.y.reduce((a, v) => a + v, 0));
  else if (metric === "pc1") {
    const { X } = rtCommonMatrix(M.processed.map((s, i) => ({ x: s.x, y: s.y, label: String(i) })), NaN, NaN);
    const res = pca(X, 1, "none"); values = res.scores.map(s => s[0]); M.pcLoading = res.loadings[0]; M.pcExplained = res.explained[0];
  } else {
    const bm = metric === "ratio" ? document.getElementById("rtMapRatioMetric").value : metric;
    values = M.processed.map(s => { const a = rtBandValue(s.x, s.y, ra, bm, true); return metric === "ratio" ? a / rtBandValue(s.x, s.y, rb, bm, true) : a; });
  }
  M.values = values;
  const fin = values.filter(Number.isFinite), n = fin.length, mean = fin.reduce((a, v) => a + v, 0) / n;
  const sd = Math.sqrt(fin.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, n - 1));
  const what = { height: `Height ${ra ? +ra[0].toFixed(0) + "–" + +ra[1].toFixed(0) : ""}`, area: `Area ${ra ? +ra[0].toFixed(0) + "–" + +ra[1].toFixed(0) : ""}`, ratio: `Ratio ${document.getElementById("rtMapBandA").value} / ${document.getElementById("rtMapBandB").value}`, total: "Total intensity", pc1: `PC1 score${M.pcExplained ? ` (${(100 * M.pcExplained).toFixed(1)} %)` : ""}` }[metric];
  M.what = what;
  // grid for the heat map
  const at = new Map(M.pixels.map((p, i) => [p.x + "," + p.y, i]));
  M.at = at;
  const z = M.ys.map(y => M.xs.map(x => { const i = at.get(x + "," + y); return i !== undefined && Number.isFinite(values[i]) ? values[i] : null; }));
  rtShowSection(`Map — ${what} · ${M.pixels.length} spectra`);
  // RSD needs a positive quantity; PCA scores are centred on zero by construction
  const rsd = metric !== "pc1" && Math.abs(mean) > 1e-9 * (sd || 1) ? 100 * sd / Math.abs(mean) : NaN;
  document.getElementById("rtBody").innerHTML = `<div class="fit-result" style="font-size:13px">Mean <b>${rtSig(mean)}</b> · SD ${rtSig(sd)} · <b>RSD ${Number.isFinite(rsd) ? rsd.toFixed(1) + " %" : "— (scores are centred on 0)"}</b> · min ${rtSig(Math.min(...fin))} · max ${rtSig(Math.max(...fin))} · ${n} pixels</div>
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">RSD = SD / mean of the mapped value over all pixels: the usual measure of SERS substrate uniformity (≲ 10–20 % is generally considered uniform). Each pixel spectrum is processed with the current despiking, baseline, smoothing and normalisation settings. Click a pixel to see its spectrum.</div>`;
  rtPlot("rtPlot", [{ type: "heatmap", x: M.xs, y: M.ys, z, colorscale: document.getElementById("rtMapColors").value, colorbar: { title: { text: what, side: "right" } }, hovertemplate: "x %{x}<br>y %{y}<br>%{z:.4g}<extra></extra>" }],
    { title: { text: `${rtEsc(M.name)} — ${what}`, font: { size: 15 } }, height: 520, xaxis: rtAxis("x (µm)", { constrain: "domain" }), yaxis: rtAxis("y (µm)", { scaleanchor: "x", constrain: "domain" }) });
  // the mean spectrum ± SD under the map until a pixel is clicked
  const { grid, X } = rtCommonMatrix(M.processed.map((s, i) => ({ x: s.x, y: s.y, label: String(i) })), NaN, NaN);
  const mspec = grid.map((_, j) => X.reduce((a, r) => a + r[j], 0) / X.length), sspec = grid.map((_, j) => Math.sqrt(X.reduce((a, r) => a + (r[j] - mspec[j]) ** 2, 0) / Math.max(1, X.length - 1)));
  const shapes = (ra && metric !== "total" && metric !== "pc1" ? [ra] : []).concat(metric === "ratio" && rb ? [rb] : []).map(r => ({ type: "rect", xref: "x", yref: "paper", x0: r[0], x1: r[1], y0: 0, y1: 1, fillcolor: "rgba(224,168,46,.18)", line: { width: 0 } }));
  const spec2 = [buildErrorBandTrace(grid, mspec, sspec, "#1f77b4", 0.2, "±SD"), { x: grid, y: mspec, mode: "lines", name: "Mean of all pixels ± SD", line: { color: "#1f77b4", width: 1.5 } }];
  if (metric === "pc1" && M.pcLoading) spec2.push({ x: grid, y: M.pcLoading, mode: "lines", name: "PC1 loading", yaxis: "y2", line: { color: "#9467bd", width: 1.2 } });
  const lay2 = { title: { text: "Mean spectrum (click a pixel to show its spectrum)", font: { size: 14 } }, height: 360, xaxis: rtAxis(rtXLabel()), yaxis: rtAxis(rtYLabel()), shapes };
  if (metric === "pc1") lay2.yaxis2 = rtAxis("Loading", { overlaying: "y", side: "right", mirror: false });
  rtPlot("rtPlot2", spec2, lay2);
  M.mean = { grid, mspec, sspec, shapes };
  const gd = document.getElementById("rtPlot");
  gd.on("plotly_click", ev => {
    const pt = ev && ev.points && ev.points[0]; if (!pt) return;
    const i = M.at.get(pt.x + "," + pt.y); if (i === undefined) return;
    const s = M.processed[i];
    Plotly.react("rtPlot2", [{ x: M.mean.grid, y: M.mean.mspec, mode: "lines", name: "Mean of all pixels", line: { color: "#94a3b8", width: 1.2 } }, { x: s.x, y: s.y, mode: "lines", name: `Pixel (${pt.x}, ${pt.y}) — ${rtSig(M.values[i])}`, line: { color: "#d62728", width: 1.5 } }],
      Object.assign({}, document.getElementById("rtPlot2").layout, { title: { text: `Spectrum at x = ${pt.x}, y = ${pt.y}`, font: { size: 14 } } }));
  });
  let csv = `map,${csvq(M.name)}\nvalue,${csvq(what)}\nmean,${mean}\nsd,${sd}\nrsd_percent,${rsd}\n\nx,y,value\n`;
  M.pixels.forEach((p, i) => { csv += [p.x, p.y, values[i]].join(",") + "\n"; });
  lastRamanTool = { kind: "Map", csv, methods: `A ${M.xs.length} × ${M.ys.length} Raman map (${M.pixels.length} spectra) was processed with the same settings and the ${what.toLowerCase()} was mapped; ${Number.isFinite(rsd) ? `its relative standard deviation over the map was ${rsd.toFixed(1)} %` : "scores are centred on zero"}.` };
}
