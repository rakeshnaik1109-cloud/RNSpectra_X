/* ═══════════════════════════════════════════════════════════
   MULTI-PANEL FIGURE COMPOSER (File ▾ → Compose multi-panel figure)
   Combines any of the plots on screen — the Raman and XY plots and every
   analysis plot — into one figure on a grid, with panel labels (a), (b), …
   Each panel is re-drawn by Plotly at the chosen panel size, so the panels
   match; SVG output keeps every panel as vector graphics, PNG and TIFF are
   rendered at the chosen DPI.
═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var SOURCES = [['plot-wrapper', 'Raman / spectral plot'], ['xy-plot-wrapper', 'XY plot'], ['rtPlot', 'Analysis result'], ['rtPlot2', 'Analysis result (second plot)'],
    ['idPlot', 'Identify overlay'], ['xyDipPlot', 'Resonance calibration'], ['xyKinPlot', 'Sensorgrams'], ['xyKinPlot2', 'kobs vs concentration'], ['xyToolPlot', 'XY tool result'], ['xyToolPlot2', 'XY tool result (second plot)']];
  var order = [];   // chosen source ids, in panel order

  function available() { return SOURCES.filter(function (s) { var el = document.getElementById(s[0]); return el && el.data && el.data.length; }); }
  function labelText(style, i) {
    var a = String.fromCharCode(97 + i), A = a.toUpperCase();
    return { paren: '(' + a + ')', lower: a, upper: A, parenU: '(' + A + ')', none: '' }[style] || '';
  }
  function num(id, d) { var v = parseFloat(document.getElementById(id).value); return Number.isFinite(v) && v > 0 ? v : d; }

  // one SVG holding every panel (as nested vector SVG) and its label
  async function compose() {
    var cols = Math.max(1, Math.min(4, num('fcCols', 2) | 0)), W = num('fcW', 700), H = num('fcH', 460), gap = num('fcGap', 16);
    var style = document.getElementById('fcLabel').value, size = num('fcLabelSize', 22), font = document.getElementById('fcFont').value;
    var rows = Math.ceil(order.length / cols), TW = cols * W + (cols - 1) * gap, TH = rows * H + (rows - 1) * gap;
    var parts = [];
    for (var i = 0; i < order.length; i++) {
      var gd = document.getElementById(order[i]);
      var url = await Plotly.toImage(gd, { format: 'svg', width: W, height: H });
      var svg = decodeURIComponent(url.slice(url.indexOf(',') + 1)).replace(/<\?xml[^>]*>/, '');
      var x = (i % cols) * (W + gap), y = Math.floor(i / cols) * (H + gap);
      parts.push(svg.replace(/<svg\b/, '<svg x="' + x + '" y="' + y + '"'));
      var lab = labelText(style, i);
      if (lab) parts.push('<text x="' + (x + 10) + '" y="' + (y + size + 6) + '" font-family="' + font + '" font-size="' + size + '" font-weight="bold" fill="#000">' + lab + '</text>');
    }
    return { svg: '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + TW + '" height="' + TH + '" viewBox="0 0 ' + TW + ' ' + TH + '"><rect width="100%" height="100%" fill="#fff"/>' + parts.join('') + '</svg>', TW: TW, TH: TH };
  }

  function toCanvas(svg, TW, TH, scale) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { var c = document.createElement('canvas'); c.width = Math.round(TW * scale); c.height = Math.round(TH * scale); var ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height); resolve(c); };
      img.onerror = function () { reject(new Error('The figure could not be rendered as an image.')); };
      img.src = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
    });
  }

  window.fcPreview = async function () {
    var box = document.getElementById('fcPreview');
    if (!order.length) { box.innerHTML = '<div style="padding:30px;text-align:center;color:var(--hint)">Tick at least one plot</div>'; return; }
    box.innerHTML = '<div style="padding:30px;text-align:center;color:var(--hint)">Rendering…</div>';
    try { var c = await compose(); box.innerHTML = '<img alt="Figure preview" style="max-width:100%;border:1px solid var(--border);border-radius:6px;background:#fff" src="data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(c.svg))) + '">'; }
    catch (e) { box.innerHTML = '<div style="color:var(--danger)">' + e.message + '</div>'; }
  };

  window.fcDownload = async function () {
    if (!order.length) { alert('Tick at least one plot.'); return; }
    var fmt = document.getElementById('fcFormat').value, dpi = num('fcDpi', 300), c = await compose(), name = 'RNSpectraX_figure';
    rxTrack('figure-composer-' + fmt);
    if (fmt === 'svg') { downloadBlob(c.svg, name + '.svg', 'image/svg+xml'); return; }
    var canvas = await toCanvas(c.svg, c.TW, c.TH, dpi / 96);
    if (fmt === 'tiff') {
      var data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      var blob = buildUncompressedTIFF(canvas.width, canvas.height, data, dpi), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name + '.tiff'; a.click(); return;
    }
    canvas.toBlob(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name + '.png'; a.click(); }, 'image/png');
  };

  function renderList() {
    var av = available(), box = document.getElementById('fcList');
    order = order.filter(function (id) { return av.some(function (s) { return s[0] === id; }); });
    var rest = av.filter(function (s) { return order.indexOf(s[0]) < 0; });
    box.innerHTML = order.map(function (id, i) { var s = av.find(function (q) { return q[0] === id; });
      return '<div class="fc-row"><label class="toggle-item"><input type="checkbox" checked onchange="fcToggle(\'' + id + '\', false)"> <b>' + labelText(document.getElementById('fcLabel').value, i) + '</b> ' + s[1] + '</label><span><button class="btn btn-outline btn-sm" onclick="fcMove(' + i + ',-1)" ' + (i ? '' : 'disabled') + ' aria-label="Move up">↑</button> <button class="btn btn-outline btn-sm" onclick="fcMove(' + i + ',1)" ' + (i < order.length - 1 ? '' : 'disabled') + ' aria-label="Move down">↓</button></span></div>'; }).join('') +
      rest.map(function (s) { return '<div class="fc-row"><label class="toggle-item"><input type="checkbox" onchange="fcToggle(\'' + s[0] + '\', true)"> ' + s[1] + '</label></div>'; }).join('') ||
      '<div style="color:var(--hint)">No plots yet — draw a plot or run an analysis first.</div>';
  }
  window.fcToggle = function (id, on) { order = order.filter(function (q) { return q !== id; }); if (on) order.push(id); renderList(); fcPreview(); };
  window.fcMove = function (i, d) { var j = i + d; if (j < 0 || j >= order.length) return; var t = order[i]; order[i] = order[j]; order[j] = t; renderList(); fcPreview(); };
  window.fcRefresh = function () { renderList(); fcPreview(); };

  window.showFigureComposer = function () {
    rxTrack('figure-composer');
    var ov = document.getElementById('fcOverlay');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'fcOverlay'; ov.className = 'rx-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'fcTitle');
      ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('is-open'); });
      ov.innerHTML = '<div class="rx-modal-card" style="width:min(1100px,100%)"><div class="rx-modal-head"><h2 id="fcTitle">🧩 Multi-panel figure</h2><button class="rx-modal-close" onclick="document.getElementById(\'fcOverlay\').classList.remove(\'is-open\')" aria-label="Close">✕</button></div>' +
        '<div class="rx-modal-body fc-grid"><div>' +
        '<div style="font-size:12px;color:var(--muted);margin:6px 0 8px;">Tick the plots to combine, in the order of the panels. Every panel is drawn at the same size, exactly as styled on screen.</div><div id="fcList"></div>' +
        '<div class="grid" style="margin-top:12px">' +
        '<div class="field"><label>Columns</label><select id="fcCols" onchange="fcPreview()"><option>1</option><option selected>2</option><option>3</option><option>4</option></select></div>' +
        '<div class="field"><label>Panel labels</label><select id="fcLabel" onchange="fcRefresh()"><option value="paren" selected>(a) (b) (c)</option><option value="lower">a b c</option><option value="upper">A B C</option><option value="parenU">(A) (B) (C)</option><option value="none">None</option></select></div>' +
        '<div class="field"><label>Panel width (px)</label><input type="number" id="fcW" value="700" min="200" onchange="fcPreview()"></div>' +
        '<div class="field"><label>Panel height (px)</label><input type="number" id="fcH" value="460" min="150" onchange="fcPreview()"></div>' +
        '<div class="field"><label>Label size</label><input type="number" id="fcLabelSize" value="22" min="8" onchange="fcPreview()"></div>' +
        '<div class="field"><label>Label font</label><select id="fcFont" onchange="fcPreview()"><option value="Arial, Helvetica, sans-serif" selected>Arial</option><option value="\'Times New Roman\', Times, serif">Times New Roman</option><option value="Helvetica, Arial, sans-serif">Helvetica</option></select></div>' +
        '<div class="field"><label>Gap (px)</label><input type="number" id="fcGap" value="16" min="0" onchange="fcPreview()"></div>' +
        '<div class="field"><label>Format</label><select id="fcFormat"><option value="png" selected>PNG</option><option value="tiff">TIFF</option><option value="svg">SVG (vector)</option></select></div>' +
        '<div class="field"><label>DPI (PNG / TIFF)</label><input type="number" id="fcDpi" value="300" min="72" max="1200"></div>' +
        '</div><button class="btn btn-primary btn-sm" style="margin-top:12px;width:100%" onclick="fcDownload()">↓ Download figure</button></div>' +
        '<div id="fcPreview" class="fc-preview"></div></div></div>';
      document.body.appendChild(ov);
    }
    if (!order.length) order = available().slice(0, 2).map(function (s) { return s[0]; });
    ov.classList.add('is-open');
    renderList(); fcPreview();
  };
})();
