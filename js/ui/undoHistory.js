/* ═══════════════════════════════════════════════════════════
   UNDO / REDO (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, and the ↶ ↷ buttons)
   One timeline for the whole app:
   • settings — any control changed by the user, or by a button such as
     Quick grouping or a journal preset. A step is every control that
     changed since the previous step, so one click that changes several
     boxes is undone in one go.
   • annotations — each add / move / delete / restyle of a text, arrow,
     label, line or region (annotations.js reports these via noteAnnot).
   Undoing a setting puts the old values back and redraws the plot. Loaded
   spectra themselves are not part of the history (removing a file is not
   undone). Typing inside a text box keeps the browser's own text undo.
═══════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var LIMIT = 200;
  var undoStack = [], redoStack = [];
  var last = null, suppress = false, timer = null, ready = false;
  // never part of the history: dialogs, the label-text box, file pickers
  var SKIP_ID = /^(methodsTextBox|citeApa|citeBib|annotText|xyAnnotText|projectFileInput|fileInput|xyFileInput)$/;
  // handlers that would redo their own work (apply a preset, re-tick datasets)
  var NO_REPLAY = /applyJournalPreset|setXYQuantity|openProjectFile|calibrateShift|updateXYHints/;

  function tracked(el) {
    if (!el.id || SKIP_ID.test(el.id)) return false;
    if (el.type === 'file' || el.type === 'button' || el.type === 'submit') return false;
    if (el.hasAttribute('data-mirror')) return false;            // its source is tracked
    if (/^(ocean-pk-|pk-|xy-pk-|cmp-)/.test(el.id)) return false;   // peak-table cells are plot output, rebuilt on every plot
    if (el.closest('#methodsOverlay, #citeOverlay')) return false;
    return true;
  }
  function val(el) { return (el.type === 'checkbox' || el.type === 'radio') ? el.checked : el.value; }
  function snapshot() {
    var o = {};
    document.querySelectorAll('input[id], select[id], textarea[id]').forEach(function (el) { if (tracked(el)) o[el.id] = val(el); });
    return o;
  }

  function labelOf(id) {
    var el = document.getElementById(id); if (!el) return id;
    var f = el.closest('.field'), l = f && f.querySelector('label');
    var t = (l && l.textContent) || (el.closest('label') && el.closest('label').textContent) || el.title || id;
    return t.replace(/\s+/g, ' ').trim().slice(0, 40);
  }
  function describe(step) {
    if (step.kind === 'annot') return 'annotation';
    if (step.label) return step.label;
    var ids = Object.keys(step.changes);
    return labelOf(ids[0]) + (ids.length > 1 ? ' (+' + (ids.length - 1) + ' more)' : '');
  }

  // record what changed since the previous step
  function commit() {
    timer = null;
    if (!ready || suppress) return;
    var now = snapshot(), changes = {};
    Object.keys(now).forEach(function (id) {
      // controls that just appeared (a new file card) are not a change
      if (last && Object.prototype.hasOwnProperty.call(last, id) && last[id] !== now[id]) changes[id] = { from: last[id], to: now[id] };
    });
    last = now;
    if (!Object.keys(changes).length) return;
    push({ kind: 'settings', changes: changes });
  }
  function push(step) {
    undoStack.push(step); if (undoStack.length > LIMIT) undoStack.shift();
    redoStack = [];
    updateButtons();
  }
  function schedule() { if (!ready || suppress) return; clearTimeout(timer); timer = setTimeout(commit, 60); }

  function setValue(el, v) { if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!v; else el.value = v; }

  function applySettings(changes, dir) {
    suppress = true;
    var ids = Object.keys(changes), touched = [];
    ids.forEach(function (id) { var el = document.getElementById(id); if (el) { setValue(el, changes[id][dir]); touched.push(el); } });
    // let each control's own handler update the panel (show the right parameter
    // fields, linked boxes, slider read-outs) — except handlers that would redo work
    touched.forEach(function (el) {
      var ch = el.getAttribute('onchange') || '', inp = el.getAttribute('oninput') || '';
      if (ch && !NO_REPLAY.test(ch)) el.dispatchEvent(new Event('change', { bubbles: true }));
      else if (inp && !NO_REPLAY.test(inp)) el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    document.querySelectorAll('[data-mirror]').forEach(function (m) {
      var src = document.getElementById(m.getAttribute('data-mirror')); if (!src) return;
      if (m.type === 'checkbox') m.checked = src.checked; else m.value = src.value;
    });
    // the XY data-type badge (its own handler would also rewrite the axis labels)
    var dt = document.getElementById('xyDataType'), badge = document.getElementById('xyTypeBadge');
    if (dt && badge && typeof XY_HINTS !== 'undefined' && XY_HINTS[dt.value]) badge.textContent = XY_HINTS[dt.value].badge;
    if (typeof updateLegendSlidersText === 'function') updateLegendSlidersText();
    if (typeof updateXYLegendSlidersText === 'function') updateXYLegendSlidersText();
    // redraw the workspace(s) whose settings changed, if they have a plot
    var inXY = touched.some(function (el) { return el.closest('#xyMode'); });
    var inOcean = touched.some(function (el) { return !el.closest('#xyMode'); });
    try {
      if (inOcean && document.getElementById('plot-wrapper').data && typeof plotSpectrum === 'function') plotSpectrum();
      if (inXY && document.getElementById('xy-plot-wrapper').data && typeof plotXY === 'function') plotXY();
    } catch (e) { /* a plot that cannot be drawn with these settings simply stays as it is */ }
    document.body.dispatchEvent(new Event('change', { bubbles: true }));   // session memory saves
    setTimeout(function () { last = snapshot(); suppress = false; }, 0);
  }

  function applyAnnot(step, state) {
    var s = JSON.parse(state);
    customAnnotations[step.mode] = s.a; customShapesStore[step.mode] = s.s;
    if (typeof annotSelection !== 'undefined') annotSelection[step.mode] = null;
    if (typeof replotCurrentMode === 'function') replotCurrentMode(step.mode);
  }
  function annotState(mode) { return JSON.stringify({ a: customAnnotations[mode], s: customShapesStore[mode] }); }

  function undo() {
    commit();                                   // a pending change counts as the latest step
    var step = undoStack.pop();
    if (!step) { rxNotify('Nothing to undo'); return; }
    if (step.kind === 'annot') { step.after = annotState(step.mode); applyAnnot(step, step.before); }
    else applySettings(step.changes, 'from');
    redoStack.push(step); updateButtons();
    rxNotify('↶ Undone: ' + describe(step));
  }
  function redo() {
    var step = redoStack.pop();
    if (!step) { rxNotify('Nothing to redo'); return; }
    if (step.kind === 'annot') applyAnnot(step, step.after);
    else applySettings(step.changes, 'to');
    undoStack.push(step); updateButtons();
    rxNotify('↷ Redone: ' + describe(step));
  }

  function updateButtons() {
    var u = document.getElementById('rxUndoBtn'), r = document.getElementById('rxRedoBtn');
    if (u) { u.disabled = !undoStack.length; u.title = undoStack.length ? 'Undo: ' + describe(undoStack[undoStack.length - 1]) + ' (Ctrl+Z)' : 'Nothing to undo (Ctrl+Z)'; }
    if (r) { r.disabled = !redoStack.length; r.title = redoStack.length ? 'Redo: ' + describe(redoStack[redoStack.length - 1]) + ' (Ctrl+Y)' : 'Nothing to redo (Ctrl+Y)'; }
  }

  // ↺ Restore default settings: every setting back to the value it has in a
  // fresh copy of the app. Loaded data, pasted values, the labels / colours /
  // groups on file cards and annotations are kept. One undoable step.
  var DATA_ID = /^(xyXvals|xyYvals|xyYerr|xyXerr|xyName|xyColor|xyRight|xyColText|xyColName)\d*$/;
  function defaultOf(el) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.defaultChecked;
    if (el.tagName === 'SELECT') {
      var d = Array.prototype.find.call(el.options, function (o) { return o.defaultSelected; }) || el.options[0];
      return d ? d.value : '';
    }
    return el.defaultValue;
  }
  function restoreDefaults() {
    commit();
    var changes = {};
    document.querySelectorAll('input[id], select[id], textarea[id]').forEach(function (el) {
      if (!tracked(el) || DATA_ID.test(el.id) || el.closest('#spectrumControls, #xyFileCards, #extraXYDatasets')) return;
      var d = defaultOf(el), now = val(el);
      if (d !== now) changes[el.id] = { from: now, to: d };
    });
    var n = Object.keys(changes).length;
    if (!n) { rxNotify('All settings are already at their defaults'); return; }
    if (!confirm('Restore all ' + n + ' changed setting' + (n === 1 ? '' : 's') + ' to their defaults?\n\nYour loaded spectra, file labels/groups and annotations are kept. You can undo this with Ctrl+Z.')) return;
    applySettings(changes, 'to');
    push({ kind: 'settings', changes: changes, label: 'Restore default settings' });
    if (typeof legendNameOverrides !== 'undefined') { legendNameOverrides.ocean = {}; legendNameOverrides.xy = {}; }
    rxNotify('↺ ' + n + ' setting' + (n === 1 ? '' : 's') + ' restored to defaults (Ctrl+Z to undo)');
    rxTrack('restore-defaults');
  }
  window.rxRestoreDefaults = restoreDefaults;
  // settings of a mode that differ from their defaults (for export headers and share links)
  window.rxSettingsDiff = function (mode) {
    var out = {};
    modeRoot(mode).querySelectorAll('input[id], select[id], textarea[id]').forEach(function (el) {
      if (!tracked(el) || DATA_ID.test(el.id) || el.type === 'hidden' || el.closest('#spectrumControls, #xyFileCards, #extraXYDatasets, .annot-toolbar')) return;
      var d = defaultOf(el), now = val(el);
      if (d !== now) out[el.id] = now;
    });
    return out;
  };

  // ── Recipes: named sets of settings for one workspace (Raman or XY) ──
  // Only processing / analysis / style settings are stored — never data,
  // pasted values, file labels or groups. Applying one is a single undoable step.
  var RKEY = 'rnspx_recipes';
  function recipes() { try { var d = JSON.parse(localStorage.getItem(RKEY) || '{}'); return d && typeof d === 'object' && d.list ? d.list : []; } catch (e) { return []; } }
  function saveRecipes(list) { try { localStorage.setItem(RKEY, JSON.stringify({ format: 'rnspx-recipes', version: 1, list: list })); return true; } catch (e) { alert('Your browser could not store the recipe (' + e.message + ').'); return false; } }
  function modeRoot(mode) { return document.getElementById(mode === 'xy' ? 'xyMode' : 'oceanMode'); }
  function settingsOf(mode) {
    var out = {};
    modeRoot(mode).querySelectorAll('input[id], select[id], textarea[id]').forEach(function (el) {
      if (!tracked(el) || DATA_ID.test(el.id) || el.type === 'hidden' || el.closest('#spectrumControls, #xyFileCards, #extraXYDatasets, .annot-toolbar')) return;
      out[el.id] = val(el);
    });
    return out;
  }
  function modeName(m) { return m === 'xy' ? 'XY' : 'Raman'; }
  window.rxSaveRecipe = function () {
    var mode = currentMode === 'xy' ? 'xy' : 'ocean';
    var name = (prompt('Name for this ' + modeName(mode) + ' recipe (e.g. "SERS bacteria", "Amide I fit"):', '') || '').trim();
    if (!name) return;
    var list = recipes().filter(function (r) { return !(r.name === name && r.mode === mode); });
    list.push({ name: name, mode: mode, saved: new Date().toISOString().slice(0, 10), values: settingsOf(mode) });
    if (saveRecipes(list)) { rxNotify('Recipe “' + name + '” saved (' + modeName(mode) + ').'); rxTrack('recipe-save'); }
  };
  window.rxApplyRecipe = function (i) {
    var r = recipes()[i]; if (!r) return;
    commit();
    if ((currentMode === 'xy' ? 'xy' : 'ocean') !== r.mode && typeof setMode === 'function') setMode(r.mode);
    var changes = {};
    Object.keys(r.values).forEach(function (id) { var el = document.getElementById(id); if (el && tracked(el) && val(el) !== r.values[id]) changes[id] = { from: val(el), to: r.values[id] }; });
    var n = Object.keys(changes).length;
    if (!n) { rxNotify('The settings already match “' + r.name + '”.'); return; }
    applySettings(changes, 'to');
    push({ kind: 'settings', changes: changes, label: 'Recipe “' + r.name + '”' });
    rxNotify('Recipe “' + r.name + '” applied: ' + n + ' setting' + (n === 1 ? '' : 's') + ' changed (Ctrl+Z undoes it).');
    rxTrack('recipe-apply');
  };
  window.rxDeleteRecipe = function (i) {
    var list = recipes(); if (!list[i] || !confirm('Delete the recipe “' + list[i].name + '”?')) return;
    list.splice(i, 1); saveRecipes(list); rxRecipeManager();
  };
  window.rxExportRecipes = function () { downloadBlob(JSON.stringify({ format: 'rnspx-recipes', version: 1, list: recipes() }, null, 1), 'RNSpectraX_recipes.json', 'application/json'); };
  window.rxImportRecipes = function (e) {
    var file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var d; try { d = JSON.parse(rd.result); } catch (err) { alert('This is not a recipe file (invalid JSON).'); return; }
      if (!d || d.format !== 'rnspx-recipes' || !Array.isArray(d.list)) { alert('This is not a RNSpectraX recipe file.'); return; }
      var list = recipes(), n = 0;
      d.list.forEach(function (r) { if (r && r.name && r.values && (r.mode === 'xy' || r.mode === 'ocean')) { list = list.filter(function (q) { return !(q.name === r.name && q.mode === r.mode); }); list.push(r); n++; } });
      if (saveRecipes(list)) { rxRecipeManager(); rxNotify(n + ' recipe' + (n === 1 ? '' : 's') + ' imported.'); }
    };
    rd.readAsText(file);
  };
  function escH(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
  // the drop-down list, rebuilt each time it opens
  window.rxRenderRecipeMenu = function () {
    var box = document.getElementById('rxRecipeItems'); if (!box) return;
    var list = recipes(), mode = currentMode === 'xy' ? 'xy' : 'ocean';
    box.innerHTML = (list.length ? list.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) { return (a.r.mode !== mode) - (b.r.mode !== mode); }).map(function (o) {
      return '<button type="button" class="rx-menu-item" onclick="rxApplyRecipe(' + o.i + ')" title="Apply this recipe (saved ' + escH(o.r.saved) + ')">▶ ' + escH(o.r.name) + ' <span style="color:var(--hint);font-size:11px">· ' + modeName(o.r.mode) + '</span></button>';
    }).join('') : '<div style="font-size:12px;color:var(--hint);padding:6px 10px;">No recipes yet</div>') +
      '<div style="border-top:1px solid var(--border);margin:4px 0"></div>' +
      '<button type="button" class="rx-menu-item" onclick="rxSaveRecipe()">＋ Save current settings as a recipe…</button>' +
      '<button type="button" class="rx-menu-item" onclick="rxRecipeManager()">Manage, export, import…</button>';
  };
  window.rxRecipeManager = function () {
    var ov = document.getElementById('recipeOverlay');
    if (!ov) { ov = document.createElement('div'); ov.id = 'recipeOverlay'; ov.className = 'rx-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.addEventListener('click', function (e) { if (e.target === ov) ov.classList.remove('is-open'); }); document.body.appendChild(ov); }
    var list = recipes();
    ov.innerHTML = '<div class="rx-modal-card" style="width:min(640px,100%)"><div class="rx-modal-head"><h2>📋 Recipes</h2><button class="rx-modal-close" onclick="document.getElementById(\'recipeOverlay\').classList.remove(\'is-open\')" aria-label="Close">✕</button></div><div class="rx-modal-body">' +
      '<div style="font-size:12px;color:var(--muted);margin:6px 0 10px;">A recipe is the processing, analysis and style settings of one workspace, saved under a name. Applying it changes only those settings (Ctrl+Z undoes it). Stored in this browser; export to share with your group.</div>' +
      (list.length ? '<table class="peak-table"><thead><tr><th>Name</th><th>Workspace</th><th>Saved</th><th>Settings</th><th></th></tr></thead><tbody>' + list.map(function (r, i) {
        return '<tr><td><b>' + escH(r.name) + '</b></td><td>' + modeName(r.mode) + '</td><td>' + escH(r.saved) + '</td><td>' + Object.keys(r.values).length + '</td><td style="white-space:nowrap"><button class="btn btn-outline btn-sm" onclick="rxApplyRecipe(' + i + ');document.getElementById(\'recipeOverlay\').classList.remove(\'is-open\')">Apply</button> <button class="btn btn-outline btn-sm" onclick="rxDeleteRecipe(' + i + ')">Delete</button></td></tr>';
      }).join('') + '</tbody></table>' : '<div style="padding:10px 0;color:var(--muted)">No recipes yet. Set up the processing you like, then Recipes ▾ → Save current settings as a recipe.</div>') +
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn btn-outline btn-sm" onclick="document.getElementById(\'recipeImport\').click()">↑ Import .json</button><button class="btn btn-outline btn-sm" onclick="rxExportRecipes()"' + (list.length ? '' : ' disabled') + '>↓ Export .json</button></div>' +
      '<input type="file" id="recipeImport" accept=".json" style="display:none" onchange="rxImportRecipes(event)"></div></div>';
    ov.classList.add('is-open');
  };

  window.rxUndo = undo;
  window.rxRedo = redo;
  window.rxHistory = {
    // annotations.js calls this with the state *before* each annotation change
    noteAnnot: function (mode, before) { if (!suppress) push({ kind: 'annot', mode: mode, before: before }); },
    // a fresh start (after opening a project)
    reset: function () { undoStack = []; redoStack = []; last = snapshot(); updateButtons(); },
    size: function () { return { undo: undoStack.length, redo: redoStack.length }; },
    // what each step holds, newest last (for checking)
    list: function () { return undoStack.map(function (st) { return st.kind === 'annot' ? 'annotation' : Object.keys(st.changes).map(function (id) { return id + ': ' + st.changes[id].from + ' → ' + st.changes[id].to; }).join('; '); }); }
  };

  document.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    var k = (e.key || '').toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    var t = e.target, tag = (t.tagName || '').toLowerCase();
    // inside a text box the browser's own text undo applies
    if (t.isContentEditable || tag === 'textarea' || (tag === 'input' && /^(text|search|email|url|number|tel|password)$/.test(t.type))) return;
    e.preventDefault();
    if (k === 'y' || (k === 'z' && e.shiftKey)) redo(); else undo();
  });

  document.addEventListener('DOMContentLoaded', function () {
    document.addEventListener('change', schedule, true);
    document.addEventListener('click', function () { setTimeout(schedule, 0); });   // after the button's own work
    // "Default settings" right after Collapse in the layout bar
    var collapse = document.getElementById('collapseBtn');
    if (collapse) collapse.insertAdjacentHTML('afterend',
      '<button class="rx-hist-btn" id="rxDefaultsBtn" onclick="rxRestoreDefaults()" style="margin-left:6px" title="Put every setting back to its default in one click. Loaded data, file labels/groups and annotations are kept; Ctrl+Z undoes it.">⟲ Default settings</button>' +
      '<details class="rx-menu" id="rxRecipeMenu" style="margin-left:6px" ontoggle="if(this.open)rxRenderRecipeMenu()"><summary class="rx-hist-btn" title="Save the current settings under a name, or apply a saved set in one click">📋 Recipes ▾</summary><div class="rx-menu-pop" id="rxRecipeItems" style="left:0;right:auto;min-width:260px"></div></details>');
    // the ↶ ↷ buttons in the layout bar, before Reset
    var reset = document.querySelector('#layoutToolbar .layout-reset-btn');
    if (reset) {
      reset.insertAdjacentHTML('beforebegin',
        '<button class="rx-hist-btn" id="rxUndoBtn" onclick="rxUndo()" disabled>↶ Undo</button>' +
        '<button class="rx-hist-btn" id="rxRedoBtn" onclick="rxRedo()" disabled>↷ Redo</button>');
    }
    // start recording once the saved session has been restored
    setTimeout(function () { last = snapshot(); ready = true; updateButtons(); }, 300);
    // a shared settings link (#s=…) is applied after that, as one undoable step
    if (/^#s=/.test(location.hash)) setTimeout(function () { applyShareHash(location.hash.slice(3)); }, 600);
  });
  window.addEventListener('hashchange', function () { if (/^#s=/.test(location.hash)) applyShareHash(location.hash.slice(3)); });

  /* ---------- settings in a shareable link ----------
     Only the settings that differ from the defaults are sent, compressed
     (deflate) and base64url-encoded in the part after "#", which browsers do
     not send to any server. Data files are never part of the link. */
  function b64url(bytes) { var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(t) { t = t.replace(/-/g, '+').replace(/_/g, '/'); while (t.length % 4) t += '='; var s = atob(t), b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
  function pipe(bytes, Stream, fmt) { return new Response(new Blob([bytes]).stream().pipeThrough(new Stream(fmt))).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function encodeShare(obj) {
    var raw = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'undefined') return Promise.resolve('j' + b64url(raw));
    return pipe(raw, CompressionStream, 'deflate-raw').then(function (z) { return 'z' + b64url(z); }, function () { return 'j' + b64url(raw); });
  }
  function decodeShare(code) {
    var kind = code.charAt(0), bytes = unb64url(code.slice(1));
    var p = kind === 'z' ? pipe(bytes, DecompressionStream, 'deflate-raw') : Promise.resolve(bytes);
    return p.then(function (b) { return JSON.parse(new TextDecoder().decode(b)); });
  }
  window.rxShareLink = function () {
    var mode = currentMode === 'xy' ? 'xy' : 'ocean';
    var diff = window.rxSettingsDiff(mode);
    encodeShare({ v: 1, m: mode, s: diff }).then(function (code) {
      var url = location.href.replace(/#.*$/, '') + '#s=' + code;
      var n = Object.keys(diff).length;
      var done = function () { rxNotify('🔗 Link copied: it opens RNSpectraX in ' + modeName(mode) + ' mode with your ' + n + ' changed setting' + (n === 1 ? '' : 's') + '. Data files are not included.'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link:', url); });
      else prompt('Copy this link:', url);
      window.rxLastShareLink = url;
      rxTrack('share-link');
    });
  };
  function applyShareHash(code) {
    decodeShare(code).then(function (o) {
      if (!o || !o.s || (o.m !== 'xy' && o.m !== 'ocean')) throw new Error('bad link');
      commit();
      if ((currentMode === 'xy' ? 'xy' : 'ocean') !== o.m && typeof setMode === 'function') setMode(o.m);
      var changes = {};
      // settings of the shared mode: the link's values, everything else back to its default
      modeRoot(o.m).querySelectorAll('input[id], select[id], textarea[id]').forEach(function (el) {
        if (!tracked(el) || DATA_ID.test(el.id) || el.type === 'hidden' || el.closest('#spectrumControls, #xyFileCards, #extraXYDatasets, .annot-toolbar')) return;
        var want = Object.prototype.hasOwnProperty.call(o.s, el.id) ? o.s[el.id] : defaultOf(el);
        if (val(el) !== want) changes[el.id] = { from: val(el), to: want };
      });
      var n = Object.keys(changes).length;
      if (n) { applySettings(changes, 'to'); push({ kind: 'settings', changes: changes, label: 'Shared link settings' }); }
      history.replaceState(null, '', location.href.replace(/#.*$/, ''));
      rxNotify('🔗 Settings from the shared link applied (' + Object.keys(o.s).length + ' changed from defaults). Load your data to use them; Ctrl+Z undoes it.');
      rxTrack('share-link-open');
    }).catch(function () { rxNotify('This settings link could not be read (it may be cut short).'); });
  }
  window.rxApplyShareHash = applyShareHash;
})();
