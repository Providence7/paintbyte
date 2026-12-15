import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';

/* ============================================================
   CATALOG  (name|hex ; … ) — codes are generated: PB-<prefix><nn>
   ============================================================ */
const CAT = [
  ['Primary & secondary', 'PR', 'Pillar Box Red|C1121F;Fire Engine Red|D7263D;Signal Blue|0047AB;Cobalt Blue|1450A3;Grass Green|2E8B36;Emerald Bold|009B4D;Sunflower Yellow|F4C430;Tangerine Orange|E8590C;Amethyst Purple|6A0DAD;Jet Black|0A0A0A;Bubblegum Pink|FF3CAC;Turquoise Cyan|00B8A9'],
  ['Whites & off-whites', 'W', 'Brilliant White|FFFFFF;Pure White|FCFCFA;Magnolia|F0E6D2;Antique White|F5EDE0;Chantilly White|F7F8FA;Alabaster White|F2EFE9;Eider White|E4E2DD;Bone White|EDE6D6'],
  ['Creams & sandy beiges', 'C', 'Ivory Cream|FFF3D6;Cream Delight|FDEBB0;Soft Linen|E8DCC8;Warm Sand|D8BFA0;Light Coconut|E6D2B5;Buttermilk|F5E6B8;Desert Ivory|E3C9A0;Cashmere|C9B8A8;Arabian Sand|B08D62;Sahara Gold|C99A4A'],
  ['Greys & monochromes', 'G', 'Dove Grey|B8BCC0;Light Grey|D3D5D8;Charcoal Stone|5B5F63;Graphite|3B3F42;Iron Ore|2E2E2E;Ash Grey|C4C4C0;Silver Crescent|C7CBCE;Slate|6E7C82'],
  ['Greens & earth tones', 'E', 'Sage Green|9CAF88;Mint Fresh|B8E6D0;Forest Green|1B4332;Teal Mist|4C8C8A;Olive Grove|556B2F;Lime Hint|D4E157;Terracotta|C1622B;Chocolate Brown|4A2E1F'],
  ['Blues & purples', 'B', 'Sky Blue|7EC8E3;Powder Blue|C8DCE8;Evening Blue|1B2A4A;Lagoon Blue|1E9AA8;Royal Blue|1E3A8A;Deep Plum|4A1942;Lavender Laugh|D9C9E8;Periwinkle|8892D6'],
  ['Pastels, pinks & oranges', 'P', 'Rose Petal|F3D1D8;Peach Glow|F6CBA3;Sunset Orange|E8622D;Sunrise Gold|D9A441;Coral Red|D9503F;Baby Orchid|F0C9E0;Salmon Pink|E08E7D;Maroon Glow|6B1F2A'],
];

const COLORS = CAT.flatMap(([cat, pre, str]) =>
  str.split(';').map((t, i) => {
    const [name, hex] = t.split('|');
    return { name, hex: `#${hex}`, code: `PB-${pre}${String(i + 1).padStart(2, '0')}`, cat };
  })
);
const BY_CODE = new Map(COLORS.map((c) => [c.code, c]));

/* Colour schemes — each key is matched against section names (Wall, Roof, Door…) */
const SCHEMES = [
  { name: 'Modern Lagos', map: { wall: 'PB-W06', trim: 'PB-G04', roof: 'PB-G05', door: 'PB-E03', gate: 'PB-G04', fence: 'PB-G03' } },
  { name: 'Coastal breeze', map: { wall: 'PB-B02', trim: 'PB-W01', roof: 'PB-G03', door: 'PB-B05', gate: 'PB-B03', fence: 'PB-W07' } },
  { name: 'Warm Sahara', map: { wall: 'PB-C04', trim: 'PB-W01', roof: 'PB-E08', door: 'PB-E07', gate: 'PB-E08', fence: 'PB-C03' } },
  { name: 'Heritage green', map: { wall: 'PB-W04', trim: 'PB-W01', roof: 'PB-E03', door: 'PB-P08', gate: 'PB-E03', fence: 'PB-W07' } },
];

const SECTION_NAMES = ['Wall', 'Roof', 'Door', 'Trim', 'Gate', 'Fence', 'Ceiling', 'Window'];
const MAX_DIM = 1280;       // painted/exported resolution (longest side)
const WORK_DIM = 640;       // resolution used for fast selection
const MAX_UPLOAD = 20 * 1024 * 1024;
const DESIGN_PREFIX = 'paintbyte:design:';

/* ============================================================
   COLOUR + IMAGE HELPERS
   ============================================================ */
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const spreadToTol = (s) => 3 + s * 0.3;

