/* ═══════════════════════════════════════════════════════════
   VENDOR BINARY FORMATS
   • Renishaw WiRE .wdf — single spectra, series and maps
   • Bruker OPUS (.0, .1, … ) — absorbance, sample or reference spectra
   Both are little-endian block formats; only the documented, stable parts
   are read (spectral data, X axis, map positions, laser line, title).
═══════════════════════════════════════════════════════════ */

const WDF_UNITS = { 0: "", 1: "Raman shift (cm⁻¹)", 2: "Wavenumber (cm⁻¹)", 3: "Wavelength (nm)", 4: "Energy (eV)", 5: "µm", 6: "Counts", 12: "Time (s)", 16: "Pixels", 19: "Degrees" };

function isWdfBuffer(buf) {
  return buf.byteLength >= 512 && String.fromCharCode(...new Uint8Array(buf, 0, 4)) === "WDF1";
}

function u64(dv, at) { return dv.getUint32(at, true) + dv.getUint32(at + 4, true) * 4294967296; }
function asciiAt(bytes, at, len) {
  let s = ""; for (let i = 0; i < len && at + i < bytes.length; i++) { const c = bytes[at + i]; if (!c) break; s += String.fromCharCode(c); }
  return s;
}
function utf8At(bytes, at, len) {
  const end = Math.min(bytes.length, at + len); let stop = at; while (stop < end && bytes[stop]) stop++;
  try { return new TextDecoder("utf-8").decode(bytes.subarray(at, stop)); } catch (e) { return asciiAt(bytes, at, len); }
}

// Returns { spectra: [{ x, y, pos: {x, y} | null }], title, laserNm, xUnit, map: {w, h} | null }
function parseWdf(buf) {
  if (!isWdfBuffer(buf)) throw new Error("not a WiRE .wdf file");
  const dv = new DataView(buf), bytes = new Uint8Array(buf), blocks = {};
  for (let pos = 0; pos + 16 <= buf.byteLength;) {
    const name = asciiAt(bytes, pos, 4), size = u64(dv, pos + 8);
    if (name.length < 4 || !/^[\x20-\x7e]{4}$/.test(name) || size < 16) break;
    if (!blocks[name]) blocks[name] = { pos, size };
    pos += size;
  }
  if (!blocks.DATA || !blocks.XLST) throw new Error("the file has no spectral data (DATA / XLST blocks missing)");
  const npts = dv.getUint32(0x3C, true), capacity = u64(dv, 0x40), count = u64(dv, 0x48);
  const xlen = dv.getUint32(0x58, true), nOrigin = dv.getUint32(0x5C, true);
  const laserWn = dv.getFloat32(0x98 + 4, true);
  const title = utf8At(bytes, 0xF0, 0x200 - 0xF0).trim();
  // X axis
  const xb = blocks.XLST.pos + 0x10, xUnitCode = dv.getUint32(xb + 4, true);
  const nx = xlen || npts;
  let x = Array.from({ length: nx }, (_, i) => dv.getFloat32(xb + 8 + 4 * i, true));
  const laserNm = laserWn > 0 ? 1e7 / laserWn : NaN;
  let xUnit = WDF_UNITS[xUnitCode] || "";
  // a wavelength axis is converted to Raman shift when the laser line is known
  if (xUnitCode === 3 && Number.isFinite(laserNm)) { x = x.map(l => laserWn - 1e7 / l); xUnit = WDF_UNITS[1] + " (from nm)"; }
  // spectra
  const db = blocks.DATA.pos + 0x10, avail = Math.floor((blocks.DATA.size - 0x10) / (4 * npts));
  const n = Math.max(0, Math.min(count || avail, avail));
  // map / series positions from the origin list (X, Y as doubles)
  let px = null, py = null;
  if (blocks.ORGN && nOrigin) {
    let cur = blocks.ORGN.pos + 0x14;
    const inc = 0x18 + 8 * capacity;
    for (let k = 0; k < nOrigin; k++) {
      if (cur + 0x18 + 8 * n > buf.byteLength) break;
      const type = dv.getUint32(cur, true) & 0x7fffffff;
      if (type === 3 || type === 4) {
        const arr = Array.from({ length: n }, (_, i) => dv.getFloat64(cur + 0x18 + 8 * i, true));
        if (type === 3) px = arr; else py = arr;
      }
      cur += inc;
    }
  }
  let map = null;
  if (blocks.WMAP && blocks.WMAP.size >= 0x38) {
    const w = dv.getUint32(blocks.WMAP.pos + 0x30, true), h = dv.getUint32(blocks.WMAP.pos + 0x34, true);
    if (w > 0 && h > 0) map = { w, h };
  }
  const spectra = [];
  for (let s = 0; s < n; s++) {
    const y = new Array(npts);
    for (let i = 0; i < npts; i++) y[i] = dv.getFloat32(db + 4 * (s * npts + i), true);
    spectra.push({ x: x.slice(0, npts), y, pos: px && py ? { x: px[s], y: py[s] } : null });
  }
  return { spectra, title, laserNm, xUnit, map, isMap: !!(px && py && n > 1 && (map || new Set(px).size > 1 && new Set(py).size > 1)) };
}

