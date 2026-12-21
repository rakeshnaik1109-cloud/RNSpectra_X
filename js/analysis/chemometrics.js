/* ═══════════════════════════════════════════════════════════
   CHEMOMETRICS — numerical core for the analysis tools
   • nnls            Lawson–Hanson non-negative least squares
   • mcrAls          multivariate curve resolution (alternating NNLS)
   • hclust          agglomerative clustering (Ward / average / complete)
   • fQuantile       F-distribution quantile (inverts fUpperP, stats.js)
   • pcaDiagnostics  Hotelling T² and Q residuals with 95 % limits
   All operate on plain arrays; spectra are rows.
═══════════════════════════════════════════════════════════ */

// Solve min ‖A·x − b‖ subject to x ≥ 0 (Lawson & Hanson, 1974).
// A is given by its columns (k arrays of length m).
function nnls(cols, b, maxIter) {
  const k = cols.length, m = b.length;
  const x = new Array(k).fill(0), P = new Array(k).fill(false);
  const dot = (u, v) => { let s = 0; for (let i = 0; i < m; i++) s += u[i] * v[i]; return s; };
  const resid = xx => b.map((bi, i) => { let s = bi; for (let j = 0; j < k; j++) if (xx[j]) s -= cols[j][i] * xx[j]; return s; });
  // unconstrained least squares on the passive set
  const lsq = set => {
    const idx = set.map((on, j) => on ? j : -1).filter(j => j >= 0);
    const G = idx.map(a => idx.map(c => dot(cols[a], cols[c]))), h = idx.map(a => dot(cols[a], b));
    const z = fitSolve(G, h); const out = new Array(k).fill(0);
    if (z) idx.forEach((j, t) => { out[j] = z[t]; });
    return out;
  };
  const tol = 1e-10 * Math.max(1, Math.sqrt(dot(b, b)));
  for (let it = 0; it < (maxIter || 3 * k + 30); it++) {
    const r = resid(x), w = cols.map(c => dot(c, r));
    let best = -1, bw = tol;
    for (let j = 0; j < k; j++) if (!P[j] && w[j] > bw) { bw = w[j]; best = j; }
    if (best < 0) break;
    P[best] = true;
    for (let inner = 0; inner < 3 * k + 10; inner++) {
      const z = lsq(P);
      if (P.every((on, j) => !on || z[j] > 0)) { for (let j = 0; j < k; j++) x[j] = P[j] ? z[j] : 0; break; }
      let alpha = Infinity;
      for (let j = 0; j < k; j++) if (P[j] && z[j] <= 0) alpha = Math.min(alpha, x[j] / (x[j] - z[j]));
      for (let j = 0; j < k; j++) { x[j] += alpha * ((P[j] ? z[j] : 0) - x[j]); if (P[j] && Math.abs(x[j]) < 1e-14) { P[j] = false; x[j] = 0; } }
    }
  }
  const r = resid(x);
  return { x, rss: dot(r, r), residual: r };
}

// X (n×p) ≈ C (n×k) · S (k×p), C ≥ 0 and S ≥ 0. S starts from the k "purest"
// rows (the most mutually dissimilar spectra); each S row is scaled to max 1.
function mcrAls(X, k, maxIter) {
  const n = X.length, p = X[0].length;
  const norm = r => Math.sqrt(r.reduce((s, v) => s + v * v, 0)) || 1;
  const unit = X.map(r => r.map(v => v / norm(r)));
  const chosen = [];
  let first = 0, fb = -1;
  X.forEach((r, i) => { const s = norm(r); if (s > fb) { fb = s; first = i; } });
  chosen.push(first);
  while (chosen.length < Math.min(k, n)) {
    let best = -1, bd = -1;
    for (let i = 0; i < n; i++) {
      if (chosen.includes(i)) continue;
      // distance from the span of the chosen: 1 − max |cos|
      const d = 1 - Math.max(...chosen.map(c => Math.abs(unit[i].reduce((s, v, j) => s + v * unit[c][j], 0))));
      if (d > bd) { bd = d; best = i; }
    }
    chosen.push(best);
  }
  let S = chosen.map(i => X[i].map(v => Math.max(0, v)));
  let C = null, lof = Infinity;
  const total = X.reduce((s, r) => s + r.reduce((a, v) => a + v * v, 0), 0) || 1;
  for (let it = 0; it < (maxIter || 200); it++) {
    // C: each spectrum as a non-negative mix of the S rows
    C = X.map(r => nnls(S, r).x);
    // S: each wavenumber as a non-negative combination of the C columns
    const Ccols = Array.from({ length: k }, (_, j) => C.map(row => row[j]));
    const St = Array.from({ length: p }, (_, q) => nnls(Ccols, X.map(r => r[q])).x);
    S = Array.from({ length: k }, (_, j) => St.map(v => v[j]));
    // scale every component to maximum 1, moving the scale into C
    S.forEach((row, j) => { const m = Math.max(...row) || 1; for (let q = 0; q < p; q++) row[q] /= m; C.forEach(c => { c[j] *= m; }); });
    let rss = 0;
    for (let i = 0; i < n; i++) for (let q = 0; q < p; q++) { let v = X[i][q]; for (let j = 0; j < k; j++) v -= C[i][j] * S[j][q]; rss += v * v; }
    const newLof = 100 * Math.sqrt(rss / total);
    if (Math.abs(lof - newLof) < 1e-6) { lof = newLof; break; }
    lof = newLof;
  }
  return { C, S, lof };   // lack of fit, % (Tauler)
}