const LIN = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
});
const labF = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
function rgbToLab(r, g, b, out, o) {
  const R = LIN[r], G = LIN[g], B = LIN[b];
  const fx = labF((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const fy = labF(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const fz = labF((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  out[o] = 116 * fy - 16; out[o + 1] = 500 * (fx - fy); out[o + 2] = 200 * (fy - fz);
}

/* Small copy of the photo with perceptual (Lab) colour and an edge map.
   Selection runs here so it feels instant, then is scaled back up smoothly. */
function buildWork(full) {
  const sc = Math.min(1, WORK_DIM / Math.max(full.width, full.height));
  const w = Math.max(1, Math.round(full.width * sc)), h = Math.max(1, Math.round(full.height * sc));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.drawImage(full, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const lab = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) rgbToLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], lab, i * 3);

  // 3×3 blur so paint texture and grain don't register as edges
  const bl = new Float32Array(n * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = clamp(y + dy, 0, h - 1);
          for (let dx = -1; dx <= 1; dx++) s += lab[(yy * w + clamp(x + dx, 0, w - 1)) * 3 + k];
        }
        bl[(y * w + x) * 3 + k] = s / 9;
      }

  // Sobel edge strength across L, a and b — roughly the size of the colour step in Lab units
  const edge = new Float32Array(n);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let e = 0;
      for (let k = 0; k < 3; k++) {
        const v = (j) => bl[j * 3 + k];
        const gx = v(i - w + 1) + 2 * v(i + 1) + v(i + w + 1) - (v(i - w - 1) + 2 * v(i - 1) + v(i + w - 1));
        const gy = v(i + w - 1) + 2 * v(i + w) + v(i + w + 1) - (v(i - w - 1) + 2 * v(i - w) + v(i - w + 1));
        e += (k === 0 ? 1 : 1.5) * (Math.abs(gx) + Math.abs(gy)) / 4;
      }
      edge[i] = e;
    }
  return { w, h, lab, edge };
}

const loadPhoto = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve({ w, h, data: ctx.getImageData(0, 0, w, h).data, work: buildWork(c) });
    };
    img.onerror = reject;
    img.src = src;
  });

/* Edge-aware region grow: spreads across similar colour (lighting-tolerant, so shaded
   parts of the same wall still join) but stops at real edges such as a door frame or roofline. */
function selectRegion(work, wx, wy, tol) {
  const { w, h, lab, edge } = work;
  let L0 = 0, a0 = 0, b0 = 0, c0 = 0;
  for (let y = Math.max(wy - 2, 0); y <= Math.min(wy + 2, h - 1); y++)
    for (let x = Math.max(wx - 2, 0); x <= Math.min(wx + 2, w - 1); x++) {
      const j = (y * w + x) * 3; L0 += lab[j]; a0 += lab[j + 1]; b0 += lab[j + 2]; c0++;
    }
  L0 /= c0; a0 /= c0; b0 /= c0;
  const t2 = tol * tol, eT = 5 + tol * 0.6;
  const ok = (i) => {
    const j = i * 3, dL = lab[j] - L0, da = lab[j + 1] - a0, db = lab[j + 2] - b0;
    return 0.3 * dL * dL + da * da + db * db <= t2 && edge[i] <= eT;
  };
  const mask = new Uint8Array(w * h);
  const s = wy * w + wx;
  mask[s] = 1;
  const st = [s];
  while (st.length) {
    const i = st.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0 && !mask[i - 1] && ok(i - 1)) { mask[i - 1] = 1; st.push(i - 1); }
    if (x < w - 1 && !mask[i + 1] && ok(i + 1)) { mask[i + 1] = 1; st.push(i + 1); }
    if (y > 0 && !mask[i - w] && ok(i - w)) { mask[i - w] = 1; st.push(i - w); }
    if (y < h - 1 && !mask[i + w] && ok(i + w)) { mask[i + w] = 1; st.push(i + w); }
  }
  // close pinholes left by texture
  const filled = new Uint8Array(mask);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (mask[i]) continue;
      const c = mask[i - 1] + mask[i + 1] + mask[i - w] + mask[i + w] + mask[i - w - 1] + mask[i - w + 1] + mask[i + w - 1] + mask[i + w + 1];
      if (c >= 5) filled[i] = 1;
    }
  // grow one pixel so the selection covers the boundary line itself (no unpainted halo)
  const out = new Uint8Array(filled);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!filled[i] && (filled[i - 1] || filled[i + 1] || filled[i - w] || filled[i + w])) out[i] = 1;
    }
  return out;
}

/* Scale a working-size mask up to photo size with smooth (anti-aliased) edges. Result is 0–255 alpha. */
function upscaleMask(m, ww, wh, W, H) {
  const out = new Uint8Array(W * H);
  const kx = ww / W, ky = wh / H;
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) * ky - 0.5, 0, wh - 1);
    const y0 = Math.floor(fy), y1 = Math.min(y0 + 1, wh - 1), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = clamp((x + 0.5) * kx - 0.5, 0, ww - 1);
      const x0 = Math.floor(fx), x1 = Math.min(x0 + 1, ww - 1), tx = fx - x0;
      const v = (m[y0 * ww + x0] * (1 - tx) + m[y0 * ww + x1] * tx) * (1 - ty) + (m[y1 * ww + x0] * (1 - tx) + m[y1 * ww + x1] * tx) * ty;
      out[y * W + x] = clamp((v - 0.3) / 0.4, 0, 1) * 255;
    }
  }
  return out;
}

const maskFromTap = (photo, x, y, spread) => {
  const { work } = photo;
  const wx = clamp(Math.round((x / photo.w) * work.w), 0, work.w - 1);
  const wy = clamp(Math.round((y / photo.h) * work.h), 0, work.h - 1);
  return upscaleMask(selectRegion(work, wx, wy, spreadToTol(spread)), work.w, work.h, photo.w, photo.h);
};

