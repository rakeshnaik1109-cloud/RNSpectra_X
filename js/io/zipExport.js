/* ═══════════════════════════════════════════════════════════
   BATCH EXPORT AND CSV PROVENANCE
   • Every CSV the app writes can start with "#" comment lines naming the
     software, date, files, the Methods text and every setting changed from
     its default, so a file documents how it was made (Export menu toggle).
   • "All files as .zip": every loaded spectrum (Raman: all processing stages;
     XY: the processed dataset) as its own CSV, plus a settings file.
   The ZIP writer is a minimal "stored" (uncompressed) ZIP with UTF-8 names.
═══════════════════════════════════════════════════════════ */

const CSV_PROV_KEY = "rnspx_csv_header";
function csvProvenanceOn() { try { return localStorage.getItem(CSV_PROV_KEY) !== "0"; } catch (e) { return true; } }
function setCsvProvenance(on) {
  try { localStorage.setItem(CSV_PROV_KEY, on ? "1" : "0"); } catch (e) {}
  document.querySelectorAll(".csvProvToggle").forEach(cb => { cb.checked = !!on; });
}

function provenanceLines() {
  const mode = (typeof currentMode !== "undefined" && currentMode === "xy") ? "xy" : "ocean";
  const clean = s => String(s == null ? "" : s).replace(/[\r\n]+/g, " ").replace(/,/g, ";").trim();
  const lines = [`# RNSpectraX v3.4 export · ${new Date().toISOString().replace("T", " ").slice(0, 19)} UTC · ${mode === "xy" ? "XY" : "Raman / spectral"} mode`];
  const names = mode === "xy" ? Object.values(typeof xyFileNames !== "undefined" ? xyFileNames : {}) : Object.values(typeof oceanFileNames !== "undefined" ? oceanFileNames : {});
  const uniq = [...new Set(names)];
  if (uniq.length) lines.push("# Files: " + clean(uniq.slice(0, 40).join(" | ") + (uniq.length > 40 ? ` | … (${uniq.length} in all)` : "")));
  try {
    const m = mode === "xy" ? buildXYMethods() : buildRamanMethods();
    if (m && m.text) lines.push("# Methods: " + clean(m.text));
  } catch (e) {}
  if (typeof rxSettingsDiff === "function") {
    const d = rxSettingsDiff(mode), keys = Object.keys(d);
    lines.push("# Settings changed from defaults: " + (keys.length ? clean(keys.map(k => `${k}=${d[k]}`).join("; ")) : "none"));
  }
  lines.push("# Cite: Naik R. & Srivastava S. K. (2026). RNSpectraX v3.4. Zenodo. https://doi.org/10.5281/zenodo.23593680");
  return lines.join("\n") + "\n";
}

function withProvenance(csv) {
  const s = String(csv);
  return csvProvenanceOn() && !s.startsWith("# RNSpectraX") ? provenanceLines() + s : s;
}

// every .csv download goes through here
(function () {
  const plain = downloadBlob;
  downloadBlob = function (content, filename, type) {
    if (/\.csv$/i.test(filename) && typeof content === "string") content = withProvenance(content);
    return plain(content, filename, type);
  };
})();

/* ---------- minimal ZIP (stored) ---------- */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

function makeZip(files) {   // files: [{ name, data: string | Uint8Array }]
  const enc = new TextEncoder(), parts = [], central = [];
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  files.forEach(f => {
    const name = enc.encode(f.name), data = typeof f.data === "string" ? enc.encode(f.data) : f.data, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  });
  const cdSize = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

function safeName(s, used) {
  let b = String(s || "data").replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80) || "data", n = b, k = 2;
  while (used.has(n.toLowerCase())) n = `${b}_${k++}`;
  used.add(n.toLowerCase()); return n;
}

function downloadAllZip(mode) {
  mode = mode || ((typeof currentMode !== "undefined" && currentMode === "xy") ? "xy" : "ocean");
  const files = [], used = new Set();
  if (mode === "ocean") {
    const act = spectra.filter(s => s != null);
    if (!act.length) { alert("Load spectra first."); return; }
    act.forEach((spec, idx) => {
      const gIdx = spec.gIdx ?? idx;
      const label = document.getElementById("label" + gIdx)?.value || oceanFileNames[gIdx] || `Spectrum_${idx + 1}`;
      const group = document.getElementById("group" + gIdx)?.value || "";
      const p = processSpec(spec), hasDeriv = p.normalized !== p.yy;
      let csv = `# Label: ${String(label).replace(/,/g, ";")} · Group: ${String(group).replace(/,/g, ";")} · Source file: ${String(oceanFileNames[gIdx] || "").replace(/,/g, ";")}\n`;
      csv += "X,Raw,Despiked,Baseline,BaselineCorrected,Smoothed," + (hasDeriv ? "Normalized,Derivative_Final" : "Normalized_Final") + "\n";
      for (let i = 0; i < p.xx.length; i++) {
        const row = [p.xx[i], p.raw[i] ?? "", p.despiked ? p.despiked[i] ?? "" : "", p.baseline ? p.baseline[i] ?? "" : "", p.corrected ? p.corrected[i] ?? "" : "", p.smoothed ? p.smoothed[i] ?? "" : "", (hasDeriv ? p.normalized[i] : p.yy[i]) ?? ""];
        if (hasDeriv) row.push(p.yy[i] ?? "");
        csv += row.join(",") + "\n";
      }
      files.push({ name: (group ? safeName(group, new Set()) + "/" : "") + safeName(label, used) + ".csv", data: withProvenance(csv) });
    });
  } else {
    const raw = gatherXYDatasets().filter(ds => ds.x.length && ds.y.length);
    if (!raw.length) { alert("Load or paste XY data first."); return; }
    processXYDatasets(raw).forEach(ds => {
      let csv = "X,Y" + (ds.ey ? ",Yerr" : "") + (ds.ex ? ",Xerr" : "") + "\n";
      ds.x.forEach((xv, i) => { csv += [xv, ds.y[i]].concat(ds.ey ? [ds.ey[i]] : []).concat(ds.ex ? [ds.ex[i]] : []).join(",") + "\n"; });
      files.push({ name: (ds.group ? safeName(ds.group, new Set()) + "/" : "") + safeName(ds.name, used) + ".csv", data: withProvenance(csv) });
    });
  }
  const readme = provenanceLines().replace(/^# /gm, "") + `\n${files.length} file${files.length === 1 ? "" : "s"}${mode === "ocean" ? ", one per spectrum, with every processing stage (Raw → Normalized/Derivative)" : ", one per dataset, processed as plotted"}. Folders are the groups.\n`;
  files.unshift({ name: "README_settings.txt", data: readme });
  const a = document.createElement("a"); a.href = URL.createObjectURL(makeZip(files));
  a.download = `RNSpectraX_${mode === "xy" ? "XY" : "Raman"}_all_${new Date().toISOString().slice(0, 10)}.zip`; a.click();
  rxNotify && rxNotify(`${files.length - 1} file${files.length === 2 ? "" : "s"} exported as one .zip`);
  rxTrack && rxTrack("export-zip-" + mode);
}

document.addEventListener("DOMContentLoaded", () => { setCsvProvenance(csvProvenanceOn()); });