/* ---------- Bruker OPUS ---------- */
function opusBlocks(buf) {
  const dv = new DataView(buf), out = [];
  if (buf.byteLength < 504) return out;
  for (let c = 24; c + 12 <= 504; c += 12) {
    const dtype = dv.getUint8(c), ctype = dv.getUint8(c + 1), ttype = dv.getUint8(c + 2);
    const chunk = dv.getUint32(c + 4, true), offset = dv.getUint32(c + 8, true);
    if (offset <= 0) break;
    if (offset + 4 * chunk > buf.byteLength) continue;
    out.push({ dtype, ctype, ttype, chunk, offset });
    if (offset + 4 * chunk >= buf.byteLength) break;
  }
  return out;
}

function opusParams(buf, b) {
  const dv = new DataView(buf), bytes = new Uint8Array(buf), p = {};
  let cur = b.offset; const end = b.offset + 4 * b.chunk;
  while (cur + 8 <= end) {
    const name = asciiAt(bytes, cur, 3);
    if (name === "END" || !/^[A-Z0-9]{2,3}$/.test(name)) break;
    const type = dv.getUint16(cur + 4, true), size = 2 * dv.getUint16(cur + 6, true), at = cur + 8;
    if (at + size > end) break;
    if (type === 0 && size >= 4) p[name] = dv.getInt32(at, true);
    else if (type === 1 && size >= 8) p[name] = dv.getFloat64(at, true);
    else if (type >= 2 && type <= 4) p[name] = asciiAt(bytes, at, size);
    cur = at + size;
  }
  return p;
}

function looksLikeOpus(name, buf) {
  if (buf.byteLength < 600) return false;
  const b = new Uint8Array(buf, 0, 4);
  const magic = b[0] === 0x0a && b[1] === 0x0a && b[2] === 0xfe && b[3] === 0xfe;
  return magic || (/\.(\d+|opus)$/i.test(name) && opusBlocks(buf).length > 1);
}

// Returns { x, y, kind, xUnit, title, params }
function parseOpus(buf) {
  const blocks = opusBlocks(buf);
  if (!blocks.length) throw new Error("not an OPUS file (no block directory)");
  const dv = new DataView(buf);
  // a data series (types 7 sample, 11 reference, 15 absorbance/transmittance)
  // is paired with its parameter block of type + 16 on the same channel
  const pick = [15, 7, 11];
  const KIND = { 15: "AB", 7: "sample single channel", 11: "reference single channel" };
  let best = null;
  for (const t of pick) {
    const ser = blocks.filter(b => b.dtype === t);
    for (let i = ser.length - 1; i >= 0 && !best; i--) {
      const s = ser[i], pb = blocks.find(b => b.dtype === t + 16 && b.ctype === s.ctype);
      if (!pb) continue;
      const P = opusParams(buf, pb);
      if (Number.isFinite(P.NPT) && Number.isFinite(P.FXV) && Number.isFinite(P.LXV) && P.NPT > 1) best = { s, P, t };
    }
    if (best) break;
  }
  if (!best) throw new Error("no spectrum with its X-axis parameters was found in this OPUS file");
  const { s, P, t } = best;
  const npt = Math.min(P.NPT, s.chunk), csf = Number.isFinite(P.CSF) && P.CSF !== 0 ? P.CSF : 1;
  const x = Array.from({ length: npt }, (_, i) => P.FXV + (P.LXV - P.FXV) * i / (npt - 1));
  const y = Array.from({ length: npt }, (_, i) => dv.getFloat32(s.offset + 4 * i, true) * csf);
  const sample = blocks.find(b => b.dtype === 160);
  const SP = sample ? opusParams(buf, sample) : {};
  const UNITS = { WN: "Wavenumber (cm⁻¹)", MI: "Wavelength (µm)", LGW: "log(wavenumber)", MIN: "Time (min)", PNT: "Points" };
  const YU = { AB: "Absorbance", TR: "Transmittance", KM: "Kubelka–Munk", RAM: "Raman intensity", SC: "Single channel", REF: "Reflectance", LA: "log(1/R)" };
  return { x, y, kind: KIND[t], xUnit: UNITS[P.DXU] || P.DXU || "", yUnit: YU[P.DPF] || YU[P.DYU] || "", title: SP.SNM || "", params: P };
}

function ascendingXY(x, y) {
  const o = x.map((_, i) => i).filter(i => Number.isFinite(x[i]) && Number.isFinite(y[i])).sort((a, b) => x[a] - x[b]);
  return { x: o.map(i => x[i]), y: o.map(i => y[i]) };
}

// One entry point for both modes: returns { kind, list: [{ x, y, name }], meta } or null.
function parseVendorBinary(buf, filename) {
  const r = parseVendorBinaryRaw(buf, filename);
  if (r) r.list = r.list.map(sp => Object.assign({}, sp, ascendingXY(sp.x, sp.y)));
  return r;
}
function parseVendorBinaryRaw(buf, filename) {
  const base = filename.replace(/\.[^.]+$/, "");
  if (isWdfBuffer(buf)) {
    const w = parseWdf(buf);
    return { kind: "wdf", w, list: w.spectra.map((sp, i) => ({ x: sp.x, y: sp.y, name: w.spectra.length > 1 ? `${base} #${i + 1}` : base, pos: sp.pos })),
      meta: { format: "WiRE .wdf", xUnit: w.xUnit, laserNm: w.laserNm, title: w.title } };
  }
  if (looksLikeOpus(filename, buf)) {
    const o = parseOpus(buf);
    return { kind: "opus", list: [{ x: o.x, y: o.y, name: base }], meta: { format: "OPUS " + o.kind, xUnit: o.xUnit, yUnit: o.yUnit, title: o.title } };
  }
  return null;
}

const VENDOR_BINARY_RE = /\.(wdf|opus|\d{1,3})$/i;