const maskFromPolygon = (pts, W, H) => {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
  const d = ctx.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  return m;
};

const countOn = (m) => { let n = 0; for (let i = 0; i < m.length; i++) if (m[i] > 128) n++; return n; };

const avgLum = (mask, data) => {
  let s = 0, n = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] > 128) { const p = i * 4; s += lum(data[p], data[p + 1], data[p + 2]); n++; }
  return n ? s / n : 128;
};

/* Realistic paint: the new colour is scaled by each pixel's brightness relative to the
   section average, so shadows, brick lines and texture from the photo stay visible. */
function composite(photo, surfaces) {
  const { w, h, data } = photo;
  const out = new ImageData(new Uint8ClampedArray(data), w, h);
  const d = out.data;
  for (const s of surfaces) {
    const [pr, pg, pb] = hexRgb(s.hex);
    const avg = Math.max(s.avg, 20);
    const m = s.mask;
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) continue;
      const a = m[i] / 255, p = i * 4;
      const k = clamp(lum(data[p], data[p + 1], data[p + 2]) / avg, 0.3, 1.7);
      d[p] = d[p] * (1 - a) + pr * k * a;
      d[p + 1] = d[p + 1] * (1 - a) + pg * k * a;
      d[p + 2] = d[p + 2] * (1 - a) + pb * k * a;
    }
  }
  return out;
}

/* Run-length encoding as [value, count, value, count…] so saved masks stay small. */
const rleEncode = (m) => {
  const out = []; let cur = m[0], n = 0;
  for (let i = 0; i < m.length; i++) { if (m[i] === cur) n++; else { out.push(cur, n); cur = m[i]; n = 1; } }
  out.push(cur, n);
  return out;
};
const rleDecode = (runs, len) => {
  const m = new Uint8Array(len); let i = 0;
  for (let k = 0; k < runs.length; k += 2) { if (runs[k]) m.fill(runs[k], i, i + runs[k + 1]); i += runs[k + 1]; }
  return m;
};

let idc = 0;
const newId = () => `s_${Date.now()}_${idc++}`;

/* ============================================================
   COLOUR PICKER
   ============================================================ */
