/* ═══════════════════════════════════════════════════════════
   MY REFERENCE LIBRARY (🧬 Identify)
   Your own measured standards, matched alongside RamanBiolib. A spectrum is
   added exactly as Identify would see it (processed, residual baseline
   removed if that option is on, min–max scaled) on the library's 1 cm⁻¹
   grid, with its band list for the peak-match score. Kept in this browser
   only; export / import a .json file to move it or share it.
═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY = 'rnspx_user_library';

  function load() { try { var d = JSON.parse(localStorage.getItem(KEY) || '{}'); return Array.isArray(d.entries) ? d.entries : []; } catch (e) { return []; } }
  function save(entries) {
    try { localStorage.setItem(KEY, JSON.stringify({ format: 'rnspx-library', version: 1, entries: entries })); return true; }
    catch (e) { alert('Your browser could not store the library (' + e.message + '). Export it to a file instead.'); return false; }
  }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

  // the library entries in Identify's format, on the grid it uses
  window.userLibraryEntries = function (grid) {
    return load().map(function (u) {
      var y = new Float32Array(grid.length), i0 = Math.round(u.start - grid[0]);
      for (var k = 0; k < u.y.length; k++) { var i = i0 + k; if (i >= 0 && i < y.length) y[i] = u.y[k]; }
      return { id: 'u' + u.id, name: u.name, type: 'MyLibrary/' + (u.category || 'Measured'), doi: '', laser: u.laser || '', technique: 'Your measurement', origin: 'measured', sample: u.note || '', y: y, peaks: u.peaks || [], user: u };
    });
  };

  window.addToUserLibrary = async function () {
    var q = getIdentifyQuery();
    if (!q || q.x.length < 10) { alert('Load spectra and choose the spectrum to add in “Spectrum to identify”.'); return; }
    var name = (document.getElementById('libName').value || '').trim();
    if (!name) { alert('Type a name for this reference, e.g. “Glucose 1 M, 785 nm”.'); document.getElementById('libName').focus(); return; }
    var lib; try { lib = await loadReferenceLibrary(); } catch (e) { alert(e.message); return; }
    var g = lib.grid, ix = q.x.map(function (_, i) { return i; }).sort(function (a, b) { return q.x[a] - q.x[b]; });
    var qx = ix.map(function (i) { return q.x[i]; }), qy = ix.map(function (i) { return q.y[i]; });
    var lo = Math.max(g[0], qx[0]), hi = Math.min(g[g.length - 1], qx[qx.length - 1]);
    if (hi - lo < 100) { alert('This spectrum overlaps the library range (' + g[0] + '–' + g[g.length - 1] + ' cm⁻¹) over less than 100 cm⁻¹.'); return; }
    var i0 = Math.ceil(lo - g[0]), i1 = Math.floor(hi - g[0]), gx = Array.from(g.slice(i0, i1 + 1));
    var v = gx.map(function (x) { return interpolate(qx, qy, x); });
    if (document.getElementById('idBaseline').checked) { var b = rubberbandBaseline(gx, v); v = v.map(function (y, i) { return y - b[i]; }); }
    v = minMax(v);
    var peaks = runPeakDetectionAlgorithm(gx, v).map(function (i) { return gx[i]; });
    var entries = load();
    entries.push({ id: Date.now(), name: name, category: (document.getElementById('libCategory').value || '').trim(), laser: (document.getElementById('libLaser').value || '').trim(), note: (document.getElementById('libNote').value || '').trim(),
      added: new Date().toISOString().slice(0, 10), source: q.label, start: g[i0], y: v.map(function (y) { return Math.round(y * 1000) / 1000; }), peaks: peaks.map(function (p) { return Math.round(p * 10) / 10; }) });
    if (!save(entries)) return;
    document.getElementById('libName').value = '';
    renderUserLibraryCount();
    rxNotify('“' + name + '” added to your library (' + entries.length + ' reference' + (entries.length === 1 ? '' : 's') + ').');
    rxTrack('user-library-add');
  };

  window.renderUserLibraryCount = function () {
    var n = load().length, el = document.getElementById('libCount');
    if (el) el.textContent = n ? n + ' reference' + (n === 1 ? '' : 's') + ' in your library' : 'Your library is empty';
  };

  window.showUserLibrary = function () {
    var ov = document.getElementById('libOverlay');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'libOverlay'; ov.className = 'rx-modal';
      ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'libTitle');
      ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('is-open'); });
      document.body.appendChild(ov);
    }
    var entries = load();
    ov.innerHTML = '<div class="rx-modal-card" style="width:min(760px,100%)"><div class="rx-modal-head"><h2 id="libTitle">📚 My reference library</h2><button class="rx-modal-close" onclick="document.getElementById(\'libOverlay\').classList.remove(\'is-open\')" aria-label="Close">✕</button></div>' +
      '<div class="rx-modal-body"><div style="font-size:12px;color:var(--muted);margin:6px 0 10px;">Stored in this browser only. Export it to keep a copy, move it to another computer or share it with your group.</div>' +
      (entries.length ? '<div style="overflow-x:auto"><table class="peak-table"><thead><tr><th>Name</th><th>Category</th><th>Laser</th><th>Added</th><th>Bands</th><th></th></tr></thead><tbody>' +
        entries.map(function (u) { return '<tr><td><b>' + esc(u.name) + '</b><div style="font-size:11px;color:var(--muted)">' + esc(u.note || u.source || '') + '</div></td><td>' + esc(u.category || '—') + '</td><td>' + esc(u.laser || '—') + '</td><td>' + esc(u.added || '') + '</td><td style="font-size:11px">' + (u.peaks || []).slice(0, 6).map(Math.round).join(', ') + ((u.peaks || []).length > 6 ? '…' : '') + '</td><td><button class="btn btn-outline btn-sm" onclick="deleteUserLibraryEntry(' + u.id + ')">Delete</button></td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div style="padding:12px 0;color:var(--muted)">No references yet. In Identify, choose a spectrum, type a name and press “Add to my library”.</div>') +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">' +
      '<button class="btn btn-outline btn-sm" onclick="document.getElementById(\'libImport\').click()">↑ Import .json</button>' +
      '<button class="btn btn-outline btn-sm" onclick="exportUserLibrary()"' + (entries.length ? '' : ' disabled') + '>↓ Export .json</button></div>' +
      '<input type="file" id="libImport" accept=".json" style="display:none" onchange="importUserLibrary(event)"></div></div>';
    ov.classList.add('is-open');
  };

  window.deleteUserLibraryEntry = function (id) {
    var entries = load(), u = entries.find(function (e) { return e.id === id; });
    if (!u || !confirm('Delete “' + u.name + '” from your library?')) return;
    save(entries.filter(function (e) { return e.id !== id; })); renderUserLibraryCount(); showUserLibrary();
  };
  window.exportUserLibrary = function () {
    downloadBlob(JSON.stringify({ format: 'rnspx-library', version: 1, exported: new Date().toISOString(), entries: load() }), 'RNSpectraX_my_library.json', 'application/json');
  };
  window.importUserLibrary = function (e) {
    var file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      var d; try { d = JSON.parse(r.result); } catch (err) { alert('This is not a library file (invalid JSON).'); return; }
      if (!d || d.format !== 'rnspx-library' || !Array.isArray(d.entries)) { alert('This is not a RNSpectraX library file.'); return; }
      var have = load(), ids = new Set(have.map(function (u) { return u.id; })), added = 0;
      d.entries.forEach(function (u) { if (u && u.name && Array.isArray(u.y) && Number.isFinite(u.start) && !ids.has(u.id)) { have.push(u); added++; } });
      if (save(have)) { renderUserLibraryCount(); showUserLibrary(); rxNotify(added + ' reference' + (added === 1 ? '' : 's') + ' imported.'); }
    };
    r.readAsText(file);
  };

  document.addEventListener('DOMContentLoaded', function () { renderUserLibraryCount(); });
})();
