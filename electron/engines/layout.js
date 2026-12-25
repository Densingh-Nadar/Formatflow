// Turns a pdf.js page into paragraphs, bullet lists, tables and images. Heuristics: best-effort, not pixel-perfect.
const sharp = require('sharp');

const mul = (m, n) => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
const BULLET = /^\s*([\u2022\u25CF\u25CB\u25AA\u25A0\u25A1\u25E6\u2023\u2043\u2219\uE000-\uF8FF])\s*/;
const clean = (s) => s.replace(/[\uE000-\uF8FF]/g, '•');

async function imageToBuffer(o) {
  const { width, height, data, kind } = o;
  if (!data || !width || !height) return null;
  let ch, buf = data;
  if (kind === 3) ch = 4;
  else if (kind === 2) ch = 3;
  else if (kind === 1) { // 1-bit packed -> 8-bit gray
    const row = (width + 7) >> 3, out = Buffer.alloc(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = (data[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
    buf = out; ch = 1;
  } else return null;
  if (buf.length < width * height * ch) return null;
  const s = sharp(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength), { raw: { width, height, channels: ch } });
  return ch === 4 ? { fmt: 'png', data: await s.png().toBuffer() } : { fmt: 'jpg', data: await s.jpeg({ quality: 85 }).toBuffer() };
}
// pdf.js resolves image objects asynchronously; the callback form waits for them.
const getObj = (page, id) => new Promise((res) => {
  let done = false;
  const t = setTimeout(() => !done && res(null), 3000);
  try { page.objs.get(id, (o) => { done = true; clearTimeout(t); res(o); }); } catch { clearTimeout(t); res(null); }
});

// ---------- text items -> lines ----------
function groupLines(items, join) {
  const its = [...items].sort((a, b) => b.y - a.y || a.x - b.x), raw = [];
  for (const it of its) {
    const l = raw[raw.length - 1];
    if (l && Math.abs(l.y - it.y) <= Math.max(2, Math.min(l.size, it.size) * 0.4)) { l.items.push(it); l.size = Math.max(l.size, it.size); }
    else raw.push({ y: it.y, size: it.size, items: [it] });
  }
  return raw.map((l) => {
    l.items.sort((a, b) => a.x - b.x);
    let bullet = false;
    const f = l.items[0], m = f.str.match(BULLET), bx = f.x;
    if (m && f.str.trim().length === 1 && l.items.length > 1) { bullet = true; l.items.shift(); }
    else if (m && f.str.length > m[0].length) { bullet = true; f.str = f.str.slice(m[0].length); }
    if (bullet && l.items.length) l.size = Math.max(...l.items.map((i) => i.size)); // the bullet symbol is often drawn larger than the text: size the line by its text
    const cells = []; let cur = null, bold = 0, ital = 0, chars = 0;
    for (const it of l.items) {
      const gap = cur ? it.x - cur.xEnd : 0;
      if (/bold|black|heavy|semibold/i.test(it.font)) bold += it.str.length;
      if (/italic|oblique/i.test(it.font)) ital += it.str.length;
      chars += it.str.length;
      if (!cur || (!join && gap > Math.max(it.size * 2.2, 14))) { cur = { x: it.x, xEnd: it.x + it.w, text: it.str }; cells.push(cur); }
      else { cur.text += (gap > it.size * 0.12 && !cur.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' : '') + it.str; cur.xEnd = it.x + it.w; }
    }
    cells.forEach((c) => (c.text = clean(c.text).trim()));
    return { y: l.y, size: l.size, cells, text: cells.map((c) => c.text).join(join ? ' ' : '  '), bold: bold > chars * 0.6, italic: ital > chars * 0.6, bullet, x: cells[0].x, bx, xEnd: cells[cells.length - 1].xEnd };
  });
}

// ---------- ruled tables (drawn border lines) ----------
function mergeSegs(segs, key, a, b) { // merge collinear, touching segments
  segs.sort((p, q) => p[key] - q[key] || p[a] - q[a]);
  const out = [];
  for (const s of segs) {
    const l = out[out.length - 1];
    if (l && Math.abs(l[key] - s[key]) <= 1.2 && s[a] <= l[b] + 2) l[b] = Math.max(l[b], s[b]);
    else out.push({ ...s });
  }
  return out;
}
const cluster = (vals, tol) => { const v = [...vals].sort((a, b) => a - b), out = []; for (const x of v) { if (out.length && x - out[out.length - 1].max <= tol) { const c = out[out.length - 1]; c.sum += x; c.n++; c.max = x; } else out.push({ sum: x, n: 1, max: x }); } return out.map((c) => c.sum / c.n); };

function detectTables(Hraw, Vraw, pw, ph) {
  if (Hraw.length + Vraw.length > 1500) return [];
  const H = mergeSegs(Hraw.map((s) => ({ y: s.y, x1: Math.min(s.x1, s.x2), x2: Math.max(s.x1, s.x2) })), 'y', 'x1', 'x2');
  const V = mergeSegs(Vraw.map((s) => ({ x: s.x, y1: Math.min(s.y1, s.y2), y2: Math.max(s.y1, s.y2) })), 'x', 'y1', 'y2');
  const n = H.length + V.length, parent = Array.from({ length: n }, (_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const T = 2;
  H.forEach((h, i) => V.forEach((v, j) => { if (v.x >= h.x1 - T && v.x <= h.x2 + T && h.y >= v.y1 - T && h.y <= v.y2 + T) parent[find(i)] = find(H.length + j); }));
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, { H: [], V: [] }); (i < H.length ? groups.get(r).H : groups.get(r).V).push(i < H.length ? H[i] : V[i - H.length]); }
  const tables = [];
  for (const g of groups.values()) {
    if (g.H.length < 2 || g.V.length < 2) continue;
    const ys = cluster(g.H.map((h) => h.y), 2).sort((a, b) => b - a), xs = cluster(g.V.map((v) => v.x), 2);
    const rows = ys.length - 1, cols = xs.length - 1;
    if (rows < 1 || cols < 1 || rows * cols > 2500) continue;
    const bbox = { x1: xs[0], x2: xs[cols], y1: ys[rows], y2: ys[0] };
    if (cols === 1 && rows === 1 && bbox.y2 - bbox.y1 > ph * 0.5) continue; // page frame, not a table
    const rightB = (r, c) => { const m = (ys[r] + ys[r + 1]) / 2; return g.V.some((v) => Math.abs(v.x - xs[c + 1]) <= 2.5 && v.y1 - 1.5 <= m && m <= v.y2 + 1.5); };
    const botB = (r, c) => { const m = (xs[c] + xs[c + 1]) / 2; return g.H.some((h) => Math.abs(h.y - ys[r + 1]) <= 2.5 && h.x1 - 1.5 <= m && m <= h.x2 + 1.5); };
    const owner = Array.from({ length: rows }, () => Array(cols).fill(-1)), cells = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (owner[r][c] !== -1) continue;
      let cs = 1; while (c + cs < cols && owner[r][c + cs] === -1 && !rightB(r, c + cs - 1)) cs++;
      let rs = 1;
      while (r + rs < rows) {
        let open = true;
        for (let k = c; k < c + cs; k++) if (botB(r + rs - 1, k) || owner[r + rs][k] !== -1) { open = false; break; }
        if (!open) break; rs++;
      }
      const id = cells.length; cells.push({ r, c, cs, rs, items: [] });
      for (let a = r; a < r + rs; a++) for (let b = c; b < c + cs; b++) owner[a][b] = id;
    }
    tables.push({ xs, ys, rows, cols, bbox, owner, cells });
  }
  return tables;
}
function cellOf(t, x, y) {
  const b = t.bbox;
  if (x < b.x1 - 2 || x > b.x2 + 2 || y > b.y2 + 2 || y < b.y1 - 2) return null;
  let c = t.cols - 1, r = t.rows - 1;
  for (let i = 0; i < t.cols; i++) if (x < t.xs[i + 1]) { c = i; break; }
  for (let i = 0; i < t.rows; i++) if (y > t.ys[i + 1]) { r = i; break; }
  return t.cells[t.owner[r][c]];
}

// ---------- page analysis ----------
exports.analyze = async (page, L) => {
  const vp = page.getViewport({ scale: 1 }), pw = vp.width, ph = vp.height;
  const opList = await page.getOperatorList();
  const tc = await page.getTextContent();
  const fontName = {};
  for (const id of Object.keys(tc.styles)) { try { fontName[id] = page.commonObjs.get(id)?.name || ''; } catch { fontName[id] = ''; } }
  const its = tc.items.filter((i) => i.str !== undefined && i.str.trim())
    .map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, size: Math.abs(i.transform[3]) || i.height || 10, font: fontName[i.fontName] || '' }));

  // images + border rules: walk the drawing operators, tracking the transform matrix
  const { OPS } = L, images = [], Hr = [], Vr = []; let ctm = [1, 0, 0, 1, 0, 0]; const stack = [];
  const STROKE = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.closeFillStroke, OPS.eoFillStroke, OPS.closeEOFillStroke].filter((x) => x !== undefined));
  const FILL = new Set([OPS.fill, OPS.eoFill].filter((x) => x !== undefined));
  const addSeg = (p, q) => {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 4) return;
    if (Math.abs(p[1] - q[1]) < 0.8) Hr.push({ y: (p[1] + q[1]) / 2, x1: p[0], x2: q[0] });
    else if (Math.abs(p[0] - q[0]) < 0.8) Vr.push({ x: (p[0] + q[0]) / 2, y1: p[1], y2: q[1] });
  };
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i], a = opList.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(a, ctm);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); ctm = mul(a[0], ctm); }
    else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === OPS.constructPath && (STROKE.has(a[0]) || FILL.has(a[0]))) {
      const d = Array.from(a[1]?.[0] || []), subs = []; let cur = null;
      for (let k = 0; k < d.length;) {
        const c = d[k];
        if (c === 0) { cur = [[d[k + 1], d[k + 2]]]; subs.push(cur); k += 3; }
        else if (c === 1 && cur) { cur.push([d[k + 1], d[k + 2]]); k += 3; }
        else if (c === 2) { cur = null; k += 7; }
        else if (c === 3) { cur = null; k += 5; }
        else if (c === 4 && cur) { cur.push(cur[0]); k += 1; }
        else k += 1;
      }
      for (const sp of subs) {
        const pts = sp.map(([x, y]) => [x * ctm[0] + y * ctm[2] + ctm[4], x * ctm[1] + y * ctm[3] + ctm[5]]);
        if (STROKE.has(a[0])) for (let k = 1; k < pts.length; k++) addSeg(pts[k - 1], pts[k]);
        else if (pts.length >= 4) { // filled thin rectangle = a drawn line
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
          if (h <= 2.5 && w >= 4) addSeg([Math.min(...xs), (Math.min(...ys) + Math.max(...ys)) / 2], [Math.max(...xs), (Math.min(...ys) + Math.max(...ys)) / 2]);
          else if (w <= 2.5 && h >= 4) addSeg([(Math.min(...xs) + Math.max(...xs)) / 2, Math.min(...ys)], [(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...ys)]);
        }
      }
    } else if (fn === OPS.paintImageXObject) {
      const w = Math.hypot(ctm[0], ctm[1]), h = Math.hypot(ctm[2], ctm[3]);
      if (w < 10 || h < 10) continue;
      try {
        const obj = await getObj(page, a[0]);
        if (!obj || obj.width < 16 || obj.height < 16) continue;
        const img = await imageToBuffer(obj);
        if (img) images.push({ x: Math.min(ctm[4], ctm[4] + ctm[2]), yTop: Math.max(ctm[5], ctm[5] + ctm[3]), w, h, ...img });
      } catch { /* image not available: skip */ }
    }
  }

  // split text between ruled tables and normal flow
  const tables = detectTables(Hr, Vr, pw, ph), free = [];
  for (const it of its) {
    let hit = null;
    for (const t of tables) { const c = cellOf(t, it.x + it.w / 2, it.y + it.size * 0.3); if (c) { hit = c; break; } }
    hit ? hit.items.push(it) : free.push(it);
  }
  for (const t of tables) for (const c of t.cells) c.lines = groupLines(c.items, true);
  const lines = groupLines(free, false);
  const all = [...lines, ...tables.flatMap((t) => t.cells.flatMap((c) => c.lines))];
  return { width: pw, height: ph, lines, images, tables, sizeLines: all, chars: all.reduce((s, l) => s + l.text.length, 0) };
};