function ColourPicker({ activeCode, onPick }) {
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const [custom, setCustom] = useState('#1E3A8A');
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return COLORS.filter((c) => (cat === 'all' || c.cat === cat) && (!s || c.name.toLowerCase().includes(s) || c.code.toLowerCase().includes(s)));
  }, [cat, q]);

  return (
    <div className="space-y-3">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name or code"
        aria-label="Search colours"
        className="w-full px-3 py-2 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
      />
      <div className="flex flex-wrap gap-1.5">
        {['all', ...CAT.map((c) => c[0])].map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            className={`px-2.5 py-1 rounded-full text-xs border ${cat === c ? 'bg-[#0F5C4D] border-[#0F5C4D] text-white' : 'border-zinc-300 text-zinc-700 hover:border-zinc-500'}`}
          >
            {c === 'all' ? 'All' : c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
        {list.length === 0 && <p className="col-span-4 text-sm text-zinc-500 py-6 text-center">No colours match “{q}”.</p>}
        {list.map((c) => (
          <button
            key={c.code}
            onClick={() => onPick(c)}
            title={`${c.name} (${c.code})`}
            className={`rounded-lg overflow-hidden border text-left ${activeCode === c.code ? 'border-[#0F5C4D] ring-2 ring-[#0F5C4D]' : 'border-zinc-200 hover:border-zinc-500'}`}
          >
            <div className="h-10" style={{ backgroundColor: c.hex }} />
            <div className="px-1.5 py-1 bg-white">
              <span className="block text-[11px] leading-tight text-zinc-800 truncate">{c.name}</span>
              <span className="block text-[10px] text-zinc-500">{c.code}</span>
            </div>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 pt-2 border-t border-zinc-200">
        <input type="color" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom colour" className="w-10 h-10 rounded border border-zinc-300 bg-transparent" />
        <input value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Custom hex" className="flex-1 px-2.5 py-2 rounded-lg border border-zinc-300 text-sm font-mono" />
        <button
          onClick={() => /^#[0-9a-f]{6}$/i.test(custom) && onPick({ hex: custom, name: 'Custom mix', code: 'CUSTOM' })}
          className="px-3 py-2 rounded-lg bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-700"
        >
          Use
        </button>
      </div>
    </div>
  );
}

/* ============================================================
   MAIN COMPONENT
   ============================================================ */
export default function PaintByteStudio({ phoneNumber = '2348000000000', businessName = 'PaintByte', onSaveDesign }) {
  const fileRef = useRef(null);
  const baseCanvas = useRef(null);
  const paintCanvas = useRef(null);
  const previewCanvas = useRef(null);
  const noteTimer = useRef(null);
  const rafRef = useRef(0);
  const lastPreview = useRef('');
  const hist = useRef({ stack: [[]], i: 0 });
  const surfRef = useRef([]);
  const seedRef = useRef(null);   // the last tap, so "Spread" can re-run it live
  const tuned = useRef(false);

  const [photo, setPhoto] = useState(null);
  const [loading, setLoading] = useState(false);
  const [surfaces, setSurfaces] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [tool, setTool] = useState('paint');     // paint | extend | erase
  const [method, setMethod] = useState('tap');   // tap | trace
  const [trace, setTrace] = useState(null);      // null or [{x,y}]
  const [spread, setSpread] = useState(40);
  const [active, setActive] = useState(BY_CODE.get('PB-W06'));
  const [compare, setCompare] = useState(100);
  const [tab, setTab] = useState('colours');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [designName, setDesignName] = useState('');
  const [designId, setDesignId] = useState(null);
  const [saved, setSaved] = useState([]);
  const [, setTick] = useState(0);

  surfRef.current = surfaces;
  const selected = surfaces.find((s) => s.id === selectedId) || null;

  const toast = useCallback((m) => {
    setNote(m);
    clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 4500);
  }, []);

  /* ---------- history ---------- */
  const commit = useCallback((next) => {
    const h = hist.current;
    h.stack = h.stack.slice(0, h.i + 1);
    h.stack.push(next);
    if (h.stack.length > 30) h.stack.shift();
    h.i = h.stack.length - 1;
    setSurfaces(next);
    setDirty(true);
    setTick((t) => t + 1);
  }, []);
  const undo = useCallback(() => {
    const h = hist.current;
    if (h.i > 0) { h.i--; seedRef.current = null; setSurfaces(h.stack[h.i]); setDirty(true); setTick((t) => t + 1); }
  }, []);
  const redo = useCallback(() => {
    const h = hist.current;
    if (h.i < h.stack.length - 1) { h.i++; seedRef.current = null; setSurfaces(h.stack[h.i]); setDirty(true); setTick((t) => t + 1); }
  }, []);
  const resetHistory = (initial) => { hist.current = { stack: [initial], i: 0 }; setTick((t) => t + 1); };

  /* ---------- saved designs list ---------- */
  const refreshSaved = useCallback(() => {
    try {
      const items = Object.keys(localStorage)
        .filter((k) => k.startsWith(DESIGN_PREFIX))
        .map((k) => { const d = JSON.parse(localStorage.getItem(k)); return { id: d.id, name: d.name, savedAt: d.savedAt }; })
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
      setSaved(items);
    } catch { setSaved([]); }
  }, []);
  useEffect(refreshSaved, [refreshSaved]);

  /* ---------- draw original + painted canvases ---------- */
  useEffect(() => {
    if (!photo || !baseCanvas.current) return;
    baseCanvas.current.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(photo.data), photo.w, photo.h), 0, 0);
  }, [photo]);
  useEffect(() => {
    if (!photo || !paintCanvas.current) return;
    paintCanvas.current.getContext('2d').putImageData(composite(photo, surfaces), 0, 0);
  }, [photo, surfaces]);

  /* ---------- upload / open ---------- */
  const startPhoto = (p, name = '', id = null, secs = []) => {
    setPhoto(p); setSurfaces(secs); resetHistory(secs);
    setSelectedId(null); setCompare(100); setTool('paint'); setMethod('tap'); setTrace(null);
    seedRef.current = null; lastPreview.current = '';
    setDesignName(name); setDesignId(id); setDirty(false);
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('That file is not an image. Choose a JPG, PNG or WEBP photo.');
    if (file.size > MAX_UPLOAD) return toast('That photo is over 20MB. Export a smaller copy from your camera app.');
    setLoading(true);
    const url = URL.createObjectURL(file);
    try { startPhoto(await loadPhoto(url)); }
    catch { toast('That photo could not be opened. Try a different file.'); }
    finally { URL.revokeObjectURL(url); setLoading(false); }
  };

  const requestNewPhoto = () => {
    if (dirty && surfaces.length > 0 && !window.confirm('Start a new photo? Unsaved changes to this design will be lost.')) return;
    fileRef.current?.click();
  };

  /* ---------- selection helpers ---------- */
  const clearPreview = () => {
    cancelAnimationFrame(rafRef.current);
    lastPreview.current = '';
    const pc = previewCanvas.current;
    if (pc) pc.getContext('2d').clearRect(0, 0, pc.width, pc.height);
  };

  const toImg = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      fx: clamp(((e.clientX - r.left) / r.width) * photo.w, 0, photo.w - 1),
      fy: clamp(((e.clientY - r.top) / r.height) * photo.h, 0, photo.h - 1),
    };
  };

  const setToolSafe = (t) => { setTool(t); setTrace(null); clearPreview(); };
  const setMethodSafe = (m) => { setMethod(m); setTrace(null); clearPreview(); };

  /* Hover preview (mouse): shows what a tap would select before it is committed. */
  const onMove = (e) => {
    if (!photo || e.pointerType !== 'mouse' || method !== 'tap') return;
    if (tool !== 'paint' && !selected) return;
    const { fx, fy } = toImg(e);
    const { work } = photo;
    const wx = clamp(Math.round((fx / photo.w) * work.w), 0, work.w - 1);
    const wy = clamp(Math.round((fy / photo.h) * work.h), 0, work.h - 1);
    const key = `${wx},${wy},${spread},${tool}`;
    if (key === lastPreview.current) return;
    lastPreview.current = key;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const pc = previewCanvas.current;
      if (!pc) return;
      const ctx = pc.getContext('2d');
      const idx = Math.floor(fy) * photo.w + Math.floor(fx);
      if (tool === 'paint' && surfRef.current.some((s) => s.mask[idx] > 128)) { ctx.clearRect(0, 0, pc.width, pc.height); return; }
      const m = selectRegion(work, wx, wy, spreadToTol(spread));
      const img = ctx.createImageData(pc.width, pc.height);
      const d = img.data;
      for (let i = 0; i < m.length; i++) if (m[i]) { d[i * 4] = 16; d[i * 4 + 1] = 185; d[i * 4 + 2] = 129; d[i * 4 + 3] = 120; }
      ctx.putImageData(img, 0, 0);
    });
  };

  /* One place that turns a mask into a new section, an addition, or a cut-out. */
  const applyMask = (mask, seed) => {
    if (tool === 'paint') {
      const s = {
        id: newId(),
        name: surfaces.length === 0 ? 'Wall' : `Section ${surfaces.length + 1}`,
        hex: active.hex, colorName: active.name, code: active.code,
        mask, avg: avgLum(mask, photo.data),
      };
      commit([...surfaces, s]);
      setSelectedId(s.id);
      seedRef.current = seed ? { id: s.id, x: seed.x, y: seed.y } : null;
      return;
    }
    if (!selected) return;
    const next = new Uint8Array(selected.mask.length);
    for (let i = 0; i < next.length; i++) {
      next[i] = tool === 'extend' ? Math.max(selected.mask[i], mask[i]) : Math.round(selected.mask[i] * (1 - mask[i] / 255));
    }
    if (countOn(next) === 0) return toast('That would remove the whole section. Use Delete section instead.');
    commit(surfaces.map((s) => (s.id === selected.id ? { ...s, mask: next, avg: avgLum(next, photo.data) } : s)));
    seedRef.current = null;
  };

  const finishTrace = (pts = trace) => {
    if (!pts || pts.length < 3) return toast('Click at least three points around the area, then close the outline.');
    setTrace(null);
    applyMask(maskFromPolygon(pts, photo.w, photo.h), null);
  };

  const onTap = (e) => {
    if (!photo) return;
    const { fx, fy } = toImg(e);

    if (method === 'trace') {
      if (tool !== 'paint' && !selected) return;
      const pts = trace || [];
      if (pts.length >= 3 && Math.hypot(fx - pts[0].x, fy - pts[0].y) < photo.w * 0.018) return finishTrace(pts);
      setTrace([...pts, { x: fx, y: fy }]);
      return;
    }

    const x = Math.floor(fx), y = Math.floor(fy), idx = y * photo.w + x;
    if (tool === 'paint') {
      const hit = [...surfaces].reverse().find((s) => s.mask[idx] > 128);
      if (hit) { setSelectedId(hit.id); seedRef.current = null; return; }
    } else if (!selected) return;

    const mask = maskFromTap(photo, x, y, spread);
    if (countOn(mask) < 40) return toast('Nothing to select there. Raise Spread, or trace the outline instead.');
    clearPreview();
    applyMask(mask, { x, y });
  };

  /* Live "Spread": re-runs the last tap so the client can grow or shrink the section just made. */
  const onSpread = (v) => {
    setSpread(v);
    const sd = seedRef.current;
    if (sd && photo && sd.id === selectedId && surfRef.current.some((s) => s.id === sd.id)) {
      const mask = maskFromTap(photo, sd.x, sd.y, v);
      tuned.current = true;
      setSurfaces((p) => p.map((s) => (s.id === sd.id ? { ...s, mask, avg: avgLum(mask, photo.data) } : s)));
    }
  };
  const endTune = () => {
    if (!tuned.current) return;
    tuned.current = false;
    const h = hist.current;
    h.stack[h.i] = surfRef.current;
    setDirty(true);
    setTick((t) => t + 1);
  };

  /* ---------- section + colour actions ---------- */
  const recolour = (swatch, id = selectedId) =>
    commit(surfaces.map((s) => (s.id === id ? { ...s, hex: swatch.hex, colorName: swatch.name, code: swatch.code } : s)));

  const pickColour = (swatch) => {
    setActive(swatch);
    if (selected) recolour(swatch);
  };

  const applyScheme = (scheme) => {
    let hits = 0;
    const next = surfaces.map((s) => {
      const key = Object.keys(scheme.map).find((k) => s.name.toLowerCase().includes(k));
      const c = key && BY_CODE.get(scheme.map[key]);
      if (!c) return s;
      hits++;
      return { ...s, hex: c.hex, colorName: c.name, code: c.code };
    });
    if (!hits) return toast('Name your sections Wall, Roof, Door, Trim, Gate or Fence so the scheme knows where each colour goes.');
    commit(next);
    toast(`${scheme.name} applied to ${hits} section${hits > 1 ? 's' : ''}.`);
  };

  const rename = (name) => setSurfaces((p) => p.map((s) => (s.id === selectedId ? { ...s, name } : s)));
  const removeSection = () => {
    commit(surfaces.filter((s) => s.id !== selectedId));
    setSelectedId(null);
    seedRef.current = null;
  };

  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
      const cmd = e.ctrlKey || e.metaKey;
      if (typing) return;
      if (trace) {
        if (e.key === 'Enter') { e.preventDefault(); finishTrace(); }
        else if (e.key === 'Escape') setTrace(null);
        else if (e.key === 'Backspace') { e.preventDefault(); setTrace((t) => (t.length > 1 ? t.slice(0, -1) : null)); }
        return;
      }
      if (cmd && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (selectedId && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeSection(); }
      else if (e.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, surfaces, trace, undo, redo]);

  /* ---------- save / open / export / share ---------- */
  const saveDesign = async () => {
    const name = designName.trim();
    if (!name) return toast('Give this design a name before saving.');
    setBusy(true);
    try {
      const id = designId || `d_${Date.now()}`;
      const payload = {
        id, name, savedAt: new Date().toISOString(), width: photo.w, height: photo.h,
        photo: baseCanvas.current.toDataURL('image/jpeg', 0.85),
        surfaces: surfaces.map(({ name: n, hex, colorName, code, mask }) => ({ name: n, hex, colorName, code, runs: rleEncode(mask) })),
      };
      if (onSaveDesign) await onSaveDesign(payload); // e.g. POST to your Express/MongoDB API
      try { localStorage.setItem(DESIGN_PREFIX + id, JSON.stringify(payload)); refreshSaved(); }
      catch { if (!onSaveDesign) throw new Error('quota'); }
      setDesignId(id); setDirty(false);
      toast(`Saved “${name}”.`);
    } catch { toast('Could not save this design. Check your connection and try again.'); }
    finally { setBusy(false); }
  };

  const openDesign = async (id) => {
    try {
      const d = JSON.parse(localStorage.getItem(DESIGN_PREFIX + id));
      const p = await loadPhoto(d.photo);
      const secs = d.surfaces.map((s) => {
        const mask = rleDecode(s.runs, p.w * p.h);
        return { id: newId(), name: s.name, hex: s.hex, colorName: s.colorName, code: s.code, mask, avg: avgLum(mask, p.data) };
      });
      startPhoto(p, d.name, d.id, secs);
      setTab('colours');
    } catch { toast('Could not open that design.'); }
  };

  const deleteDesign = (id) => {
    if (!window.confirm('Delete this saved design?')) return;
    localStorage.removeItem(DESIGN_PREFIX + id);
    if (designId === id) setDesignId(null);
    refreshSaved();
  };

  const downloadPng = () => {
    paintCanvas.current.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(designName || 'design').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  const sendWhatsApp = () => {
    const num = phoneNumber.replace(/\D/g, '');
    if (num.length < 10) return toast('The business WhatsApp number is not set up correctly.');
    const lines = surfaces.map((s) => `• ${s.name}: ${s.colorName} (${s.code}) ${s.hex}`).join('\n');
    const msg = `Hi ${businessName}, I designed this colour scheme${designName ? ` “${designName}”` : ''}:\n\n${lines}\n\nCan you give me a quote to paint it?`;
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const h = hist.current;
  const canUndo = h.i > 0, canRedo = h.i < h.stack.length - 1;
  const btn = 'px-3 py-2 rounded-lg text-sm font-medium border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]';
  const on = '!bg-zinc-900 !text-white !border-zinc-900';
  const primary = 'px-4 py-2.5 rounded-lg text-sm font-semibold bg-[#0F5C4D] text-white hover:bg-[#0B4A3E] disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-[#0F5C4D]';

  const hint = trace
    ? 'Click points around the edge of the area. Click the green first point (or press Enter) to close the outline.'
    : surfaces.length === 0
    ? method === 'tap'
      ? 'Move over the photo to preview the selection, then tap to paint it. If it is not right, drag Spread.'
      : 'Click points around the wall, roof or door you want to paint.'
    : tool === 'paint'
    ? 'Tap a painted section to select it, or tap bare photo to paint a new section.'
    : tool === 'extend'
    ? `Add to “${selected?.name}”: ${method === 'tap' ? 'tap' : 'trace'} the area you want to include.`
    : `Remove from “${selected?.name}”: ${method === 'tap' ? 'tap' : 'trace'} the area you want to cut out.`;

  return (
    <div className="relative w-full max-w-6xl mx-auto bg-zinc-100 text-zinc-900 rounded-2xl border border-zinc-200 shadow-xl overflow-hidden">
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 bg-white border-b border-zinc-200">
        <div>
          <h2 className="text-lg font-bold tracking-tight">{businessName} colour studio</h2>
          <p className="text-sm text-zinc-500">See your colours on your own building before a single tin is opened.</p>
        </div>
        {photo && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={designName}
              onChange={(e) => { setDesignName(e.target.value); setDirty(true); }}
              placeholder="Name this design"
              aria-label="Design name"
              className="px-3 py-2 rounded-lg border border-zinc-300 text-sm w-44 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
            />
            <button className={primary} onClick={saveDesign} disabled={busy || surfaces.length === 0}>{busy ? 'Saving…' : designId ? 'Save changes' : 'Save design'}</button>
          </div>
        )}
      </header>

      {/* Upload */}
      {!photo && (
        <div className="p-6 grid gap-6 md:grid-cols-5">
          <div
            role="button" tabIndex={0}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && fileRef.current?.click()}
            onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
            onDragOver={(e) => e.preventDefault()}
            className="md:col-span-3 h-80 rounded-xl border-2 border-dashed border-zinc-300 bg-white hover:border-[#0F5C4D] flex flex-col items-center justify-center text-center px-6 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
          >
            {loading ? (
              <p className="text-sm font-medium">Preparing your photo…</p>
            ) : (
              <>
                <p className="text-base font-semibold">Upload a photo of the building or room</p>
                <p className="text-sm text-zinc-500 mt-1">Click to choose a file, or drag it here. JPG, PNG or WEBP, up to 20MB.</p>
              </>
            )}
          </div>
          <div className="md:col-span-2 space-y-3">
            <h3 className="text-sm font-semibold">For the best result</h3>
            <ul className="text-sm text-zinc-600 space-y-2 list-disc pl-5">
              <li>Stand straight in front and keep the whole building in frame.</li>
              <li>Shoot in daylight, away from harsh shadows across the walls.</li>
              <li>Keep cars, people and tree branches out of the way where you can.</li>
            </ul>
            {saved.length > 0 && (
              <div className="pt-3 border-t border-zinc-200">
                <h3 className="text-sm font-semibold mb-2">Your saved designs</h3>
                <div className="space-y-1.5">
                  {saved.map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 bg-white rounded-lg border border-zinc-200 px-3 py-2">
                      <span className="text-sm truncate">{d.name}</span>
                      <span className="flex gap-3 shrink-0 text-sm">
                        <button onClick={() => openDesign(d.id)} className="font-medium text-[#0F5C4D] hover:underline">Open</button>
                        <button onClick={() => deleteDesign(d.id)} className="text-zinc-500 hover:text-red-600">Delete</button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Editor */}
      {photo && (
        <div className="p-6 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8 space-y-3">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              {[['paint', 'Paint'], ['extend', 'Add area'], ['erase', 'Remove area']].map(([k, label]) => (
                <button key={k} onClick={() => setToolSafe(k)} disabled={k !== 'paint' && !selected} className={`${btn} ${tool === k ? on : ''}`}>
                  {label}
                </button>
              ))}
              <span className="mx-1 h-6 w-px bg-zinc-300" />
              <button onClick={() => setMethodSafe('tap')} className={`${btn} ${method === 'tap' ? on : ''}`}>Tap to select</button>
              <button onClick={() => setMethodSafe('trace')} className={`${btn} ${method === 'trace' ? on : ''}`}>Trace outline</button>
              <span className="mx-1 h-6 w-px bg-zinc-300" />
              <button className={btn} onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">Undo</button>
              <button className={btn} onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">Redo</button>
              <button className={`${btn} ml-auto`} onClick={requestNewPhoto}>New photo</button>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-white rounded-lg border border-zinc-200 px-4 py-2.5">
              <label className="flex items-center gap-3 text-sm text-zinc-700 flex-1 min-w-[240px]">
                <span className="shrink-0">Spread</span>
                <input
                  type="range" min={5} max={100} value={spread}
                  onChange={(e) => onSpread(Number(e.target.value))}
                  onPointerUp={endTune} onKeyUp={endTune}
                  aria-label="Selection spread"
                  className="flex-1 accent-[#0F5C4D]"
                />
              </label>
              {surfaces.length > 0 && (
                <label className="flex items-center gap-3 text-sm text-zinc-700 flex-1 min-w-[220px]">
                  <span className="shrink-0">Before</span>
                  <input type="range" min={0} max={100} value={compare} onChange={(e) => setCompare(Number(e.target.value))} aria-label="Before and after" className="flex-1 accent-[#0F5C4D]" />
                  <span className="shrink-0">After</span>
                </label>
              )}
            </div>

            {trace && (
              <div className="flex items-center gap-2">
                <button className={primary} onClick={() => finishTrace()} disabled={trace.length < 3}>Finish outline</button>
                <button className={btn} onClick={() => setTrace((t) => (t.length > 1 ? t.slice(0, -1) : null))}>Remove last point</button>
                <button className={btn} onClick={() => setTrace(null)}>Cancel</button>
              </div>
            )}

            {/* Canvas */}
            <div className="rounded-xl overflow-hidden border border-zinc-300 bg-zinc-900">
              <div
                className="relative w-full select-none touch-manipulation"
                style={{ cursor: 'crosshair', aspectRatio: `${photo.w} / ${photo.h}` }}
                onClick={onTap}
                onPointerMove={onMove}
                onPointerLeave={clearPreview}
              >
                <canvas ref={baseCanvas} width={photo.w} height={photo.h} className="absolute inset-0 w-full h-full" />
                <canvas ref={paintCanvas} width={photo.w} height={photo.h} className="absolute inset-0 w-full h-full" style={{ clipPath: `inset(0 ${100 - compare}% 0 0)` }} />
                <canvas ref={previewCanvas} width={photo.work.w} height={photo.work.h} className="absolute inset-0 w-full h-full pointer-events-none" />
                {trace && trace.length > 0 && (
                  <svg viewBox={`0 0 ${photo.w} ${photo.h}`} className="absolute inset-0 w-full h-full pointer-events-none">
                    <polyline points={trace.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(16,185,129,0.18)" stroke="#000" strokeOpacity="0.55" strokeWidth={photo.w * 0.005} strokeLinejoin="round" />
                    <polyline points={trace.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#fff" strokeWidth={photo.w * 0.0022} strokeLinejoin="round" />
                    {trace.map((p, i) => (
                      <circle key={i} cx={p.x} cy={p.y} r={photo.w * (i === 0 ? 0.009 : 0.0055)} fill={i === 0 ? '#34D399' : '#fff'} stroke="#000" strokeWidth={photo.w * 0.0015} />
                    ))}
                  </svg>
                )}
              </div>
            </div>

            <p className="text-sm text-zinc-500">{hint}</p>

            <div className="flex flex-wrap gap-2">
              <button className={btn} onClick={downloadPng} disabled={surfaces.length === 0}>Download image</button>
              <button className={primary} onClick={sendWhatsApp} disabled={surfaces.length === 0}>Send to {businessName} for a quote</button>
            </div>
          </div>

          {/* Side panel */}
          <aside className="lg:col-span-4 bg-white rounded-xl border border-zinc-200 p-4 space-y-4 self-start">
            <div role="tablist" className="grid grid-cols-3 gap-1 bg-zinc-100 rounded-lg p-1">
              {[['colours', 'Colours'], ['schemes', 'Schemes'], ['sections', `Sections (${surfaces.length})`]].map(([k, label]) => (
                <button
                  key={k} role="tab" aria-selected={tab === k}
                  onClick={() => setTab(k)}
                  className={`py-1.5 rounded-md text-sm font-medium ${tab === k ? 'bg-white shadow-sm' : 'text-zinc-600 hover:text-zinc-900'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {selected && (
              <div className="rounded-lg border border-zinc-200 p-3 space-y-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-md border border-zinc-300 shrink-0" style={{ backgroundColor: selected.hex }} />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{selected.colorName}</p>
                    <p className="text-xs text-zinc-500">{selected.code} · {selected.hex}</p>
                  </div>
                </div>
                <input
                  value={selected.name}
                  onChange={(e) => rename(e.target.value)}
                  onBlur={() => commit(surfaces)}
                  aria-label="Section name"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]"
                />
                <div className="flex flex-wrap gap-1.5">
                  {SECTION_NAMES.map((n) => (
                    <button
                      key={n}
                      onClick={() => commit(surfaces.map((s) => (s.id === selectedId ? { ...s, name: n } : s)))}
                      className={`px-2.5 py-1 rounded-full text-xs border ${selected.name === n ? 'bg-zinc-900 text-white border-zinc-900' : 'border-zinc-300 hover:border-zinc-500'}`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
                <button onClick={removeSection} className="text-sm text-red-600 hover:underline">Delete section</button>
              </div>
            )}

            {tab === 'colours' && (
              <>
                {!selected && (
                  <p className="text-sm text-zinc-600">
                    Next tap paints with <strong>{active.name}</strong>. Choose a colour below, or select a section to recolour it.
                  </p>
                )}
                <ColourPicker activeCode={selected ? selected.code : active.code} onPick={pickColour} />
              </>
            )}

            {tab === 'schemes' && (
              <div className="space-y-2.5">
                <p className="text-sm text-zinc-600">One tap applies a full set of colours to sections named Wall, Roof, Door, Trim, Gate or Fence.</p>
                {SCHEMES.map((sc) => (
                  <button key={sc.name} onClick={() => applyScheme(sc)} className="w-full text-left rounded-lg border border-zinc-200 hover:border-[#0F5C4D] p-3">
                    <span className="block text-sm font-semibold">{sc.name}</span>
                    <span className="flex mt-2 h-6 rounded overflow-hidden border border-zinc-200">
                      {Object.values(sc.map).map((code, i) => (
                        <span key={i} className="flex-1" style={{ backgroundColor: BY_CODE.get(code).hex }} />
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {tab === 'sections' && (
              <div className="space-y-1.5">
                {surfaces.length === 0 && <p className="text-sm text-zinc-500">No sections yet. Tap the photo to paint your first one.</p>}
                {surfaces.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => { setSelectedId(s.id); seedRef.current = null; }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left ${s.id === selectedId ? 'border-[#0F5C4D] bg-emerald-50' : 'border-zinc-200 hover:border-zinc-400'}`}
                  >
                    <span className="w-5 h-5 rounded border border-zinc-300 shrink-0" style={{ backgroundColor: s.hex }} />
                    <span className="text-sm font-medium flex-1 truncate">{s.name}</span>
                    <span className="text-xs text-zinc-500">{s.code}</span>
                  </button>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {note && (
        <div role="status" className="absolute bottom-4 left-1/2 -translate-x-1/2 max-w-sm px-4 py-2.5 rounded-lg bg-zinc-900 text-white text-sm shadow-lg z-50">
          {note}
        </div>
      )}
    </div>
  );
}