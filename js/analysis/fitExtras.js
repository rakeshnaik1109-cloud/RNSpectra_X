/* ═══════════════════════════════════════════════════════════
   FIT EXTRAS (XY mode)
   • confidence and prediction bands of a fitted curve
   • residual plots with the Durbin–Watson statistic
   • model comparison: AICc, BIC, Akaike weights, nested F-tests
   • global fitting: one model across several datasets with shared parameters
   • calibration: unknowns from a calibration curve (inverse prediction) and
     standard addition, both with confidence intervals
═══════════════════════════════════════════════════════════ */

// Two-sided Student t quantile: the t with P(|T| > t) = 1 − level.
function tQuantile(level, df) {
  if (!(df > 0)) return NaN;
  const alpha = 1 - level;
  let lo = 0, hi = 1;
  while (tTwoSidedP(hi, df) > alpha && hi < 1e6) hi *= 2;
  for (let i = 0; i < 100; i++) { const mid = (lo + hi) / 2; if (tTwoSidedP(mid, df) > alpha) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// Half-widths of the confidence band (of the mean curve) and of the
// prediction band (of a new measurement) at each x, by the delta method:
// var ŷ(x) = gᵀ C g with g = ∂f/∂p.
function fitBandHalfWidths(fit, xs, level) {
  if (!fit || !fit.cov || !fit.f || !(fit.dof > 0)) return null;
  const t = tQuantile(level, fit.dof), C = fit.cov, p = fit.values;
  // variance of a new point: the residual variance (unweighted), or the mean
  // σ² scaled by the reduced χ² (weighted fits)
  const s2new = fit.weighted ? fit.chi2red * fit.w.reduce((a, wi) => a + 1 / wi, 0) / fit.w.length : fit.ssRes / fit.dof;
  const J = fitJacobian(fit.f, xs, p);
  const conf = [], pred = [];
  J.forEach(g => {
    let v = 0;
    for (let i = 0; i < g.length; i++) for (let j = 0; j < g.length; j++) v += g[i] * C[i][j] * g[j];
    v = Math.max(0, v);
    conf.push(Number.isFinite(v) ? t * Math.sqrt(v) : NaN);
    pred.push(Number.isFinite(v) ? t * Math.sqrt(v + s2new) : NaN);
  });
  return { conf, pred, t };
}

function fitBandLevel() { return parseFloat(document.getElementById("fitBandLevel")?.value) || 0.95; }

// Durbin–Watson statistic of residuals ordered by x: ≈ 2 for independent
// residuals, < 1.5 suggests a systematic misfit (runs of same-sign residuals).
function durbinWatson(r) {
  let num = 0, den = 0;
  for (let i = 0; i < r.length; i++) { den += r[i] * r[i]; if (i) num += (r[i] - r[i - 1]) ** 2; }
  return den ? num / den : NaN;
}

function renderFitResiduals() {
  const on = document.getElementById("fitShowResid")?.checked;
  lastFitResults.forEach((fit, i) => {
    const el = document.getElementById("fitResid" + i);
    if (!el || fit.failed || !on || !fit.x) return;
    const r = fit.x.map((xi, j) => fit.y[j] - fit.predict(xi));
    const std = fit.weighted ? r.map((v, j) => v * Math.sqrt(fit.w[j])) : null;
    const dw = durbinWatson(r);
    const lo = Math.min(...fit.x), hi = Math.max(...fit.x);
    Plotly.newPlot(el, [
      { x: fit.x, y: std || r, mode: "markers", marker: { size: 5, color: "#1f77b4" }, name: std ? "Weighted residual" : "Residual", hovertemplate: "x=%{x}<br>%{y}<extra></extra>" },
      { x: [lo, hi], y: [0, 0], mode: "lines", line: { color: "#94a3b8", dash: "dash", width: 1 }, hoverinfo: "skip", showlegend: false }
    ], {
      height: 190, margin: { l: 60, r: 12, t: 26, b: 36 }, plot_bgcolor: "white", paper_bgcolor: "white", showlegend: false,
      title: { text: `Residuals${std ? " × √w" : ""} · Durbin–Watson ${dw.toFixed(2)}${dw < 1.5 ? " (systematic misfit?)" : ""}`, font: { size: 11 } },
      xaxis: { showline: true, mirror: true, linecolor: "#334155", ticks: "outside", tickfont: { size: 10 } },
      yaxis: { showline: true, mirror: true, linecolor: "#334155", ticks: "outside", tickfont: { size: 10 }, zeroline: false }
    }, { displaylogo: false, responsive: true, displayModeBar: false });
  });
}

// Parameter names a model will report, for the global-fit checkboxes.
function fitParamNames(model, order) {
  const M = {
    linear: ['intercept', 'slope'], exp: ['A', 'b', 'c'], power: ['a', 'b'], log: ['a', 'b'],
    gaussian: ['amplitude', 'center', 'sigma', 'baseline'], lorentzian: ['amplitude', 'center', 'gamma (HWHM)', 'baseline'],
    langmuir: ['y0', 'A (max response)', 'K (half-saturation)'], hill: ['y0', 'A (max response)', 'K (half-saturation)', 'n (Hill coefficient)']
  };
  if (model === 'poly') return Array.from({ length: Math.max(2, Math.min(order || 2, 10)) + 1 }, (_, j) => 'a' + j);
  if (model === 'custom') { const c = compileCustomEquation(customFitSpec().equation); return c.error ? [] : c.params; }
  return M[model] || [];
}

function updateGlobalFitParams() {
  const wrap = document.getElementById("fitGlobalWrap"); if (!wrap) return;
  const on = document.getElementById("fitGlobal")?.checked;
  const model = document.getElementById("fitModel").value;
  wrap.style.display = on && model !== 'none' ? 'block' : 'none';
  if (!on) return;
  const box = document.getElementById("fitGlobalParams");
  const prev = new Set([...box.querySelectorAll('input:checked')].map(i => i.value));
  const names = fitParamNames(model, parseInt(document.getElementById("fitOrder").value) || 2);
  // sensible defaults: the binding constant / time constant / centre are shared
  const DEF = /^(K|b|center|n|t\d*|tau|k)/;
  box.innerHTML = names.length ? names.map(nm => {
    const esc = String(nm).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const checked = prev.size ? prev.has(nm) : DEF.test(nm);
    return `<label class="toggle-item"><input type="checkbox" value="${esc}"${checked ? ' checked' : ''}>${esc}</label>`;
  }).join('') : '<span style="font-size:12px;color:var(--hint)">Type a valid equation first.</span>';
}

function globalSharedNames() {
  return [...document.querySelectorAll('#fitGlobalParams input:checked')].map(i => i.value);
}

// One model fitted to several datasets at once; parameters named in `shared`
// take one common value, the others one value per dataset. The extra-sum-of-
// squares F-test compares it with separate fits: p > 0.05 means sharing the
// parameters is consistent with the data.
function globalFit(sets, model, order, shared) {
  if (sets.length < 2) return { error: 'A global fit needs at least two datasets.' };
  const fits = sets.map(s => fitModel(s.x, s.y, model, order, s.ey));
  const bad = fits.findIndex(f => !f);
  if (bad >= 0) return { error: `“${sets[bad].name}” could not be fitted on its own, so no starting values exist for the global fit.` };
  const names = fits[0].names, K = names.length, D = sets.length;
  const sh = names.map(nm => shared.includes(nm));
  if (!sh.some(Boolean)) return { error: 'Tick at least one parameter to share.' };
  // parameter index map: map[d][j] → position in the global vector
  const Q0 = [], map = sets.map(() => new Array(K));
  names.forEach((nm, j) => {
    if (sh[j]) { const v = fits.map(f => f.values[j]); const at = Q0.length; Q0.push(v.reduce((a, b) => a + b, 0) / D); map.forEach(m => m[j] = at); }
  });
  names.forEach((nm, j) => { if (!sh[j]) fits.forEach((f, d) => { map[d][j] = Q0.length; Q0.push(f.values[j]); }); });
  const X = [], Y = [], S = [], DS = [];
  fits.forEach((f, d) => f.x.forEach((xi, i) => { X.push(xi); Y.push(f.y[i]); S.push(f.weighted ? 1 / Math.sqrt(f.w[i]) : NaN); DS.push(d); }));
  const weighted = fits.every(f => f.weighted);
  const par = (d, Q) => map[d].map(at => Q[at]);
  const fG = (i, Q) => fits[DS[i]].f(X[i], par(DS[i], Q));
  const idx = X.map((_, i) => i);
  const res = lmFitWithErrors(fG, idx, Y, Q0, weighted ? S : null);
  if (!res) return { error: 'The global fit did not converge. Try sharing fewer parameters.' };
  const N = X.length, Kg = Q0.length, Ki = fits.reduce((a, f) => a + f.k, 0);
  let chiG = 0; idx.forEach(i => { const r = Y[i] - fG(i, res.values); chiG += (weighted ? 1 / (S[i] * S[i]) : 1) * r * r; });
  const chiI = fits.reduce((a, f) => a + f.chi2, 0);
  const dfI = N - Ki, dfG = N - Kg, dNum = dfG - dfI;
  const F = dNum > 0 && dfI > 0 && chiI > 0 ? ((chiG - chiI) / dNum) / (chiI / dfI) : NaN;
  const pF = Number.isFinite(F) ? fUpperP(Math.max(0, F), dNum, dfI) : NaN;
  const per = fits.map((f, d) => {
    const p = par(d, res.values), e = map[d].map(at => res.errors[at]);
    const fp = xi => f.f(xi, p);
    const yh = f.x.map(fp), ym = f.y.reduce((a, b) => a + b, 0) / f.n;
    let ss = 0, st = 0; f.y.forEach((v, i) => { ss += (v - yh[i]) ** 2; st += (v - ym) ** 2; });
    const r2 = st ? 1 - ss / st : 0;
    return Object.assign({}, f, {
      label: 'Global ' + f.label, values: p, errors: e, derived: [], predict: fp, r2, adjR2: NaN, ssRes: ss,
      eqText: (model === 'custom' ? f.eqText : f.label) + ' — shared: ' + shared.join(', '),
      isGlobal: true, sharedMask: sh, cov: null, datasetName: sets[d].name, converged: res.converged
    });
  });
  return {
    names, sh, shared, per, model, label: fits[0].label, N, Kg, Ki, chiG, chiI, F, pF, dNum, dfI, weighted,
    sharedValues: names.map((nm, j) => sh[j] ? { name: nm, value: res.values[map[0][j]], se: res.errors[map[0][j]] } : null).filter(Boolean),
    r2: res.r2, converged: res.converged
  };
}

function renderGlobalSummary(G) {
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (G.error) return `<div class="fit-result"><b>Global fit</b><div style="font-size:13px;color:var(--danger,#dc2626);margin-top:4px;">${esc(G.error)}</div></div>`;
  let rows = G.sharedValues.map(s => `<tr><td>${esc(s.name)} <span style="color:var(--hint)">(shared)</span></td><td><b>${fmtWithErr(s.value, s.se)}</b></td></tr>`).join('');
  rows += `<tr><td>Datasets / points</td><td>${G.per.length} / ${G.N}</td></tr>`;
  rows += `<tr><td>Parameters: global / separate fits</td><td>${G.Kg} / ${G.Ki}</td></tr>`;
  rows += `<tr><td>${G.weighted ? 'χ²' : 'RSS'}: global / separate fits</td><td>${fmtNum(G.chiG)} / ${fmtNum(G.chiI)}</td></tr>`;
  if (Number.isFinite(G.F)) rows += `<tr><td>F-test, shared vs separate</td><td>F(${G.dNum}, ${G.dfI}) = ${fmtNum(G.F)}, ${fmtP(G.pF)} — ${G.pF > 0.05 ? 'sharing is consistent with the data' : '<span style="color:var(--danger,#dc2626)">the datasets differ in the shared parameter(s)</span>'}</td></tr>`;
  return `<div class="fit-result"><b>Global ${esc(G.label)} fit${G.converged ? '' : ' <span style="color:var(--danger,#dc2626)">(not fully converged)</span>'}</b><table>${rows}</table><div style="font-size:11px;color:var(--hint,#64748b);margin-top:4px;">One fit of every dataset together; the per-dataset values follow below. ± values are 1σ standard errors.</div></div>`;
}

/* ---------- model comparison ---------- */
function compareFitModels() {
  const sets = window.lastXYFitSets || [];
  if (!sets.length) { alert('Plot the data first (▶ Plot), then compare models.'); return; }
  const s = sets[0];
  const cand = [['linear', 1, 'Linear'], ['poly', 2, 'Polynomial (2)'], ['poly', 3, 'Polynomial (3)'], ['exp', 0, 'Exponential'], ['power', 0, 'Power'], ['log', 0, 'Logarithmic'],
    ['gaussian', 0, 'Gaussian peak'], ['lorentzian', 0, 'Lorentzian peak'], ['langmuir', 0, 'Langmuir'], ['hill', 0, 'Hill']];
  if (document.getElementById("fitModel").value === "custom" && !compileCustomEquation(customFitSpec().equation).error) cand.push(['custom', 0, 'Custom']);
  const rows = cand.map(([m, o, lab]) => {
    const f = fitModel(s.x, s.y, m, o, s.ey);
    if (!f) return { lab, fail: true };
    const S = f.weighted ? f.chi2 : f.ssRes, n = f.n, K = f.k + 1;   // + 1 for the residual variance
    if (!(S > 0) || n - K - 1 <= 0) return { lab, fail: true };
    const aic = n * Math.log(S / n) + 2 * K, aicc = aic + 2 * K * (K + 1) / (n - K - 1), bic = n * Math.log(S / n) + K * Math.log(n);
    return { lab, m, o, f, S, k: f.k, n, aicc, bic };
  });
  const ok = rows.filter(r => !r.fail);
  if (!ok.length) { document.getElementById('fitCompareBox').innerHTML = '<div class="fit-result">No model could be fitted to these data.</div>'; return; }
  const best = Math.min(...ok.map(r => r.aicc));
  const wsum = ok.reduce((a, r) => a + Math.exp(-(r.aicc - best) / 2), 0);
  ok.forEach(r => { r.d = r.aicc - best; r.wt = Math.exp(-r.d / 2) / wsum; });
  // nested pairs: F-test for whether the extra parameter(s) are justified
  const get = lab => ok.find(r => r.lab === lab);
  const nested = [['Linear', 'Polynomial (2)'], ['Polynomial (2)', 'Polynomial (3)'], ['Langmuir', 'Hill']].map(([a, b]) => {
    const A = get(a), B = get(b); if (!A || !B || B.n - B.k <= 0) return null;
    const F = ((A.S - B.S) / (B.k - A.k)) / (B.S / (B.n - B.k)), p = fUpperP(Math.max(0, F), B.k - A.k, B.n - B.k);
    return `<tr><td>${a} → ${b}</td><td>F(${B.k - A.k}, ${B.n - B.k}) = ${fmtNum(F)}</td><td>${fmtP(p)}</td><td>${p < 0.05 ? `the extra term is justified: prefer ${b}` : `no significant gain: keep ${a}`}</td></tr>`;
  }).filter(Boolean);
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  ok.sort((a, b) => a.aicc - b.aicc);
  const tbl = ok.map(r => `<tr${r.d === 0 ? ' style="font-weight:600"' : ''}><td>${r.lab}</td><td>${r.k}</td><td>${fmtNum(r.S)}</td><td>${r.f.adjR2.toFixed(5)}</td><td>${r.aicc.toFixed(2)}</td><td>${r.d.toFixed(2)}</td><td>${(100 * r.wt).toFixed(1)} %</td><td>${r.bic.toFixed(2)}</td></tr>`).join('');
  const failed = rows.filter(r => r.fail).map(r => r.lab);
  document.getElementById('fitCompareBox').innerHTML = `<div class="fit-result"><b>Model comparison — ${esc(s.name)}</b>
    <div style="overflow-x:auto"><table class="peak-table" style="font-size:12px"><thead><tr><th>Model</th><th>k</th><th>${ok[0].f.weighted ? 'χ²' : 'RSS'}</th><th>Adj. R²</th><th>AICc</th><th>ΔAICc</th><th>Akaike weight</th><th>BIC</th></tr></thead><tbody>${tbl}</tbody></table></div>
    ${nested.length ? `<div style="font-weight:600;margin-top:8px;font-size:12px">Nested models (F-test)</div><div style="overflow-x:auto"><table class="peak-table" style="font-size:12px"><tbody>${nested.join('')}</tbody></table></div>` : ''}
    <div style="font-size:11px;color:var(--hint,#64748b);margin-top:6px;">Lowest AICc is best. ΔAICc &lt; 2: about as good; 4–7: clearly less support; &gt; 10: essentially none. The Akaike weight is the probability that a model is the best of those listed. Choose a model that also makes physical sense.${failed.length ? ' Not fitted: ' + failed.join(', ') + '.' : ''}</div></div>`;
  rxTrack && rxTrack('xy-compare-models');
}

/* ---------- calibration: unknowns and standard addition ---------- */
// Parse "0.52, 0.55, 0.53; 1.10, 1.12" → [[0.52,0.55,0.53],[1.10,1.12]]
function parseReplicateSets(text) {
  return String(text || '').split(/[;\n]+/).map(part => part.split(/[,\s]+/).filter(t => t !== '').map(Number).filter(Number.isFinite)).filter(a => a.length);
}

// x for a response y0 on the fitted curve, searched inside the calibrated range.
function invertFit(fit, y0) {
  const xs = fit.x, lo = Math.min(...xs), hi = Math.max(...xs), N = 400;
  let best = null;
  for (let i = 0; i < N; i++) {
    const a = lo + (hi - lo) * i / N, b = lo + (hi - lo) * (i + 1) / N;
    const fa = fit.predict(a) - y0, fb = fit.predict(b) - y0;
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) continue;
    if (fa === 0) return a;
    if (fa * fb < 0) { let l = a, h = b, fl = fa; for (let k = 0; k < 80; k++) { const m = (l + h) / 2, fm = fit.predict(m) - y0; if (fl * fm <= 0) h = m; else { l = m; fl = fm; } } best = (l + h) / 2; break; }
  }
  return best;
}

function calibrationUnknowns(fit, groups, level) {
  const n = fit.n, s2 = fit.ssRes / fit.dof, s = Math.sqrt(s2), t = tQuantile(level, fit.dof);
  const xm = fit.x.reduce((a, b) => a + b, 0) / n, Sxx = fit.x.reduce((a, v) => a + (v - xm) ** 2, 0);
  const ym = fit.y.reduce((a, b) => a + b, 0) / n;
  return groups.map(g => {
    const m = g.length, y0 = g.reduce((a, b) => a + b, 0) / m;
    const x0 = invertFit(fit, y0);
    if (x0 === null) return { y0, m, x0: null };
    let sx;
    if (fit.model === 'linear') {
      // Miller & Miller: s_x0 = (s_y/x/|b|)·√(1/m + 1/n + (ȳ0 − ȳ)²/(b²·Sxx))
      const b = fit.values[1];
      sx = (s / Math.abs(b)) * Math.sqrt(1 / m + 1 / n + (y0 - ym) ** 2 / (b * b * Sxx));
    } else {
      // delta method: var x0 = (var ŷ(x0) + s²/m) / (dy/dx)²
      const h = 1e-6 * (Math.abs(x0) || 1), slope = (fit.predict(x0 + h) - fit.predict(x0 - h)) / (2 * h);
      const g = fitJacobian(fit.f, [x0], fit.values)[0];
      let v = 0; for (let i = 0; i < g.length; i++) for (let j = 0; j < g.length; j++) v += g[i] * fit.cov[i][j] * g[j];
      sx = Math.sqrt(Math.max(0, v) + s2 / m) / Math.abs(slope);
    }
    return { y0, m, x0, sx, ci: t * sx, t };
  });
}

function standardAddition(x, y, level) {
  const fit = fitModel(x, y, 'linear', 1, null);
  if (!fit) return null;
  const a = fit.values[0], b = fit.values[1], n = fit.n, s = Math.sqrt(fit.ssRes / fit.dof);
  const xm = fit.x.reduce((p, v) => p + v, 0) / n, ym = fit.y.reduce((p, v) => p + v, 0) / n, Sxx = fit.x.reduce((p, v) => p + (v - xm) ** 2, 0);
  const c = a / b;   // |x-intercept|
  const sc = (s / Math.abs(b)) * Math.sqrt(1 / n + ym * ym / (b * b * Sxx));
  const t = tQuantile(level, fit.dof);
  return { fit, c, sc, ci: t * sc, t };
}
