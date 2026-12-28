/* ═══════════════════════════════════════════════════════════
   CLASSIFICATION (🔬 Analysis panel → Classification)
   Supervised models that learn the groups from the spectra and say how
   well a new spectrum would be assigned:
   • PCA–LDA  principal components, then Fisher's linear discriminant
              analysis on the scores (equal priors)
   • PLS-DA   partial least squares against one-hot class indicators
              (NIPALS, PLS2); class = largest predicted indicator
   Validation is honest: every fold re-centres, re-scales and refits the
   whole model on its training spectra only, so nothing from the held-out
   spectra leaks in. Stratified k-fold, leave-one-out, or leave-one-sample-
   out (all replicates of one sample held out together).
   Output: cross-validated confusion matrix, accuracy, balanced accuracy,
   Cohen's κ, per-class sensitivity / specificity / precision / F1, one-vs-
   rest ROC curves with AUC, CV accuracy vs number of components, an
   optional label-permutation test, the discriminating bands (LDA loading
   or PLS VIP) with assignments, and predictions for unlabelled spectra.
═══════════════════════════════════════════════════════════ */

let lastClassifier = null;

// small seeded generator (mulberry32), so a run can be repeated exactly
function clsRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function clsShuffle(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// "PatientA_03.txt", "PatientA-rep3", "PatientA (3)" → "PatientA": the sample a
// replicate spectrum belongs to, for leave-one-sample-out validation. Only a
// number after a separator is a replicate index, so "Control1", "Control2"
// stay two samples.
function clsSampleId(label) {
  const t = String(label || "").trim().replace(/\.[A-Za-z]{2,5}$/, "")
    .replace(/(?:[\s_\-.#]+(?:rep|r|spec|spectrum|scan|acq|s)?\s*\d+|\s*\(\s*\d+\s*\))$/i, "");
  return t.trim() || String(label);
}

/* ── fold assignment ── */
function clsFolds(y, sampleIds, mode, k, rnd) {
  const n = y.length, fold = new Array(n).fill(0);
  if (mode === "loo") { for (let i = 0; i < n; i++) fold[i] = i; return { fold, nFolds: n }; }
  if (mode === "sample") {
    const ids = [...new Set(sampleIds)];
    const num = Object.fromEntries(ids.map((s, i) => [s, i]));
    for (let i = 0; i < n; i++) fold[i] = num[sampleIds[i]];
    return { fold, nFolds: ids.length };
  }
  // stratified k-fold: shuffle each class and deal its members round the folds
  const classes = [...new Set(y)];
  let start = 0;
  classes.forEach(c => {
    const idx = clsShuffle(y.map((v, i) => v === c ? i : -1).filter(i => i >= 0), rnd);
    idx.forEach((i, t) => { fold[i] = (start + t) % k; });
    start = (start + idx.length) % k;
  });
  return { fold, nFolds: k };
}

/* ── preprocessing fitted on the training rows only ── */
function clsScaler(X, auto) {
  const n = X.length, p = X[0].length, mean = new Float64Array(p), sd = new Float64Array(p).fill(1);
  for (const r of X) for (let j = 0; j < p; j++) mean[j] += r[j] / n;
  if (auto) for (let j = 0; j < p; j++) { let s = 0; for (const r of X) s += (r[j] - mean[j]) ** 2; sd[j] = Math.sqrt(s / Math.max(1, n - 1)) || 1; }
  return { mean, sd, apply: r => { const o = new Float64Array(p); for (let j = 0; j < p; j++) o[j] = (r[j] - mean[j]) / sd[j]; return o; } };
}

/* ── PCA by the n×n Gram matrix (n spectra ≪ p points) ── */
function clsPcaFit(Z, A) {
  const n = Z.length, p = Z[0].length;
  const G = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { let s = 0; const a = Z[i], b = Z[j]; for (let q = 0; q < p; q++) s += a[q] * b[q]; G[i][j] = G[j][i] = s; }
  const { values, vectors } = jacobiEigen(G);
  const total = values.reduce((s, v) => s + Math.max(0, v), 0) || 1;
  const L = [];
  for (let c = 0; c < Math.min(A, n - 1); c++) {
    if (values[c] <= total * 1e-12) break;
    const sv = Math.sqrt(values[c]), u = vectors[c], l = new Float64Array(p);
    for (let i = 0; i < n; i++) { const ui = u[i]; if (!ui) continue; const z = Z[i]; for (let q = 0; q < p; q++) l[q] += z[q] * ui; }
    for (let q = 0; q < p; q++) l[q] /= sv;
    L.push(l);
  }
  return { L, project: z => L.map(l => { let s = 0; for (let q = 0; q < p; q++) s += z[q] * l[q]; return s; }) };
}

/* ── small dense linear algebra for the A×A LDA problem ── */
function clsChol(M) {
  const n = M.length, R = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = M[i][j]; for (let k = 0; k < j; k++) s -= R[i][k] * R[j][k];
    R[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / R[j][j];
  }
  return R;   // lower triangular, M = R Rᵀ
}
function clsCholSolve(R, b) {
  const n = R.length, t = new Array(n), x = new Array(n);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= R[i][k] * t[k]; t[i] = s / R[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = t[i]; for (let k = i + 1; k < n; k++) s -= R[k][i] * x[k]; x[i] = s / R[i][i]; }
  return x;
}

// LDA on score vectors T (n×a), labels y (0…C−1), equal priors.
// δc(t) = tᵀS⁻¹μc − ½μcᵀS⁻¹μc ; posterior = softmax(δ).
function clsLdaFit(T, y, C) {
  const n = T.length, a = T[0].length;
  const mu = Array.from({ length: C }, () => new Array(a).fill(0)), cnt = new Array(C).fill(0);
  T.forEach((t, i) => { cnt[y[i]]++; for (let j = 0; j < a; j++) mu[y[i]][j] += t[j]; });
  mu.forEach((m, c) => { for (let j = 0; j < a; j++) m[j] /= cnt[c] || 1; });
  const S = Array.from({ length: a }, () => new Array(a).fill(0));
  T.forEach((t, i) => { const m = mu[y[i]]; for (let j = 0; j < a; j++) for (let k = 0; k < a; k++) S[j][k] += (t[j] - m[j]) * (t[k] - m[k]); });
  const dof = Math.max(1, n - C); let tr = 0;
  for (let j = 0; j < a; j++) { for (let k = 0; k < a; k++) S[j][k] /= dof; tr += S[j][j]; }
  for (let j = 0; j < a; j++) S[j][j] += 1e-9 * (tr / a || 1);   // keeps S invertible
  const R = clsChol(S);
  const Smu = mu.map(m => clsCholSolve(R, m));
  const k0 = mu.map((m, c) => -0.5 * m.reduce((s, v, j) => s + v * Smu[c][j], 0));
  const predict = t => {
    const d = Smu.map((w, c) => k0[c] + w.reduce((s, v, j) => s + v * t[j], 0));
    const mx = Math.max(...d), e = d.map(v => Math.exp(v - mx)), z = e.reduce((s, v) => s + v, 0);
    return e.map(v => v / z);
  };
  return { mu, S, R, predict };
}

// Fisher discriminant directions in score space: eigenvectors of S⁻¹B
// (via whitening with the Cholesky factor of S). Returns up to C−1 vectors.
function clsLdaDirections(lda, cnt) {
  const { mu, R } = lda, a = R.length, C = mu.length, N = cnt.reduce((s, v) => s + v, 0);
  const g = new Array(a).fill(0); mu.forEach((m, c) => m.forEach((v, j) => { g[j] += v * cnt[c] / N; }));
  const B = Array.from({ length: a }, () => new Array(a).fill(0));
  mu.forEach((m, c) => { for (let j = 0; j < a; j++) for (let k = 0; k < a; k++) B[j][k] += cnt[c] * (m[j] - g[j]) * (m[k] - g[k]) / N; });
  // R⁻¹ B R⁻ᵀ : solve with the lower factor column by column
  const fwd = v => { const t = new Array(a); for (let i = 0; i < a; i++) { let s = v[i]; for (let k = 0; k < i; k++) s -= R[i][k] * t[k]; t[i] = s / R[i][i]; } return t; };
  const back = v => { const x = new Array(a); for (let i = a - 1; i >= 0; i--) { let s = v[i]; for (let k = i + 1; k < a; k++) s -= R[k][i] * x[k]; x[i] = s / R[i][i]; } return x; };
  const Y = B.map(row => fwd(row));                         // R⁻¹B (rows are B's columns: B symmetric)
  const M = transpose(Y).map(col => fwd(col));               // R⁻¹ (R⁻¹B)ᵀ = R⁻¹ B R⁻ᵀ
  const Ms = M.map((r, i) => r.map((v, j) => (v + M[j][i]) / 2));
  const { values, vectors } = jacobiEigen(Ms);
  const dirs = [];
  for (let c = 0; c < Math.min(C - 1, a); c++) if (values[c] > 1e-12 * (values[0] || 1)) dirs.push(back(vectors[c]));
  return dirs;   // w with score = tᵀw
}

/* ── PLS2 by NIPALS on centred (or autoscaled) X and centred one-hot Y ── */
function clsPlsFit(Z, y, C, A) {
  const n = Z.length, p = Z[0].length;
  let X = Z.map(r => Float64Array.from(r));
  const Y0 = y.map(c => Array.from({ length: C }, (_, k) => k === c ? 1 : 0));
  const ym = new Array(C).fill(0); Y0.forEach(r => r.forEach((v, k) => { ym[k] += v / n; }));
  let Y = Y0.map(r => r.map((v, k) => v - ym[k]));
  const W = [], P = [], Q = [], Tsc = [], ssy = [];
  for (let a = 0; a < Math.min(A, n - 1); a++) {
    // start u at the Y column with the largest variance
    let best = 0, bv = -1; for (let k = 0; k < C; k++) { const v = Y.reduce((s, r) => s + r[k] * r[k], 0); if (v > bv) { bv = v; best = k; } }
    if (bv < 1e-14) break;
    let u = Y.map(r => r[best]), t = null;
    let w = new Float64Array(p), q = new Array(C);
    for (let it = 0; it < 200; it++) {
      w.fill(0); for (let i = 0; i < n; i++) { const ui = u[i], xi = X[i]; for (let j = 0; j < p; j++) w[j] += xi[j] * ui; }
      const wn = Math.sqrt(w.reduce((s, v) => s + v * v, 0)) || 1; for (let j = 0; j < p; j++) w[j] /= wn;
      const tn = X.map(xi => { let s = 0; for (let j = 0; j < p; j++) s += xi[j] * w[j]; return s; });
      const tt = tn.reduce((s, v) => s + v * v, 0) || 1e-300;
      for (let k = 0; k < C; k++) q[k] = Y.reduce((s, r, i) => s + r[k] * tn[i], 0) / tt;
      const qq = q.reduce((s, v) => s + v * v, 0) || 1e-300;
      u = Y.map(r => r.reduce((s, v, k) => s + v * q[k], 0) / qq);
      const conv = t ? Math.sqrt(tn.reduce((s, v, i) => s + (v - t[i]) ** 2, 0) / tt) : 1;
      t = tn; if (conv < 1e-10 || C === 1) break;
    }
    const tt = t.reduce((s, v) => s + v * v, 0) || 1e-300;
    const pv = new Float64Array(p); for (let i = 0; i < n; i++) { const ti = t[i] / tt, xi = X[i]; for (let j = 0; j < p; j++) pv[j] += xi[j] * ti; }
    for (let k = 0; k < C; k++) q[k] = Y.reduce((s, r, i) => s + r[k] * t[i], 0) / tt;
    for (let i = 0; i < n; i++) { const xi = X[i], ti = t[i]; for (let j = 0; j < p; j++) xi[j] -= ti * pv[j]; for (let k = 0; k < C; k++) Y[i][k] -= ti * q[k]; }
    W.push(Float64Array.from(w)); P.push(pv); Q.push(q.slice()); Tsc.push(t); ssy.push(tt * q.reduce((s, v) => s + v * v, 0));
  }
  const nA = W.length;
  // regression coefficients for the first a components: B = W (PᵀW)⁻¹ Qᵀ
  const Bs = [];
  for (let a = 1; a <= nA; a++) {
    const PW = Array.from({ length: a }, (_, i) => Array.from({ length: a }, (_, j) => { let s = 0; for (let q = 0; q < p; q++) s += P[i][q] * W[j][q]; return s; }));
    // R = W (PᵀW)⁻¹ : solve (PᵀW)ᵀ-systems per point, a ≤ 20
    const inv = Array.from({ length: a }, (_, c) => gaussSolve(PW.map(r => r.slice()), Array.from({ length: a }, (_, k) => k === c ? 1 : 0)));   // columns of (PᵀW)⁻¹
    const B = Array.from({ length: C }, () => new Float64Array(p));
    for (let j = 0; j < p; j++) {
      // r_j = Σ_i W[i][j] · (PᵀW)⁻¹[i][·]
      const r = new Array(a).fill(0);
      for (let i = 0; i < a; i++) { const wij = W[i][j]; if (!wij) continue; for (let c = 0; c < a; c++) r[c] += wij * inv[c][i]; }
      for (let k = 0; k < C; k++) { let s = 0; for (let c = 0; c < a; c++) s += r[c] * Q[c][k]; B[k][j] = s; }
    }
    Bs.push(B);
  }
  const predict = (z, a) => { const B = Bs[Math.min(a, nA) - 1]; return B.map((b, k) => { let s = ym[k]; for (let j = 0; j < p; j++) s += z[j] * b[j]; return s; }); };
  const scores = z => { // latent-variable scores of a new spectrum (deflating as in the fit)
    const x = Float64Array.from(z), t = [];
    for (let a = 0; a < nA; a++) { let s = 0; for (let j = 0; j < p; j++) s += x[j] * W[a][j]; t.push(s); for (let j = 0; j < p; j++) x[j] -= s * P[a][j]; }
    return t;
  };
  // variable importance in projection
  const vip = (a) => {
    a = Math.min(a, nA); const tot = ssy.slice(0, a).reduce((s, v) => s + v, 0) || 1;
    return Array.from({ length: p }, (_, j) => Math.sqrt(p * ssy.slice(0, a).reduce((s, v, c) => s + v * W[c][j] * W[c][j], 0) / tot));
  };
  return { nA, predict, scores, vip, Tsc };
}

/* ── one complete model: fit on rows tr, predict rows te for 1…A comps ── */
function clsFitPredict(X, y, C, tr, te, kind, A, auto) {
  const Xtr = tr.map(i => X[i]), ytr = tr.map(i => y[i]);
  const sc = clsScaler(Xtr, auto), Ztr = Xtr.map(sc.apply), Zte = te.map(i => sc.apply(X[i]));
  const out = [];   // out[a-1][t] = class scores of test row t
  if (kind === "plsda") {
    const pls = clsPlsFit(Ztr, ytr, C, Math.min(A, tr.length - 1));
    for (let a = 1; a <= A; a++) out.push(Zte.map(z => pls.nA ? pls.predict(z, a) : new Array(C).fill(1 / C)));
    return { out, model: { kind, sc, pls } };
  }
  const nComp = Math.max(1, Math.min(A, tr.length - C, tr.length - 1));
  const pc = clsPcaFit(Ztr, nComp);
  const Ttr = Ztr.map(pc.project), Tte = Zte.map(pc.project);
  const ldas = [];
  for (let a = 1; a <= A; a++) {
    const aa = Math.min(a, pc.L.length);
    if (!aa) { out.push(Tte.map(() => new Array(C).fill(1 / C))); ldas.push(null); continue; }
    const lda = ldas[aa - 1] && aa < a ? ldas[aa - 1] : clsLdaFit(Ttr.map(t => t.slice(0, aa)), ytr, C);
    ldas.push(lda);
    out.push(Tte.map(t => lda.predict(t.slice(0, aa))));
  }
  return { out, model: { kind, sc, pc, ldas, Ttr, ytr } };
}

/* ── metrics ── */
function clsArgmax(v) { let b = 0; for (let k = 1; k < v.length; k++) if (v[k] > v[b]) b = k; return b; }
function clsConfusion(y, pred, C) { const M = Array.from({ length: C }, () => new Array(C).fill(0)); y.forEach((t, i) => { M[t][pred[i]]++; }); return M; }
function clsMetrics(M) {
  const C = M.length, N = M.flat().reduce((s, v) => s + v, 0) || 1;
  const per = M.map((row, c) => {
    const tp = row[c], fn = row.reduce((s, v) => s + v, 0) - tp, fp = M.reduce((s, r) => s + r[c], 0) - tp, tn = N - tp - fn - fp;
    const sens = tp + fn ? tp / (tp + fn) : NaN, spec = tn + fp ? tn / (tn + fp) : NaN, prec = tp + fp ? tp / (tp + fp) : NaN;
    return { n: tp + fn, sens, spec, prec, f1: Number.isFinite(prec) && Number.isFinite(sens) && prec + sens ? 2 * prec * sens / (prec + sens) : NaN };
  });
  const acc = M.reduce((s, r, c) => s + r[c], 0) / N;
  const bal = per.filter(p => Number.isFinite(p.sens)).reduce((s, p, _, a) => s + p.sens / a.length, 0);
  const pe = M.reduce((s, r, c) => s + (r.reduce((a, v) => a + v, 0) / N) * (M.reduce((a, rr) => a + rr[c], 0) / N), 0);
  return { acc, bal, kappa: pe < 1 ? (acc - pe) / (1 - pe) : NaN, per };
}
// one-vs-rest ROC of class c from scores s (higher = more like c)
function clsRoc(y, s, c) {
  const pos = y.filter(v => v === c).length, neg = y.length - pos;
  if (!pos || !neg) return null;
  const order = s.map((v, i) => i).sort((a, b) => s[b] - s[a]);
  const fpr = [0], tpr = [0]; let tp = 0, fp = 0;
  for (let k = 0; k < order.length; k++) {
    const i = order[k]; if (y[i] === c) tp++; else fp++;
    if (k === order.length - 1 || s[order[k + 1]] !== s[i]) { fpr.push(fp / neg); tpr.push(tp / pos); }
  }
  let auc = 0; for (let k = 1; k < fpr.length; k++) auc += (fpr[k] - fpr[k - 1]) * (tpr[k] + tpr[k - 1]) / 2;
  return { fpr, tpr, auc };
}

/* ── cross-validation driver ── */
function clsCrossValidate(X, y, C, folds, kind, A, auto) {
  const n = X.length, scores = Array.from({ length: A }, () => new Array(n));
  for (let f = 0; f < folds.nFolds; f++) {
    const te = [], tr = [];
    for (let i = 0; i < n; i++) (folds.fold[i] === f ? te : tr).push(i);
    if (!te.length) continue;
    // a training set that lost a whole class cannot predict it; it still predicts the rest
    const { out } = clsFitPredict(X, y, C, tr, te, kind, A, auto);
    for (let a = 0; a < A; a++) te.forEach((i, t) => { scores[a][i] = out[a][t]; });
  }
  return scores;   // scores[a-1][i] = class scores of spectrum i, held out
}

/* ── UI ── */
function runClassifier() {
  rxTrack("raman-classification");
  const btn = document.getElementById("rtClsRun");
  const all = rtProcessedSpectra();
  const unkName = (document.getElementById("rtClsUnknown").value || "").trim().toLowerCase();
  const isUnk = s => unkName && s.group.trim().toLowerCase() === unkName;
  const train = all.filter(s => !isUnk(s)), unknown = all.filter(isUnk);
  const classes = [...new Set(train.map(s => s.group))];
  if (classes.length < 2) { alert("Classification needs at least two groups. Give each spectrum its group in ⑤ Per-File (spectra in the group named for prediction are left out of training)."); return; }
  const small = classes.filter(c => train.filter(s => s.group === c).length < 2);
  if (small.length) { alert(`Every group needs at least 2 spectra to be validated. Too few in: ${small.join(", ")}.`); return; }
  const kind = document.getElementById("rtClsModel").value;
  const cvMode = document.getElementById("rtClsCv").value;
  const auto = document.getElementById("rtClsScale").value === "auto";
  const seed = Math.max(1, rtNum("rtClsSeed", 1) | 0);
  const doPerm = document.getElementById("rtClsPerm").checked;
  const nPerm = Math.max(10, Math.min(1000, rtNum("rtClsPermN", 100) | 0));
  const { grid, X: Xall } = rtCommonMatrix(all, rtNum("rtClsLo", NaN), rtNum("rtClsHi", NaN));
  if (grid.length < 5) { alert("The spectra share too little of the chosen region."); return; }
  const trainIdx = all.map((s, i) => isUnk(s) ? -1 : i).filter(i => i >= 0);
  const X = trainIdx.map(i => Xall[i]), Xunk = all.map((s, i) => isUnk(s) ? Xall[i] : null).filter(Boolean);
  const y = train.map(s => classes.indexOf(s.group)), C = classes.length, n = X.length;
  const samples = train.map(s => clsSampleId(s.label));
  if (cvMode === "sample") {
    const mixed = [...new Set(samples)].filter(sm => new Set(train.filter((s, i) => samples[i] === sm).map(s => s.group)).size > 1);
    if (mixed.length) { alert(`These sample names occur in more than one group, so they cannot be held out as one sample: ${mixed.slice(0, 6).join(", ")}. Rename the files, or use k-fold validation.`); return; }
    const thin = classes.filter((_, c) => new Set(samples.filter((_, i) => y[i] === c)).size < 2);
    if (thin.length) { alert(`Leave-one-sample-out needs at least 2 samples in every group; only one sample name was found in: ${thin.join(", ")}. Sample names are the file labels without a trailing replicate number after _ - . or a space (PatientA_01, PatientA_02 → PatientA).`); return; }
    if (new Set(samples).size < 3) { alert("Leave-one-sample-out needs at least 3 samples. Sample names are read from the file labels without their trailing replicate number (e.g. PatientA_01, PatientA_02 → PatientA)."); return; }
  }
  const k = Math.max(2, Math.min(n, rtNum("rtClsK", 5) | 0));
  const defA = kind === "plsda" ? 3 : 5;
  const Aask = Math.max(1, Math.min(20, rtNum("rtClsA", defA) | 0));
  const Amax = Math.max(1, Math.min(kind === "plsda" ? n - 2 : n - C - 1, Math.max(Aask, Math.min(10, n - C - 1))));
  const A = Math.min(Aask, Amax);
  const rnd = clsRng(seed);
  const folds = clsFolds(y, samples, cvMode, k, rnd);

  if (btn) { btn.disabled = true; btn.textContent = "Training and validating…"; }
  setTimeout(() => {
    try {
      const t0 = performance.now();
      const cvAll = clsCrossValidate(X, y, C, folds, kind, Amax, auto);
      const curve = cvAll.map(sc => { const pred = sc.map(clsArgmax); const m = clsMetrics(clsConfusion(y, pred, C)); return { acc: m.acc, bal: m.bal }; });
      const cvScores = cvAll[A - 1], cvPred = cvScores.map(clsArgmax);
      const M = clsConfusion(y, cvPred, C), met = clsMetrics(M);
      const rocs = classes.map((_, c) => clsRoc(y, cvScores.map(s => s[c]), c));
      // permutation test on balanced accuracy (labels shuffled; per sample in sample mode)
      let perm = null;
      if (doPerm) {
        const tp = performance.now(); let done = 0, cut = false;
        const pr = clsRng(seed + 7919), sIds = [...new Set(samples)], sCls = sIds.map(sm => y[samples.indexOf(sm)]);
        let ge = 0; const dist = [];
        for (let r = 0; r < nPerm; r++) {
          if (r >= 10 && performance.now() - tp > 30000) { cut = true; break; }   // keep the page responsive
          let yp;
          if (cvMode === "sample") { const sh = clsShuffle(sCls, pr); const map = Object.fromEntries(sIds.map((sm, i) => [sm, sh[i]])); yp = samples.map(sm => map[sm]); }
          else yp = clsShuffle(y, pr);
          const fp = clsFolds(yp, samples, cvMode, k, pr);
          const sc = clsCrossValidate(X, yp, C, fp, kind, A, auto)[A - 1];
          const b = clsMetrics(clsConfusion(yp, sc.map(clsArgmax), C)).bal;
          dist.push(b); if (b >= met.bal - 1e-12) ge++; done++;
        }
        perm = { n: done, p: (ge + 1) / (done + 1), dist, cut, asked: nPerm };
      }
      // final model on every training spectrum, for the score plot, bands and predictions
      const allIdx = X.map((_, i) => i);
      const fin = clsFitPredict(X.concat(Xunk), y.concat(Xunk.map(() => 0)), C, allIdx, Xunk.map((_, j) => n + j), kind, A, auto);
      const unkScores = fin.out[A - 1] || [];
      lastClassifier = { all, train, unknown, classes, grid, X, Xunk, y, C, kind, cvMode, k, auto, A, Amax, seed, folds, samples, curve, cvScores, cvPred, M, met, rocs, perm, fin, unkScores, ms: performance.now() - t0 };
      renderClassifier();
    } catch (e) { console.error(e); alert("Classification failed: " + e.message); }
    finally { if (btn) { btn.disabled = false; btn.textContent = "🎯 Train & validate"; } }
  }, 30);
}

function renderClassifier() {
  const R = lastClassifier; if (!R) return;
  const { classes, train, unknown, grid, C, kind, A, M, met, rocs, perm, fin, curve } = R;
  const pct = v => Number.isFinite(v) ? (100 * v).toFixed(1) + " %" : "—";
  const cvName = R.cvMode === "loo" ? "leave-one-out" : R.cvMode === "sample" ? `leave-one-sample-out (${R.folds.nFolds} samples)` : `stratified ${R.k}-fold (seed ${R.seed})`;
  const modelName = kind === "plsda" ? `PLS-DA, ${A} latent variable${A === 1 ? "" : "s"}` : `PCA–LDA, ${A} principal component${A === 1 ? "" : "s"}`;
  rtShowSection(`Classification — ${modelName}, ${cvName} cross-validation`);
  const col = c => GROUP_COLORS[c % GROUP_COLORS.length];

  /* score plot of the final model */
  const sc = fin.model.sc, Ztr = R.X.map(sc.apply), Zunk = R.Xunk.map(sc.apply);
  let traces = [], layout, axisNames, dirSpectra = [], bandSource;
  if (kind === "plsda") {
    const pls = fin.model.pls, T = Ztr.map(pls.scores), Tu = Zunk.map(pls.scores);
    const two = pls.nA >= 2;
    classes.forEach((g, c) => { const idx = R.y.map((v, i) => v === c ? i : -1).filter(i => i >= 0);
      traces.push({ x: two ? idx.map(i => T[i][0]) : idx.map(() => c + (Math.random() - 0.5) * 0.3), y: idx.map(i => two ? T[i][1] : T[i][0]), mode: "markers", name: `${g} (n=${idx.length})`, marker: { size: 9, color: col(c), line: { width: 1, color: "#fff" } }, text: idx.map(i => train[i].label), hovertemplate: "%{text}<extra></extra>" }); });
    if (Tu.length) traces.push({ x: two ? Tu.map(t => t[0]) : Tu.map(() => C), y: Tu.map(t => two ? t[1] : t[0]), mode: "markers", name: "To predict", marker: { size: 12, color: "#111827", symbol: "star" }, text: unknown.map(s => s.label), hovertemplate: "%{text}<extra></extra>" });
    axisNames = two ? ["LV1 score", "LV2 score"] : ["", "LV1 score"];
    const vip = pls.vip(A);
    dirSpectra = [{ x: grid, y: vip, mode: "lines", name: "VIP", line: { color: "#7c3aed", width: 1.8 } }];
    bandSource = { y: vip, label: "VIP", thresh: 1 };
    layout = { title: { text: "PLS-DA latent-variable scores (model on all training spectra)", font: { size: 15 } } };
    if (!two) layout.xaxis = rtAxis("", { tickvals: classes.map((_, c) => c).concat(Tu.length ? [C] : []), ticktext: classes.concat(Tu.length ? ["To predict"] : []) });
  } else {
    const m = fin.model, aa = Math.min(A, m.pc.L.length), lda = m.ldas[A - 1];
    const cnt = classes.map((_, c) => R.y.filter(v => v === c).length);
    const dirs = lda ? clsLdaDirections(lda, cnt) : [];
    const T = m.Ttr.map(t => t.slice(0, aa)), Tu = Zunk.map(z => m.pc.project(z).slice(0, aa));
    const ld = t => dirs.map(w => w.reduce((s, v, j) => s + v * t[j], 0));
    const L = T.map(ld), Lu = Tu.map(ld), two = dirs.length >= 2;
    classes.forEach((g, c) => { const idx = R.y.map((v, i) => v === c ? i : -1).filter(i => i >= 0);
      traces.push({ x: two ? idx.map(i => L[i][0]) : idx.map(() => c + (Math.random() - 0.5) * 0.3), y: idx.map(i => two ? L[i][1] : L[i][0]), mode: "markers", name: `${g} (n=${idx.length})`, marker: { size: 9, color: col(c), line: { width: 1, color: "#fff" } }, text: idx.map(i => train[i].label), hovertemplate: "%{text}<extra></extra>" }); });
    if (Lu.length) traces.push({ x: two ? Lu.map(t => t[0]) : Lu.map(() => C), y: Lu.map(t => two ? t[1] : t[0]), mode: "markers", name: "To predict", marker: { size: 12, color: "#111827", symbol: "star" }, text: unknown.map(s => s.label), hovertemplate: "%{text}<extra></extra>" });
    axisNames = two ? ["LD1", "LD2"] : ["", "LD1 score"];
    layout = { title: { text: "Discriminant scores (model on all training spectra)", font: { size: 15 } } };
    if (!two) {
      layout.xaxis = rtAxis("", { tickvals: classes.map((_, c) => c).concat(Lu.length ? [C] : []), ticktext: classes.concat(Lu.length ? ["To predict"] : []) });
      if (dirs.length && C === 2) { const mean = c => { const v = L.filter((_, i) => R.y[i] === c).map(t => t[0]); return v.reduce((s, q) => s + q, 0) / v.length; };
        const th = (mean(0) + mean(1)) / 2; layout.shapes = [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: th, y1: th, line: { color: "#64748b", dash: "dash", width: 1.2 } }]; }
    }
    // discriminant loading in spectral space: Σ_a w_a · PCA loading_a
    dirs.slice(0, 2).forEach((w, d) => {
      const v = grid.map((_, j) => w.reduce((s, wa, a) => s + wa * m.pc.L[a][j], 0));
      const mx = Math.max(...v.map(Math.abs)) || 1;
      dirSpectra.push({ x: grid, y: v.map(q => q / mx), mode: "lines", name: `LD${d + 1} loading`, line: { color: d ? "#d62728" : "#1f77b4", width: 1.8 } });
    });
    if (dirSpectra.length) bandSource = { y: dirSpectra[0].y, label: "LD1 loading", abs: true };
  }
  layout = Object.assign({ height: 460, xaxis: rtAxis(axisNames[0], { zeroline: !!axisNames[0], zerolinecolor: "#cbd5e1" }), yaxis: rtAxis(axisNames[1], { zeroline: true, zerolinecolor: "#cbd5e1" }) }, layout);
  rtPlot("rtPlot", traces, layout);
  if (dirSpectra.length) rtPlot("rtPlot2", dirSpectra, { title: { text: kind === "plsda" ? "Variable importance (VIP > 1: bands that drive the separation)" : "Discriminant loading (which bands separate the groups)", font: { size: 15 } }, height: 360,
    xaxis: rtAxis(rtXLabel()), yaxis: rtAxis(kind === "plsda" ? "VIP" : "Loading (scaled)", { zeroline: true, zerolinecolor: "#94a3b8" }),
    shapes: kind === "plsda" ? [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 1, y1: 1, line: { color: "#d62728", dash: "dash", width: 1.2 } }] : [] });

  /* discriminating bands: strongest local extremes, ≥ 12 units apart */
  let bands = [];
  if (bandSource) {
    const v = bandSource.abs ? bandSource.y.map(Math.abs) : bandSource.y, cand = [];
    for (let j = 1; j < v.length - 1; j++) if (v[j] >= v[j - 1] && v[j] >= v[j + 1] && (!bandSource.thresh || v[j] > bandSource.thresh)) cand.push(j);
    cand.sort((a, b) => v[b] - v[a]);
    for (const j of cand) { if (bands.every(b => Math.abs(grid[b] - grid[j]) > 12)) bands.push(j); if (bands.length >= 8) break; }
    bands = bands.map(j => {
      const means = classes.map((_, c) => { const r = R.X.filter((_, i) => R.y[i] === c); return r.reduce((s, row) => s + row[j], 0) / r.length; });
      const hi = clsArgmax(means), as = typeof lookUpDefaultBiomolecularAssignment === "function" ? lookUpDefaultBiomolecularAssignment(grid[j]) : { mode: "", assign: "" };
      return { x: grid[j], v: bandSource.y[j], hi: classes[hi], as };
    });
  }

  /* text, tables and the extra plots */
  const per = met.per, auc = rocs.map(r => r ? r.auc : NaN);
  const chance = 1 / C;
  const fmtCell = v => Number.isFinite(v) ? v.toFixed(2) : "—";
  const permTxt = perm ? `Permutation test (${perm.n} label shuffles${perm.cut ? `, stopped at the 30 s limit of ${perm.asked}` : ""}, balanced accuracy): <b>p = ${perm.p < 0.001 ? perm.p.toExponential(1) : perm.p.toFixed(3)}</b>${perm.p < 0.05 ? " — the separation is unlikely to be chance." : " — not distinguishable from chance at the 5 % level."}` : "";
  const unk = unknown.map((s, j) => { const scr = R.unkScores[j] || []; const c = clsArgmax(scr); return { s, c, conf: scr[c], scr }; });
  const best = curve.reduce((b, v, i) => v.bal > curve[b].bal + 1e-9 ? i : b, 0);
  const warnFew = train.length < 20 || Math.min(...classes.map((_, c) => R.y.filter(v => v === c).length)) < 5;
  document.getElementById("rtBody").innerHTML = `
    <div class="fit-result" style="font-size:13px;margin-bottom:8px;">Cross-validated accuracy <b>${pct(met.acc)}</b> · balanced accuracy <b>${pct(met.bal)}</b> (chance ${pct(chance)}) · Cohen's κ ${fmtCell(met.kappa)}${C === 2 && Number.isFinite(auc[1]) ? ` · AUC <b>${auc[1].toFixed(3)}</b>` : ""}<br>
      ${train.length} training spectra in ${C} groups; ${R.grid.length} points (${grid[0].toFixed(0)}–${grid[grid.length - 1].toFixed(0)}); ${R.auto ? "autoscaled" : "mean-centred"} inside every fold.${permTxt ? "<br>" + permTxt : ""}
      ${best < A - 1 ? `<br><span style="color:var(--muted)">${best + 1} component${best ? "s" : ""} already give${best ? "" : "s"} ${pct(curve[best].bal)} balanced accuracy (${pct(curve[A - 1].bal)} with ${A}); the smaller model is less likely to be fitting noise.</span>` : best > A - 1 ? `<br><span style="color:var(--muted)">Balanced accuracy rises to ${pct(curve[best].bal)} with ${best + 1} components (see the plot below); check that the gain is real on new data before using more.</span>` : ""}
      ${warnFew ? `<br><span style="color:#b45309">Few spectra per group: treat the accuracy as a rough estimate and confirm on an independent set.</span>` : ""}</div>
    <div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Group</th><th>n</th><th>Sensitivity</th><th>Specificity</th><th>Precision</th><th>F1</th><th>AUC (one-vs-rest)</th></tr></thead><tbody>
    ${classes.map((g, c) => `<tr><td><span style="color:${col(c)}">●</span> ${rtEsc(g)}</td><td>${per[c].n}</td><td>${pct(per[c].sens)}</td><td>${pct(per[c].spec)}</td><td>${pct(per[c].prec)}</td><td>${fmtCell(per[c].f1)}</td><td>${fmtCell(auc[c])}</td></tr>`).join("")}
    </tbody></table></div>
    <div class="rt-cls-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-top:10px;">
      <div id="rtClsCm" style="min-height:300px"></div><div id="rtClsRoc" style="min-height:300px"></div>
    </div>
    <div id="rtClsCurve" style="min-height:260px;margin-top:10px"></div>
    ${bands.length ? `<h4 style="margin:12px 0 4px;font-size:13px;">Discriminating bands (${rtEsc(bandSource.label)})</h4><div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Position</th><th>${rtEsc(bandSource.label)}</th><th>Strongest in</th><th>Vibration</th><th>Assignment</th></tr></thead><tbody>
      ${bands.map(b => `<tr><td>${b.x.toFixed(0)}</td><td>${fmtCell(b.v)}</td><td>${rtEsc(b.hi)}</td><td>${rtEsc(b.as.mode)}</td><td>${rtEsc(b.as.assign)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    ${unk.length ? `<h4 style="margin:12px 0 4px;font-size:13px;">Predictions for “${rtEsc(document.getElementById("rtClsUnknown").value.trim())}” spectra</h4><div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Spectrum</th><th>Predicted group</th><th>${kind === "plsda" ? "Predicted indicator" : "Posterior probability"}</th></tr></thead><tbody>
      ${unk.map(u => `<tr><td>${rtEsc(u.s.label)}</td><td><b>${rtEsc(classes[u.c])}</b></td><td>${fmtCell(u.conf)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <div style="font-size:11px;color:var(--hint);margin-top:6px;">Every number above comes from spectra the model had not seen: each fold re-centres${R.auto ? ", re-scales" : ""} and refits the ${kind === "plsda" ? "PLS" : "PCA and LDA"} model on its training spectra only. ${R.cvMode === "sample" ? "All replicates of a sample (file label without its trailing number) are held out together, so the accuracy is per new sample, not per new spectrum. " : "Replicate spectra of one sample can fall in both training and test folds, which flatters the accuracy; use leave-one-sample-out when you have several spectra per sample. "}${kind === "plsda" ? "Class = largest predicted indicator; VIP > 1 marks bands that matter." : "LDA uses equal prior probabilities for the groups."} The score plot and band list come from one model fitted on all training spectra.</div>`;

  // confusion matrix
  const rowTot = M.map(r => r.reduce((s, v) => s + v, 0) || 1);
  Plotly.newPlot("rtClsCm", [{ type: "heatmap", z: M.map((r, i) => r.map(v => v / rowTot[i])), x: classes, y: classes, colorscale: [[0, "#f8fafc"], [1, "#1d4ed8"]], zmin: 0, zmax: 1, showscale: false,
    text: M.map((r, i) => r.map(v => `${v}<br>${Math.round(100 * v / rowTot[i])} %`)), texttemplate: "%{text}", hovertemplate: "true %{y}<br>predicted %{x}<br>%{text}<extra></extra>" }],
    { title: { text: "Confusion matrix (cross-validated)", font: { size: 14 } }, height: 320, margin: { l: 90, r: 10, t: 45, b: 70 }, xaxis: { title: { text: "Predicted" }, tickangle: -30, side: "bottom" }, yaxis: { title: { text: "True" }, autorange: "reversed" }, plot_bgcolor: "white", paper_bgcolor: "white" },
    { displaylogo: false, responsive: true });
  // ROC
  const rocTr = [{ x: [0, 1], y: [0, 1], mode: "lines", line: { color: "#cbd5e1", dash: "dot" }, hoverinfo: "skip", showlegend: false }];
  (C === 2 ? [1] : classes.map((_, c) => c)).forEach(c => { const r = rocs[c]; if (r) rocTr.push({ x: r.fpr, y: r.tpr, mode: "lines", line: { shape: "hv", color: col(c), width: 2 }, name: `${classes[c]} (AUC ${r.auc.toFixed(3)})` }); });
  Plotly.newPlot("rtClsRoc", rocTr, { title: { text: C === 2 ? `ROC — ${classes[1]} vs ${classes[0]}` : "ROC — each group vs the rest", font: { size: 14 } }, height: 320, margin: { l: 60, r: 10, t: 45, b: 55 },
    xaxis: rtAxis("1 − specificity", { range: [-0.02, 1.02] }), yaxis: rtAxis("Sensitivity", { range: [-0.02, 1.02] }), legend: { x: 0.98, xanchor: "right", y: 0.02, yanchor: "bottom", bgcolor: "rgba(255,255,255,.85)", font: { size: 10 } }, plot_bgcolor: "white", paper_bgcolor: "white" },
    { displaylogo: false, responsive: true });
  // CV accuracy vs number of components
  Plotly.newPlot("rtClsCurve", [
    { x: curve.map((_, i) => i + 1), y: curve.map(c => 100 * c.bal), mode: "lines+markers", name: "Balanced accuracy", line: { color: "#1f77b4" } },
    { x: curve.map((_, i) => i + 1), y: curve.map(c => 100 * c.acc), mode: "lines+markers", name: "Accuracy", line: { color: "#94a3b8", dash: "dot" } }],
    { title: { text: `Cross-validated accuracy vs number of ${kind === "plsda" ? "latent variables" : "principal components"}`, font: { size: 14 } }, height: 280, margin: { l: 60, r: 10, t: 45, b: 50 },
      xaxis: rtAxis("Components", { dtick: 1 }), yaxis: rtAxis("CV accuracy (%)", { range: [0, 102] }),
      shapes: [{ type: "line", x0: A, x1: A, yref: "paper", y0: 0, y1: 1, line: { color: "#d62728", dash: "dash", width: 1 } }, { type: "line", xref: "paper", x0: 0, x1: 1, y0: 100 * chance, y1: 100 * chance, line: { color: "#cbd5e1", dash: "dot", width: 1 } }],
      legend: { x: 0.98, xanchor: "right", y: 0.02, yanchor: "bottom", font: { size: 10 } }, plot_bgcolor: "white", paper_bgcolor: "white" },
    { displaylogo: false, responsive: true });

  /* CSV and Methods text */
  let csv = `model,${csvq(modelName)}\nvalidation,${csvq(cvName)}\nscaling,${R.auto ? "autoscaled" : "mean-centred"}\nregion,${grid[0]},${grid[grid.length - 1]}\naccuracy,${met.acc}\nbalanced_accuracy,${met.bal}\nkappa,${met.kappa}\n`;
  if (perm) csv += `permutation_p,${perm.p},${perm.n}\n`;
  csv += "\ngroup,n,sensitivity,specificity,precision,F1,AUC\n";
  classes.forEach((g, c) => { csv += [csvq(g), per[c].n, per[c].sens, per[c].spec, per[c].prec, per[c].f1, auc[c]].join(",") + "\n"; });
  csv += "\nconfusion (rows true; columns predicted)," + classes.map(csvq).join(",") + "\n";
  M.forEach((r, c) => { csv += csvq(classes[c]) + "," + r.join(",") + "\n"; });
  csv += "\nspectrum,true_group,sample,cv_predicted," + classes.map(g => csvq("cv_score_" + g)).join(",") + "\n";
  train.forEach((s, i) => { csv += [csvq(s.label), csvq(s.group), csvq(R.samples[i]), csvq(classes[R.cvPred[i]])].concat(R.cvScores[i]).join(",") + "\n"; });
  csv += "\ncomponents,cv_accuracy,cv_balanced_accuracy\n"; curve.forEach((c, i) => { csv += [i + 1, c.acc, c.bal].join(",") + "\n"; });
  if (unk.length) { csv += "\nunlabelled_spectrum,predicted_group," + classes.map(g => csvq("score_" + g)).join(",") + "\n"; unk.forEach(u => { csv += [csvq(u.s.label), csvq(classes[u.c])].concat(u.scr).join(",") + "\n"; }); }
  if (dirSpectra.length) { csv += "\nx," + dirSpectra.map(d => csvq(d.name)).join(",") + "\n"; grid.forEach((g, j) => { csv += [g].concat(dirSpectra.map(d => d.y[j])).join(",") + "\n"; }); }
  const methods = `${train.length} spectra in ${C} groups (${classes.map(g => `${g}, n = ${train.filter(s => s.group === g).length}`).join("; ")}) were classified by ${kind === "plsda" ? `partial least squares discriminant analysis (PLS-DA, ${A} latent variables, NIPALS PLS2 on one-hot class indicators)` : `principal component analysis followed by linear discriminant analysis (PCA–LDA, ${A} principal components, equal priors)`} on the ${grid[0].toFixed(0)}–${grid[grid.length - 1].toFixed(0)} cm⁻¹ region after ${R.auto ? "autoscaling" : "mean-centring"}. Performance was estimated by ${cvName} cross-validation, with centring${R.auto ? ", scaling" : ""} and model fitting repeated inside every fold: accuracy ${pct(met.acc)}, balanced accuracy ${pct(met.bal)}, Cohen's κ = ${fmtCell(met.kappa)}${C === 2 && Number.isFinite(auc[1]) ? `, area under the ROC curve ${auc[1].toFixed(3)}` : ""}.${perm ? ` A permutation test with ${perm.n} label shuffles gave p = ${perm.p < 0.001 ? perm.p.toExponential(1) : perm.p.toFixed(3)}.` : ""}${kind === "plsda" ? " Discriminating bands were identified by variable importance in projection (VIP > 1)." : ""}`;
  lastRamanTool = { kind: "Classification", csv, methods, refs: (kind === "plsda" ? ["plsda", "vip"] : ["fisher"]).concat(["auc"], perm ? ["perm"] : []) };
}
