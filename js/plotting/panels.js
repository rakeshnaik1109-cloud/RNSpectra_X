/* ═══════════════════════════════════════════════════════════
   STACKED PANELS AND BROKEN Y AXIS (main Raman and XY plots)
   • Stacked panels — every curve (with its error band, baseline overlay and
     fit) in its own panel, one above the other, sharing the X axis.
   • Broken Y axis — the Y range between two values is cut out: the plot is
     split into a lower part (data minimum … "from") and an upper part
     ("to" … data maximum), with break marks on the axis, so a tall band and
     small features can both be read.
   Both re-assign traces to extra Y axes (y4 for the break, y5… for panels;
   y2 is the inset's, y3 the right-hand axis). With both options off nothing
   here touches the figure.
═══════════════════════════════════════════════════════════ */

function panelOptions(prefix) {
  const stack = $chk(fid(prefix, 'StackPanels'), false);
  const lo = parseFloat($val(fid(prefix, 'YBreakFrom'), '')), hi = parseFloat($val(fid(prefix, 'YBreakTo'), ''));
  const brk = $chk(fid(prefix, 'YBreakOn'), false) && Number.isFinite(lo) && Number.isFinite(hi) && hi > lo;
  return { stack, brk: !stack && brk, lo, hi };
}

// undo what an earlier render did to these trace objects (they are reused by
// the style-only re-render)
function resetPanelTraces(traces) {
  return traces.filter(t => !t.isBreakClone).map(t => {
    if (t.rxOrigYaxis !== undefined) { if (t.rxOrigYaxis) t.yaxis = t.rxOrigYaxis; else delete t.yaxis; delete t.rxOrigYaxis; }
    return t;
  });
}

// axis styling shared by the extra Y axes: everything but title, range and domain
function cloneYAxisStyle(ax) {
  const c = JSON.parse(JSON.stringify(ax || {}));
  delete c.title; delete c.range; delete c.domain; delete c.autorange; delete c.overlaying;
  return c;
}

// Returns the traces to plot (and edits the layout) when an option is on;
// returns null when neither option is on, so the figure is left as it is.
function applyPanelLayout(layout, traces, prefix) {
  const o = panelOptions(prefix);
  if (!o.stack && !o.brk) return null;
  if (traces.some(t => t.yaxis === 'y3')) { rxNotify('Stacked panels and the broken axis are not available while a dataset uses the right Y axis.'); return null; }
  const data = traces.filter(t => !t.isGuide && !t.isPeakMarker && !t.isCommonLegend && !t.isInsetClone && t.xaxis !== 'x2');
  const yStyle = cloneYAxisStyle(layout.yaxis);
  const keepY = t => { if (t.rxOrigYaxis === undefined) t.rxOrigYaxis = t.yaxis || ''; };

  if (o.stack) {
    // one panel per curve: traces are grouped by legend group (a curve, its band, its fit)
    const keyOf = t => t.legendgroup || (t.meta && t.meta.kind === 'fit' ? 'dataset-' + t.meta.idx : t.name);
    const keys = [];
    data.forEach(t => { const k = keyOf(t); if (k && !keys.includes(k)) keys.push(k); });
    const n = keys.length;
    if (n < 2) return null;
    const gap = Math.min(0.04, 0.3 / n), h = (1 - gap * (n - 1)) / n;
    const axisOf = k => (k === n - 1 ? 'y' : 'y' + (5 + k));   // the bottom panel keeps "y", which the X axis is anchored to
    const titleText = layout.yaxis.title;
    keys.forEach((key, k) => {
      const top = 1 - k * (h + gap), dom = [Math.max(0, top - h), Math.min(1, top)];
      const id = axisOf(k), name = id === 'y' ? 'yaxis' : 'yaxis' + id.slice(1);
      layout[name] = Object.assign(id === 'y' ? layout.yaxis : cloneYAxisStyle(layout.yaxis), { domain: dom, anchor: 'x' });
      delete layout[name].range; layout[name].autorange = true;
      layout[name].title = k === Math.floor((n - 1) / 2) ? titleText : { text: '' };
    });
    if (Math.floor((n - 1) / 2) !== n - 1) layout.yaxis.title = { text: '' };
    data.forEach(t => { const k = keys.indexOf(keyOf(t)); if (k < 0) return; keepY(t); const id = axisOf(k); if (id === 'y') delete t.yaxis; else t.yaxis = id; });
    // peak markers / guides belong to no single panel in this view
    return data;
  }

  // broken axis
  const ext = dataExtent(data, 'y');
  if (!ext || o.lo <= ext[0] || o.hi >= ext[1]) { rxNotify(`The break (${o.lo}–${o.hi}) must lie inside the data range (${+ext[0].toPrecision(4)}–${+ext[1].toPrecision(4)}).`); return null; }
  const pad = 0.04 * (ext[1] - ext[0]), lowSpan = o.lo - ext[0], highSpan = ext[1] - o.hi;
  const gap = 0.04, f = Math.min(0.75, Math.max(0.25, lowSpan / (lowSpan + highSpan)));   // share of height for the lower part
  layout.yaxis.domain = [0, f - gap / 2];
  layout.yaxis.range = [ext[0] - pad, o.lo]; delete layout.yaxis.autorange;
  layout.yaxis4 = Object.assign(yStyle, { domain: [f + gap / 2, 1], anchor: 'x', range: [o.hi, ext[1] + pad], title: { text: '' } });
  const clones = data.map(t => Object.assign({}, t, { yaxis: 'y4', showlegend: false, isBreakClone: true, meta: undefined }));
  // break marks: two short slanted strokes across each axis line at the gap
  const lw = (layout.yaxis.linewidth || 1.5), col = layout.yaxis.linecolor || '#444';
  [f - gap / 2, f + gap / 2].forEach(y => [0, layout.yaxis.mirror ? 1 : null].forEach(x => {
    if (x === null) return;
    layout.shapes.push({ type: 'line', xref: 'paper', yref: 'paper', x0: x - 0.012, x1: x + 0.012, y0: y - 0.012, y1: y + 0.012, line: { color: col, width: lw } });
  }));
  // generated labels (e.g. peak positions) above the break move to the upper part
  layout.annotations.forEach(a => { if (!a.xref || a.xref === 'x') { if ((!a.yref || a.yref === 'y') && a.y > o.hi) a.yref = 'y4'; else if ((!a.yref || a.yref === 'y') && a.y > o.lo) a.visible = false; } });
  // peak guides / markers go to whichever part holds them
  traces.filter(t => t.isGuide || t.isPeakMarker).forEach(t => clones.push(Object.assign({}, t, { yaxis: 'y4', showlegend: false, isBreakClone: true })));
  return traces.concat(clones);
}
