// SQLite via sql.js (WASM): no native compilation needed. The database is saved to disk after every write.
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');
let db, file, defaults;

const save = () => {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, file);
};
const all = (sql, params = []) => {
  const st = db.prepare(sql);
  st.bind(params);
  const rows = [];
  while (st.step()) rows.push(st.getAsObject());
  st.free();
  return rows;
};
const get = (sql, params) => all(sql, params)[0];
const run = (sql, params = []) => { db.run(sql, params); save(); };

exports.init = async (userData, docs) => {
  const SQL = await initSqlJs();
  file = path.join(userData, 'formatflow.db');
  db = fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  db.run(`CREATE TABLE IF NOT EXISTS history(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, type TEXT, orig_format TEXT, new_format TEXT,
    created_at TEXT, in_size INTEGER, out_size INTEGER, status TEXT, out_path TEXT);
    CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);`);
  save();
  defaults = { theme: 'dark', outDir: path.join(docs, 'FormatFlow'), imageQuality: 80, videoPreset: 'balanced', pdfDpi: 150, ocrLang: 'eng', maxParallel: 2 };
};
exports.getSettings = () => {
  const out = { ...defaults };
  for (const r of all('SELECT key,value FROM settings')) if (r.key in defaults) { try { out[r.key] = JSON.parse(r.value); } catch {} }
  return out;
};
exports.setSettings = (patch) => {
  const ok = { videoPreset: (v) => ['high', 'balanced', 'small'].includes(v), pdfDpi: (v) => [72, 150, 300].includes(v), maxParallel: (v) => Number.isInteger(v) && v >= 1 && v <= 4, imageQuality: (v) => v >= 1 && v <= 100, theme: (v) => ['dark', 'light'].includes(v), ocrLang: (v) => /^[A-Za-z_+]{3,40}$/.test(v) };
  for (const k of Object.keys(defaults)) if (patch && k in patch && typeof patch[k] === typeof defaults[k] && (!ok[k] || ok[k](patch[k]))) db.run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', [k, JSON.stringify(patch[k])]);
  save();
  return exports.getSettings();
};
exports.addHistory = (r) =>
  run(`INSERT INTO history(name,type,orig_format,new_format,created_at,in_size,out_size,status,out_path) VALUES(?,?,?,?,?,?,?,?,?)`,
    [r.name, r.type, r.orig, r.next, new Date().toISOString(), r.inSize, r.outSize, r.status, r.outPath]);
const CATS = { image: ['image.', 'img.'], pdf: ['pdf.'], doc: ['doc.', 'ocr.'], video: ['video.'], audio: ['audio.'], archive: ['archive.'] };
exports.listHistory = (q, t) => {
  const pre = CATS[t] || [];
  const cond = pre.length ? ' AND (' + pre.map(() => 'type LIKE ?').join(' OR ') + ')' : '';
  return all(`SELECT * FROM history WHERE name LIKE ?${cond} ORDER BY id DESC LIMIT 500`, [`%${q}%`, ...pre.map((x) => x + '%')]);
};
exports.renamePath = (oldP, newP) => run('UPDATE history SET out_path=? WHERE out_path=?', [newP, oldP]);
exports.removeHistory = (id) => run('DELETE FROM history WHERE id=?', [id]);
exports.clearHistory = () => run('DELETE FROM history');
exports.stats = () => ({
  ...get(`SELECT COUNT(*) AS total, COALESCE(SUM(MAX(in_size-out_size,0)),0) AS saved FROM history WHERE status='success'`),
  recent: all('SELECT * FROM history ORDER BY id DESC LIMIT 5'),
  top: all(`SELECT type, COUNT(*) AS count FROM history WHERE status='success' GROUP BY type ORDER BY count DESC LIMIT 4`),
});
// Only paths FormatFlow produced (or the output folder) may be opened from the renderer.
exports.knowsPath = (p, outDir) => {
  if (p === outDir) return true;
  return !!get('SELECT 1 AS x FROM history WHERE out_path=? OR out_path LIKE ? LIMIT 1', [p, p.replace(/[\\/]+$/, '') + path.sep + '%']);
};
