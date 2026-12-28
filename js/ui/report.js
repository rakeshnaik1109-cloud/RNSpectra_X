/* ═══════════════════════════════════════════════════════════
   ONE-CLICK REPORT (File ▾ → Report as PDF / Word)
   Collects what is on screen in the current workspace — the main figure,
   every result panel that is open (peak table, Identify, analysis tools,
   resonance, kinetics, fits, comparison) with its tables and plots — then
   the Methods text with references and the software citation.
   PDF is written with jsPDF; Word as a single-file web page (MHTML), which
   Word opens as an ordinary document with the images embedded.
═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var SECTIONS = {
    ocean: ['peakTableSection', 'idSection', 'rtSection', 'oceanComparisonSection'],
    xy: ['fitResultBox', 'fitCompareBox', 'xyDipSection', 'xyKinSection', 'xyToolSection', 'xyComparisonSection']
  };

  function cellText(td) {
    var inp = td.querySelector('input:not([type=checkbox]), select, textarea');
    if (inp) return inp.value;
    var cb = td.querySelector('input[type=checkbox]');
    if (cb && !td.textContent.trim()) return cb.checked ? '✓' : '';
    var c = td.cloneNode(true); c.querySelectorAll('button').forEach(function (b) { b.remove(); });   // "Delete" etc. are controls, not results
    return (c.innerText || c.textContent).replace(/\s+/g, ' ').trim();
  }
  // drop columns that hold only controls ("Actions") or nothing at all
  function tidyRows(rows) {
    var nc = Math.max.apply(null, rows.map(function (r) { return r.length; }));
    var keep = Array.from({ length: nc }, function (_, j) { return !/^actions?$/i.test(String(rows[0][j] || '').trim()) && rows.some(function (r) { return String(r[j] || '').trim(); }); });
    return rows.map(function (r) { return r.filter(function (_, j) { return keep[j]; }); });
  }

  // jsPDF's standard fonts cover Latin-1 only: spell out what they cannot draw
  var PDF_MAP = { '⁻': '-', '⁺': '+', '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
    'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'Δ': 'Delta', 'η': 'eta', 'θ': 'theta', 'λ': 'lambda', 'ν': 'nu', 'π': 'pi', 'σ': 'sigma', 'τ': 'tau', 'χ': 'chi', 'Ω': 'Ohm', 'ω': 'omega',
    '≈': '~', '≤': '<=', '≥': '>=', '≠': '!=', '→': '->', '←': '<-', '↑': '^', '↓': 'v', '−': '-', '✓': 'yes', '√': 'sqrt', '∑': 'sum', 'ᵢ': 'i', 'ⱼ': 'j', '★': '*' };
  function pdfSafe(t) {
    return String(t).replace(/[\u2070-\u209F\u0370-\u03FF\u2190-\u21FF\u2200-\u22FF\u2212\u2713\u2605\u1D62\u2C7C]/g, function (ch) { return PDF_MAP[ch] != null ? PDF_MAP[ch] : ''; })
      .replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, '').replace(/[^\x00-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC]/g, '').replace(/\s{2,}/g, ' ').trim();
  }

  // the result panels in reading order: title, text, tables, plots
  async function collectBlocks(mode) {
    var blocks = [];
    for (var s = 0; s < SECTIONS[mode].length; s++) {
      var id = SECTIONS[mode][s], el = document.getElementById(id);
      if (!el || el.style.display === 'none' || !el.innerText.trim()) continue;
      var h = el.querySelector('h3');
      var title = h ? h.innerText.replace(/[▼▲]/g, '').trim() : (id === 'fitResultBox' ? 'Curve fit' : id === 'fitCompareBox' ? 'Model comparison' : '');
      blocks.push({ type: 'heading', text: title });
      var seen = new Set();
      var nodes = el.querySelectorAll('.fit-result, #idSummary, #rtBody > div:not(.fit-result):not([style*="overflow"]), table, .js-plotly-plot');
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        if ([...seen].some(function (p) { return p.contains(n); })) continue;
        if (n.matches('table')) {
          var rows = [...n.querySelectorAll('tr')].filter(function (tr) { return tr.offsetParent !== null || !n.closest('details') || n.closest('details').open; })
            .map(function (tr) { return [...tr.children].map(cellText); }).filter(function (r) { return r.some(function (c) { return c; }); });
          if (rows.length) blocks.push({ type: 'table', rows: tidyRows(rows) }); seen.add(n);
        } else if (n.classList.contains('js-plotly-plot')) {
          if (n.data && n.data.length && n.style.display !== 'none') {
            var w = Math.max(500, n.offsetWidth || 800), hgt = Math.max(300, n.offsetHeight || 450);
            blocks.push({ type: 'image', src: await Plotly.toImage(n, { format: 'png', width: w, height: hgt, scale: 2 }), w: w, h: hgt });
          }
          seen.add(n);
        } else if (n.querySelector('table')) {
          // a fit box: its own lines, then its table
          var lead = [...n.childNodes].filter(function (c) { return c.nodeName !== 'TABLE' && !(c.nodeType === 1 && (c.classList.contains('js-plotly-plot') || c.querySelector('.js-plotly-plot, table'))); }).map(function (c) { return (c.innerText || c.textContent || '').trim(); }).filter(Boolean).join(' — ');
          if (lead) blocks.push({ type: 'text', text: lead });
        } else { var t = n.innerText.trim(); if (t) blocks.push({ type: 'text', text: t }); seen.add(n); }
      }
    }
    return blocks;
  }

  async function collectReport() {
    var mode = currentMode === 'xy' ? 'xy' : 'ocean';
    var gd = document.getElementById(mode === 'xy' ? 'xy-plot-wrapper' : 'plot-wrapper');
    if (!gd || !gd.data || !gd.data.length) { alert('Plot your data first: the report starts with the figure on screen.'); return null; }
    var m = mode === 'xy' ? buildXYMethods() : buildRamanMethods();
    var refs = ['rnsx'].concat(m ? m.refs : []).map(function (r) { return MT_REFS[r]; }).filter(Boolean);
    var title = (document.getElementById(mode === 'xy' ? 'xyTitle' : 'title').value || 'RNSpectraX analysis').replace(/<[^>]+>/g, '').replace(/\$/g, '');
    return {
      title: title, mode: mode, date: new Date().toLocaleString(),
      figure: { src: await Plotly.toImage(gd, { format: 'png', scale: 2 }), w: gd.layout.width || 1000, h: gd.layout.height || 600 },
      blocks: await collectBlocks(mode),
      methods: m ? m.text : '', refs: refs
    };
  }

  /* ── PDF ── */
  window.downloadReportPDF = async function () {
    if (!window.jspdf) { alert('The PDF library has not loaded (check the internet connection), or use Report as Word.'); return; }
    var R = await collectReport(); if (!R) return;
    rxTrack('report-pdf');
    var doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), M = 15, W = 180, y = M;
    var need = function (h) { if (y + h > 282) { doc.addPage(); y = M; } };
    var para = function (text, size, style, gapAfter) {
      doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size || 10);
      doc.splitTextToSize(pdfSafe(text), W).forEach(function (line) { need(size * 0.42 + 1); doc.text(line, M, y); y += size * 0.42 + 0.8; });
      y += gapAfter == null ? 2 : gapAfter;
    };
    var image = function (src, w, h) { var hh = W * h / w; if (hh > 150) { hh = 150; } var ww = hh * w / h; need(hh + 4); doc.addImage(src, 'PNG', M + (W - ww) / 2, y, ww, hh, undefined, 'FAST'); y += hh + 4; };
    var table = function (rows) {
      var nc = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      var lens = Array.from({ length: nc }, function (_, j) { return Math.min(40, Math.max.apply(null, rows.map(function (r) { return String(r[j] || '').length; })) + 2); });
      var tot = lens.reduce(function (a, b) { return a + b; }, 0), cw = lens.map(function (l) { return W * l / tot; });
      doc.setFontSize(7.5);
      rows.forEach(function (r, i) {
        doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
        var cells = cw.map(function (w, j) { return doc.splitTextToSize(pdfSafe(r[j] || ''), w - 1.5); });
        var h = Math.max.apply(null, cells.map(function (c) { return c.length; })) * 3.2 + 1.4;
        need(h); var x = M;
        cells.forEach(function (c, j) { doc.text(c, x + 0.7, y + 2.8); x += cw[j]; });
        doc.setDrawColor(220); doc.line(M, y + h, M + W, y + h); y += h;
      });
      y += 3;
    };
    para(R.title, 16, 'bold', 1);
    para((R.mode === 'xy' ? 'XY analysis' : 'Raman / spectral analysis') + ' · ' + R.date + ' · RNSpectraX v3.4', 9, 'normal', 4);
    image(R.figure.src, R.figure.w, R.figure.h);
    R.blocks.forEach(function (b) {
      if (b.type === 'heading') { y += 2; para(b.text, 12, 'bold', 1); }
      else if (b.type === 'text') para(b.text, 9);
      else if (b.type === 'table') table(b.rows);
      else if (b.type === 'image') image(b.src, b.w, b.h);
    });
    if (R.methods) { y += 2; para('Methods', 12, 'bold', 1); para(R.methods, 9.5); }
    y += 2; para('References', 12, 'bold', 1); R.refs.forEach(function (r) { para('• ' + r, 8.5, 'normal', 0.5); });
    var pages = doc.getNumberOfPages();
    for (var i = 1; i <= pages; i++) { doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(120); doc.text('RNSpectraX v3.4 — doi:10.5281/zenodo.23593680 — page ' + i + ' of ' + pages, M, 291); doc.setTextColor(0); }
    doc.save('RNSpectraX_report.pdf');
  };

  /* ── Word (MHTML) ── */
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  window.downloadReportWord = async function () {
    var R = await collectReport(); if (!R) return;
    rxTrack('report-word');
    var images = [], add = function (src) { images.push(src.split(',')[1]); return 'image' + String(images.length).padStart(3, '0') + '.png'; };
    var img = function (src, w, h) { var ww = Math.min(620, w), hh = Math.round(ww * h / w); return '<p align="center"><img src="' + add(src) + '" width="' + ww + '" height="' + hh + '"></p>'; };
    var body = '<h1>' + esc(R.title) + '</h1><p class="sub">' + (R.mode === 'xy' ? 'XY analysis' : 'Raman / spectral analysis') + ' · ' + esc(R.date) + ' · RNSpectraX v3.4</p>' + img(R.figure.src, R.figure.w, R.figure.h);
    R.blocks.forEach(function (b) {
      if (b.type === 'heading') body += '<h2>' + esc(b.text) + '</h2>';
      else if (b.type === 'text') body += '<p>' + esc(b.text) + '</p>';
      else if (b.type === 'table') body += '<table>' + b.rows.map(function (r, i) { return '<tr>' + r.map(function (c) { return (i ? '<td>' : '<th>') + esc(c) + (i ? '</td>' : '</th>'); }).join('') + '</tr>'; }).join('') + '</table>';
      else if (b.type === 'image') body += img(b.src, b.w, b.h);
    });
    if (R.methods) body += '<h2>Methods</h2><p>' + esc(R.methods) + '</p>';
    body += '<h2>References</h2>' + R.refs.map(function (r) { return '<p class="ref">' + esc(r) + '</p>'; }).join('');
    var html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>' + esc(R.title) + '</title><style>' +
      'body{font-family:Calibri,Arial,sans-serif;font-size:11pt} h1{font-size:18pt} h2{font-size:13pt;margin-top:14pt} .sub{color:#555;font-size:9pt} table{border-collapse:collapse;font-size:8.5pt;margin:6pt 0} th,td{border:1px solid #bbb;padding:2pt 4pt;vertical-align:top} th{background:#eee} .ref{font-size:9pt;margin:2pt 0}</style></head><body>' + body + '</body></html>';
    var B = '----=_RNSpectraX_report', b64 = function (s) { return btoa(unescape(encodeURIComponent(s))).replace(/(.{76})/g, '$1\r\n'); };
    var mht = 'MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="' + B + '"; type="text/html"\r\n\r\n--' + B +
      '\r\nContent-Type: text/html; charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/report.htm\r\n\r\n' + b64(html) + '\r\n' +
      images.map(function (d, i) { return '--' + B + '\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\nContent-Location: file:///C:/image' + String(i + 1).padStart(3, '0') + '.png\r\n\r\n' + d.replace(/(.{76})/g, '$1\r\n') + '\r\n'; }).join('') + '--' + B + '--\r\n';
    downloadBlob(mht, 'RNSpectraX_report.doc', 'application/msword');
  };
})();