exports.bodySize = (pages) => {
  const weight = new Map();
  for (const p of pages) for (const l of p.sizeLines || []) { const k = Math.round(l.size * 2) / 2; weight.set(k, (weight.get(k) || 0) + l.text.length); }
  let best = 11, bw = 0;
  for (const [k, w] of weight) if (w > bw) { best = k; bw = w; }
  // text margins: the most common left edge, and the 95th percentile of line ends (used to spot centered / right-aligned text)
  const lefts = new Map(), ends = [];
  for (const p of pages) for (const l of p.lines || []) { const k = Math.round(l.bx ?? l.x); if (k < p.width * 0.4) lefts.set(k, (lefts.get(k) || 0) + l.text.length); ends.push(l.xEnd); }
  let left = 36, lw = 0;
  for (const [k, w] of lefts) if (w > lw) { left = k; lw = w; }
  ends.sort((a, b) => a - b);
  const p95 = ends.length ? ends[Math.min(ends.length - 1, Math.floor(ends.length * 0.95))] : 0;
  for (const p of pages) p.margins = { left, right: p95 > p.width * 0.5 ? Math.min(p95, p.width - 10) : p.width - left };
  return best;
};

const joinText = (a, b) => (/\w-$/.test(a) && /^[a-z]/.test(b) ? a.slice(0, -1) + b : a + ' ' + b);
const headingLevel = (l, body) => (l.bullet ? 0 : l.size >= body * 1.6 ? 1 : l.size >= body * 1.3 ? 2 : l.size >= body * 1.15 && l.bold ? 3 : 0);

