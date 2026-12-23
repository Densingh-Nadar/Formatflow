const { parentPort } = require('worker_threads');
const fs = require('fs');
const path = require('path');

exports.num = (v, lo, hi, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def; };
exports.progress = (p) => parentPort && parentPort.postMessage({ progress: Math.min(99, Math.round(p)) });
exports.baseName = (p) => path.basename(p, path.extname(p));
exports.extOf = (p) => { const e = path.extname(p).slice(1).toLowerCase(); return { jpeg: 'jpg', tif: 'tiff', tgz: 'gz', tbz2: 'bz2', txz: 'xz', tbz: 'bz2' }[e] || e; };

// Never overwrites: picks "name.ext", "name (1).ext", ...
exports.writeUnique = async (dir, base, ext, data) => {
  for (let i = 0; i < 1000; i++) {
    const p = path.join(dir, `${base}${i ? ` (${i})` : ''}.${ext}`);
    try { await fs.promises.writeFile(p, data, { flag: 'wx' }); return { path: p, size: data.length }; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
  throw new Error('Could not find a free output file name');
};

// "1-3,5" -> [[1,3],[5,5]]
exports.parseRanges = (str, total) => {
  const groups = String(str || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!groups.length) throw new Error('Enter page ranges, for example 1-3,5');
  return groups.map((g) => {
    const m = g.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) throw new Error('Invalid page range: ' + g);
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (a < 1 || b < a || b > total) throw new Error(`Range ${g} is outside 1-${total}`);
    return [a, b];
  });
};
// "" -> all pages; "1-3,5" -> sorted unique 0-based indexes
exports.parsePages = (str, total) => {
  if (!String(str || '').trim()) return Array.from({ length: total }, (_, i) => i);
  const set = new Set();
  for (const [a, b] of exports.parseRanges(str, total)) for (let i = a; i <= b; i++) set.add(i - 1);
  return [...set].sort((x, y) => x - y);
};

// ---- child processes (ffmpeg, 7-Zip, LibreOffice) with clean cancellation ----
const { spawn } = require('child_process');
const cleanups = [];
exports.onCancel = (fn) => cleanups.push(fn);
if (parentPort) parentPort.on('message', (m) => { if (m === 'cancel') { for (const f of cleanups) { try { f(); } catch { /* best effort */ } } process.exit(0); } });
exports.killTree = (child) => {
  try { if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); else child.kill('SIGKILL'); } catch { /* already gone */ }
};
exports.run = (cmd, args, { onStdout, cwd, timeoutMs = 0, env } = {}) => new Promise((resolve, reject) => {
  const child = spawn(cmd, args, { windowsHide: true, cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '', timer = null;
  exports.onCancel(() => exports.killTree(child));
  if (timeoutMs) timer = setTimeout(() => { exports.killTree(child); reject(new Error('The operation took too long and was stopped.')); }, timeoutMs);
  child.stdout.on('data', (d) => { const s = d.toString(); out = (out + s).slice(-60000); if (onStdout) onStdout(s); });
  child.stderr.on('data', (d) => { err = (err + d.toString()).slice(-8000); });
  child.on('error', (e) => { clearTimeout(timer); reject(new Error(`Could not start ${path.basename(cmd)}: ${e.message}`)); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
});
exports.uniquePath = (dir, base, ext) => {
  for (let i = 0; i < 1000; i++) { const p = path.join(dir, `${base}${i ? ` (${i})` : ''}${ext ? '.' + ext : ''}`); if (!fs.existsSync(p)) return p; }
  throw new Error('Could not find a free output name');
};
exports.tmpName = (dir, ext) => path.join(dir, `.formatflow-${Math.random().toString(36).slice(2, 10)}.part.${ext}`);