// Agglomerative clustering of the rows of D (a full distance matrix).
// method: "ward" | "average" | "complete". Returns merges [{a, b, h, size}]
// with cluster ids 0…n−1 for leaves and n, n+1, … for merges (as in SciPy).
function hclust(D, method) {
  const n = D.length;
  const dist = D.map(r => r.slice()), size = new Array(n).fill(1), id = Array.from({ length: n }, (_, i) => i);
  const active = new Set(Array.from({ length: n }, (_, i) => i));
  // Ward works on squared distances (Lance–Williams), reported back as distances
  if (method === "ward") for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) dist[i][j] = dist[i][j] * dist[i][j];
  const merges = [];
  for (let step = 0; step < n - 1; step++) {
    let a = -1, b = -1, best = Infinity;
    active.forEach(i => active.forEach(j => { if (i < j && dist[i][j] < best) { best = dist[i][j]; a = i; b = j; } }));
    const h = method === "ward" ? Math.sqrt(Math.max(0, best)) : best;
    merges.push({ a: id[a], b: id[b], h, size: size[a] + size[b] });
    active.forEach(k => {
      if (k === a || k === b) return;
      let d;
      if (method === "ward") d = ((size[a] + size[k]) * dist[a][k] + (size[b] + size[k]) * dist[b][k] - size[k] * dist[a][b]) / (size[a] + size[b] + size[k]);
      else if (method === "complete") d = Math.max(dist[a][k], dist[b][k]);
      else d = (size[a] * dist[a][k] + size[b] * dist[b][k]) / (size[a] + size[b]);
      dist[a][k] = dist[k][a] = d;
    });
    size[a] += size[b]; id[a] = n + step; active.delete(b);
  }
  return merges;
}

// Leaf order and the cluster of each leaf when the tree is cut into k clusters
function hclustLeaves(merges, n) {
  const kids = {}; merges.forEach((m, s) => { kids[n + s] = [m.a, m.b]; });
  const order = [], walk = c => { if (c < n) order.push(c); else { walk(kids[c][0]); walk(kids[c][1]); } };
  walk(n + merges.length - 1);
  return order;
}
function hclustCut(merges, n, k) {
  const up = Array.from({ length: n }, (_, i) => i), find = i => (up[i] === i ? i : (up[i] = find(up[i])));
  const rep = {}; for (let i = 0; i < n; i++) rep[i] = i;     // a leaf standing for each cluster id
  merges.slice(0, Math.max(0, n - k)).forEach((m, s) => { const ra = find(rep[m.a]), rb = find(rep[m.b]); up[rb] = ra; rep[n + s] = ra; });
  const num = {}; let next = 0;
  return Array.from({ length: n }, (_, i) => { const r = find(i); if (num[r] === undefined) num[r] = ++next; return num[r]; });
}