// flow = [{top, l?|i?|t?}] sorted top-down -> blocks. opts.joinAll: wrap-join every line (used inside table cells)
function flowBlocks(flow, body, opts) {
  const ls = flow.filter((f) => f.l).map((f) => f.l);
  const left = opts.left ?? (ls.length ? Math.min(...ls.map((l) => l.x)) : 0), right = opts.right ?? (ls.length ? Math.max(...ls.map((l) => l.xEnd)) : 0), slack = 0.15 * (right - left);
  const center = opts.center ?? (left + right) / 2, tol = opts.tol ?? 5, minGap = opts.minGap ?? 10, tolR = opts.tolR ?? 4, minLeftR = opts.minLeftR ?? 30, span = right - left;
  // center / right / left, judged from where the text really sits between the margins
  const alignOf = (l) => {
    if (l.bullet || span <= 0) return 'left';
    const w = l.xEnd - l.x, gl = l.x - left, gr = right - l.xEnd;
    if (w >= 0.8 * span) return 'left'; // long lines are body text; centered text (titles, footers, captions) is short
    if (Math.abs((l.x + l.xEnd) / 2 - center) <= tol && gl >= minGap && gr >= minGap) return 'center';
    if (gr <= tolR && gl >= minLeftR) return 'right';
    return 'left';
  };
  const imgAlign = (i) => {
    if (span <= 0) return 'left';
    if (Math.abs(i.x + i.w / 2 - center) <= Math.max(6, tol)) return 'center';
    if (i.w < 0.97 * span && Math.abs(i.x + i.w - right) <= 6 && i.x - left >= 30) return 'right';
    return 'left';
  };
  const out = []; let para = null, tbl = null, prev = null;
  const flush = () => {
    if (para) { out.push(para); para = null; }
    if (tbl) {
      if (tbl.rows.length >= 2) out.push({ type: 'table', rows: tbl.rows });
      else out.push({ type: 'p', text: tbl.rows[0].join('  '), size: tbl.size, bold: false, italic: false, heading: 0 });
      tbl = null;
    }
  };
  for (const f of flow) {
    if (f.i) { flush(); out.push({ type: 'img', ...f.i, align: imgAlign(f.i) }); prev = null; continue; }
    if (f.t) { flush(); out.push(f.t.block); prev = null; continue; }
    const l = f.l;
    if (!opts.joinAll && l.cells.length >= 2) {
      const texts = l.cells.map((c) => c.text);
      if (tbl && tbl.n === texts.length && prev && prev.y - l.y < l.size * 2.6) tbl.rows.push(texts);
      else { flush(); tbl = { n: texts.length, rows: [texts], size: l.size }; }
      prev = l; continue;
    }
    if (tbl) flush();
    const h = headingLevel(l, body), al = alignOf(l);
    // lines are joined into one paragraph only if they look like one wrapped paragraph: same alignment and the previous line ran (almost) to the margin
    const pa = para ? para.align : al; // a wrapped line keeps the alignment of the paragraph it continues
    const full = pa === 'left' ? prev && prev.xEnd >= right - slack : prev && prev.xEnd - prev.x >= 0.85 * span;
    const cont = para && !para.heading && !h && !l.bullet && Math.abs(para.size - l.size) < 0.6 && para.bold === l.bold && prev && prev.y - l.y < l.size * 1.7
      && (!para.bullet || l.x >= para.x - 3) && (opts.joinAll || full);
    if (cont) para.text = joinText(para.text, l.text);
    else { flush(); para = { type: 'p', text: l.text, size: l.size, bold: l.bold || h > 0, italic: l.italic, heading: h, bullet: l.bullet, x: l.x, align: al }; }
    prev = l;
  }
  flush();
  return out;
}

// -> [{type:'p'|'table'|'gtable'|'img', ...}] in reading order (single column)
exports.blocks = (page, body) => {
  const flow = [
    ...page.lines.map((l) => ({ top: l.y + l.size, l })),
    ...page.images.map((i) => ({ top: i.yTop, i })),
    ...page.tables.map((t) => ({
      top: t.bbox.y2,
      t: { block: { type: 'gtable', xs: t.xs, rows: t.rows, cols: t.cols, cells: t.cells.map((c) => ({ r: c.r, c: c.c, cs: c.cs, rs: c.rs,
        paras: flowBlocks(c.lines.map((l) => ({ top: l.y + l.size, l })).sort((a, b) => b.top - a.top), body,
          { joinAll: true, left: t.xs[c.c], right: t.xs[c.c + c.cs], center: (t.xs[c.c] + t.xs[c.c + c.cs]) / 2, tol: 3.5, minGap: 5, tolR: 8, minLeftR: 14 }) })) } },
    })),
  ].sort((a, b) => b.top - a.top);
  const m = page.margins;
  return flowBlocks(flow, body, m ? { left: m.left, right: m.right, center: page.width / 2 } : {});
};