// q-quantile of F(d1, d2), by bisection on the upper-tail probability
function fQuantile(q, d1, d2) {
  let lo = 0, hi = 1;
  while (fUpperP(hi, d1, d2) > 1 - q && hi < 1e8) hi *= 2;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (fUpperP(mid, d1, d2) > 1 - q) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// Hotelling T² and Q (squared reconstruction residual) of every spectrum for an
// A-component PCA model, with their 95 % limits:
//   T²lim = A(n−1)/(n−A) · F0.95(A, n−A)
//   Qlim  = Jackson–Mudholkar from the eigenvalues not in the model
function pcaDiagnostics(X, A, conf) {
  const n = X.length, p = X[0].length, z = conf === 0.99 ? 2.326 : 1.645, q = conf || 0.95;
  const mean = new Array(p).fill(0); X.forEach(r => r.forEach((v, j) => { mean[j] += v / n; }));
  const Z = X.map(r => r.map((v, j) => v - mean[j]));
  const G = Z.map(a => Z.map(b => { let s = 0; for (let j = 0; j < p; j++) s += a[j] * b[j]; return s; }));
  const { values, vectors } = jacobiEigen(G);
  const lam = values.map(v => Math.max(0, v) / (n - 1));           // covariance eigenvalues
  A = Math.max(1, Math.min(A, n - 2));
  const T = Z.map((_, i) => { let s = 0; for (let a = 0; a < A; a++) { const sc = Math.sqrt(Math.max(values[a], 0)) * vectors[a][i]; s += lam[a] > 0 ? sc * sc / lam[a] : 0; } return s; });
  // residual sum of squares = total − variance captured by the model
  const Q = Z.map((r, i) => { let tot = 0; for (let j = 0; j < p; j++) tot += r[j] * r[j]; let cap = 0; for (let a = 0; a < A; a++) { const sc = Math.sqrt(Math.max(values[a], 0)) * vectors[a][i]; cap += sc * sc; } return Math.max(0, tot - cap); });
  const tLim = A * (n - 1) / (n - A) * fQuantile(q, A, n - A);
  const th = [1, 2, 3].map(e => lam.slice(A).reduce((s, l) => s + Math.pow(l, e), 0));
  let qLim = NaN;
  if (th[0] > 0 && th[1] > 0) {
    const h0 = 1 - 2 * th[0] * th[2] / (3 * th[1] * th[1]);
    qLim = th[0] * Math.pow(z * Math.sqrt(2 * th[1] * h0 * h0) / th[0] + 1 + th[1] * h0 * (h0 - 1) / (th[0] * th[0]), 1 / h0);
  }
  const explained = lam.slice(0, A).reduce((s, v) => s + v, 0) / (lam.reduce((s, v) => s + v, 0) || 1);
  return { T, Q, tLim, qLim, A, explained, loo: false };
}

// The same, but each spectrum is judged against a PCA model built WITHOUT it
// (leave-one-out). A single strong outlier would otherwise claim a component
// of its own and hide inside the model ("masking"). Limits are the ones for a
// new observation: T²lim = A(m²−1)/(m(m−A)) · F(A, m−A), m = n − 1.
function pcaDiagnosticsLOO(X, A, conf) {
  const n = X.length, p = X[0].length, q = conf || 0.95, z = conf === 0.99 ? 2.326 : 1.645;
  A = Math.max(1, Math.min(A, n - 3));
  const T = new Array(n), Q = new Array(n), qLims = [];
  for (let i = 0; i < n; i++) {
    const rows = X.filter((_, j) => j !== i), m = rows.length;
    const mean = new Array(p).fill(0); rows.forEach(r => r.forEach((v, j) => { mean[j] += v / m; }));
    const Z = rows.map(r => r.map((v, j) => v - mean[j]));
    const G = Z.map(a => Z.map(b => { let s = 0; for (let j = 0; j < p; j++) s += a[j] * b[j]; return s; }));
    const { values, vectors } = jacobiEigen(G);
    const lam = values.map(v => Math.max(0, v) / (m - 1));
    const zi = X[i].map((v, j) => v - mean[j]);
    let t2 = 0, cap = 0;
    for (let a = 0; a < A; a++) {
      const sv = Math.sqrt(Math.max(values[a], 0)); if (!sv) continue;
      // loading = Zᵀu / σ; score of the left-out spectrum = loading · z_i
      let sc = 0; for (let j = 0; j < p; j++) { let L = 0; for (let r = 0; r < m; r++) L += Z[r][j] * vectors[a][r]; sc += (L / sv) * zi[j]; }
      t2 += lam[a] > 0 ? sc * sc / lam[a] : 0; cap += sc * sc;
    }
    T[i] = t2; Q[i] = Math.max(0, zi.reduce((s, v) => s + v * v, 0) - cap);
    const th = [1, 2, 3].map(e => lam.slice(A).reduce((s, l) => s + Math.pow(l, e), 0));
    if (th[0] > 0 && th[1] > 0) { const h0 = 1 - 2 * th[0] * th[2] / (3 * th[1] * th[1]); qLims.push(th[0] * Math.pow(z * Math.sqrt(2 * th[1] * h0 * h0) / th[0] + 1 + th[1] * h0 * (h0 - 1) / (th[0] * th[0]), 1 / h0)); }
  }
  const m = n - 1, tLim = A * (m * m - 1) / (m * (m - A)) * fQuantile(q, A, m - A);
  qLims.sort((a, b) => a - b);
  const qLim = qLims.length ? qLims[Math.floor(qLims.length / 2)] : NaN;   // median over the n models
  const full = pcaDiagnostics(X, A, conf);
  return { T, Q, tLim, qLim, A, explained: full.explained, loo: true };
}
