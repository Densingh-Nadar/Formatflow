const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, Menu } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { Worker } = require('worker_threads');
const sharp = require('sharp');
const db = require('./db');
const { inspect } = require('./fileinfo');
const { probe } = require('./engines/probe');

const JOBS = new Set([
  'image.convert', 'image.compress', 'image.resize',
  'pdf.merge', 'pdf.split', 'pdf.compress', 'pdf.organize', 'pdf.numbers', 'pdf.watermark', 'img.toPdf',
  'pdf.toImages', 'pdf.toPptx', 'pdf.toDocx', 'pdf.toTxt', 'pdf.toXlsx', 'ocr.run', 'doc.convert',
  'video.convert', 'video.compress', 'video.trim', 'video.toAudio', 'video.toGif', 'video.frames',
  'audio.convert', 'audio.compress', 'audio.trim', 'audio.merge', 'archive.create', 'archive.extract',
]);
const SLOW = ['doc.', 'video.', 'audio.', 'archive.']; // jobs that own a child process: give them time to stop it cleanly
const IMG = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'tif', 'tiff'];
const DOC = ['docx', 'doc', 'odt', 'rtf', 'txt', 'xlsx', 'xls', 'ods', 'pptx', 'ppt', 'odp'];
const FILTERS = {
  image: [{ name: 'Images', extensions: IMG }],
  pdf: [{ name: 'PDF documents', extensions: ['pdf'] }],
  doc: [{ name: 'Documents', extensions: DOC }],
  ocr: [{ name: 'Images and PDF', extensions: [...IMG, 'pdf'] }],
  video: [{ name: 'Video', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'flv', 'wmv', 'mpg', 'mpeg', 'm4v', '3gp'] }],
  audio: [{ name: 'Audio', extensions: ['mp3', 'wav', 'flac', 'aac', 'ogg', 'oga', 'opus', 'm4a', 'wma'] }],
  videoaudio: [{ name: 'Video and audio', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'flv', 'wmv', 'mpg', 'mpeg', 'm4v', '3gp', 'mp3', 'wav', 'flac', 'aac', 'ogg', 'opus', 'm4a', 'wma'] }],
  archive: [{ name: 'Archives', extensions: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'tbz2', 'xz', 'txz'] }],
  any: [],
};
const LO_URL = 'https://www.libreoffice.org/download/download-libreoffice/';
const workerPath = path.join(__dirname, 'worker.js');
const MAX_PARALLEL = 2;
const queue = [];
const running = new Map(); // id -> { w, job }
let win, tessDir, preview = null;
const mediaMap = new Map(); // token -> file path (only files the user chose, only audio/video)

protocol.registerSchemesAsPrivileged([{ scheme: 'ffmedia', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

// Bundled helper programs (FFmpeg, ffprobe, 7-Zip). FORMATFLOW_* variables allow overriding them.
function bin(name, fn) {
  try {
    const p = process.env['FORMATFLOW_' + name.toUpperCase()] || fn();
    if (p && process.platform !== 'win32') { try { fs.chmodSync(p, 0o755); } catch { /* read-only install */ } }
    return p && fs.existsSync(p) ? p : null;
  } catch { return null; }
}
const tools = () => ({
  ffmpeg: bin('ffmpeg', () => require('@ffmpeg-installer/ffmpeg').path),
  ffprobe: bin('ffprobe', () => require('@ffprobe-installer/ffprobe').path),
  sevenZip: bin('7z', () => require('7zip-bin').path7za),
});

const send = (id, d) => win && !win.isDestroyed() && win.webContents.send('job:update', { id, ...d });

// ---------- environment: LibreOffice + OCR languages ----------
function findLo() {
  const pf = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean);
  const list = [
    process.env.FORMATFLOW_LO,
    process.resourcesPath && path.join(process.resourcesPath, 'libreoffice', 'program', 'soffice.exe'),
    ...pf.map((d) => path.join(d, 'LibreOffice', 'program', 'soffice.exe')),
    '/usr/bin/soffice', '/usr/local/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  ].filter(Boolean);
  return list.find((p) => fs.existsSync(p)) || null;
}
function prepareOcr() {
  tessDir = path.join(app.getPath('userData'), 'tessdata');
  fs.mkdirSync(tessDir, { recursive: true });
  const eng = path.join(tessDir, 'eng.traineddata');
  if (!fs.existsSync(eng)) {
    try {
      const gz = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int', 'eng.traineddata.gz');
      fs.writeFileSync(eng, zlib.gunzipSync(fs.readFileSync(gz)));
    } catch { /* English pack missing: OCR will report it */ }
  }
}
const LANG_NAMES = { eng: 'English', hin: 'Hindi', tam: 'Tamil', tel: 'Telugu', mar: 'Marathi', guj: 'Gujarati', ben: 'Bengali', kan: 'Kannada', mal: 'Malayalam', pan: 'Punjabi', urd: 'Urdu', deu: 'German', fra: 'French', spa: 'Spanish', ita: 'Italian', por: 'Portuguese', rus: 'Russian', ara: 'Arabic', chi_sim: 'Chinese (Simplified)', chi_tra: 'Chinese (Traditional)', jpn: 'Japanese', kor: 'Korean', nld: 'Dutch', tur: 'Turkish' };
const ocrLangs = () => fs.readdirSync(tessDir).filter((f) => f.endsWith('.traineddata')).map((f) => f.replace('.traineddata', '')).sort().map((code) => ({ code, name: LANG_NAMES[code] || code }));

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 980, minHeight: 640,
    backgroundColor: '#0e0f11', autoHideMenuBar: true,
    icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // dropping a file onto the window must never navigate away from the app
  win.webContents.on('will-navigate', (e, url) => { const own = process.env.VITE_DEV ? url.startsWith('http://localhost:5173') : url === win.webContents.getURL(); if (!own) e.preventDefault(); });
  if (process.env.VITE_DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

// ---------- job queue (each job runs in its own worker thread, so the UI never blocks) ----------
function cleanJob(j) {
  if (!j || !JOBS.has(j.type) || typeof j.id !== 'string' || typeof j.outDir !== 'string' || !Array.isArray(j.inputs) || !j.inputs.length) throw new Error('Invalid job');
  for (const p of j.inputs) { if (typeof p !== 'string') throw new Error('Input file not found'); const st = fs.statSync(p); if (!(st.isFile() || (j.type === 'archive.create' && st.isDirectory()))) throw new Error('Input file not found'); }
  fs.mkdirSync(j.outDir, { recursive: true });
  return {
    id: j.id, type: j.type, inputs: j.inputs, outDir: j.outDir,
    options: j.options && typeof j.options === 'object' ? j.options : {},
    label: String(j.label || '').slice(0, 200),
    meta: { orig: String(j.meta?.orig || '').slice(0, 10), next: String(j.meta?.next || '').slice(0, 10) },
    env: { tessDir, loPath: findLo(), ...tools() }, // set here, never taken from the renderer
  };
}
function pump() { const max = Math.min(4, Math.max(1, db.getSettings().maxParallel || MAX_PARALLEL)); while (running.size < max && queue.length) start(queue.shift()); }
function start(job) {
  send(job.id, { status: 'running' });
  const w = new Worker(workerPath, { workerData: job });
  running.set(job.id, { w, job });
  w.on('message', (m) => {
    if (typeof m.progress === 'number') send(job.id, { progress: m.progress });
    if (m.done) settle(job, m);
  });
  w.on('error', (e) => settle(job, { error: e.message }));
  w.on('exit', () => settle(job, { error: 'Worker stopped unexpectedly' }));
}
function settle(job, res) {
  const r = running.get(job.id);
  if (!r) return; // already settled or cancelled
  running.delete(job.id);
  r.w.terminate();
  const rec = { name: job.label, type: job.type, orig: job.meta.orig, next: job.meta.next, inSize: res.inSize || 0, outSize: 0, status: 'failed', outPath: '' };
  if (res.error) {
    db.addHistory(rec);
    send(job.id, { status: 'error', error: res.error });
  } else {
    const outSize = res.outputs.reduce((a, o) => a + o.size, 0);
    db.addHistory({ ...rec, status: 'success', outSize, outPath: res.outputs[0].path });
    send(job.id, { status: 'done', progress: 100, outputs: res.outputs, inSize: res.inSize, outSize, warnings: res.warnings || [], note: res.note });
  }
  pump();
}
function cancel(id) {
  const qi = queue.findIndex((j) => j.id === id);
  if (qi >= 0) { queue.splice(qi, 1); send(id, { status: 'cancelled' }); return; }
  const r = running.get(id);
  if (r) {
    running.delete(id);
    send(id, { status: 'cancelled' });
    r.w.postMessage('cancel'); // lets a LibreOffice child process be stopped cleanly
    setTimeout(() => r.w.terminate(), SLOW.some((p) => r.job.type.startsWith(p)) ? 3000 : 0);
    pump();
  }
}

// ---------- PDF page previews (streamed from a worker) ----------
function stopPreview(token) {
  if (preview && (!token || preview.token === token)) { preview.w.terminate(); preview = null; }
}

// Windows file names: no path characters, no reserved names, no trailing dots/spaces
function cleanName(raw) {
  const n = String(raw ?? '').trim().replace(/[. ]+$/, '');
  if (!n) throw new Error('Type a name for the file.');
  if (n.length > 180) throw new Error('That name is too long.');
  if (/[<>:"/\\|?*\x00-\x1f]/.test(n)) throw new Error('A name cannot contain \\ / : * ? " < > |');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(n)) throw new Error('Windows does not allow that name.');
  return n;
}
function renameOutput(p, newName) {
  if (!pathAllowed(p)) throw new Error('This file was not created by FormatFlow, so it cannot be renamed here.');
  const st = fs.statSync(p), ext = st.isFile() ? path.extname(p) : '';
  let base = cleanName(newName);
  if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) base = base.slice(0, -ext.length) || base; // user typed the extension too
  const target = path.join(path.dirname(p), base + ext);
  if (target === p) return { path: p, name: path.basename(p) };
  if (fs.existsSync(target) && target.toLowerCase() !== p.toLowerCase()) throw new Error(`A file named "${base + ext}" already exists in that folder.`);
  fs.renameSync(p, target);
  db.renamePath(p, target);
  return { path: target, name: path.basename(target) };
}

const pathAllowed = (p) => typeof p === 'string' && fs.existsSync(p) && db.knowsPath(p, db.getSettings().outDir);

// Behave like a normal Windows app: one window only (starting it again just focuses the open one)
app.setAppUserModelId('com.formatflow.app');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo', mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac' };
const MEDIA = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'flv', 'wmv', 'mpeg', 'mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma'];

app.whenReady().then(async () => {
  if (!gotLock) return;
  await db.init(app.getPath('userData'), app.getPath('documents'));
  // Serves only the media files the user picked, to the preview player (with range support for seeking)
  protocol.handle('ffmedia', (req) => {
    const p = mediaMap.get(new URL(req.url).pathname.slice(1));
    if (!p || !fs.existsSync(p)) return new Response('Not found', { status: 404 });
    const size = fs.statSync(p).size, type = MIME[path.extname(p).slice(1).toLowerCase()] || 'application/octet-stream';
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
    let start = 0, end = size - 1, status = 200;
    if (m && (m[1] || m[2])) { // partial content: lets the player seek
      if (m[1]) { start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1; } else { start = Math.max(0, size - Number(m[2])); }
      if (start > end || start >= size) return new Response('Range not satisfiable', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      status = 206;
    }
    const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1) };
    if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    return new Response(require('stream').Readable.toWeb(fs.createReadStream(p, { start, end })), { status, headers });
  });
  prepareOcr();

  ipcMain.handle('dialog:files', async (_e, kind) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: FILTERS[kind] || [] });
    return r.canceled ? [] : r.filePaths.map(inspect);
  });
  ipcMain.handle('dialog:folder', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('files:inspect', (_e, paths) => (Array.isArray(paths) ? paths.filter((p) => typeof p === 'string').map((p) => { try { return inspect(p); } catch { return null; } }).filter(Boolean) : []));
  ipcMain.handle('files:thumb', async (_e, p) => {
    try { const b = await sharp(p).rotate().resize(64, 64, { fit: 'cover' }).jpeg({ quality: 60 }).toBuffer(); return 'data:image/jpeg;base64,' + b.toString('base64'); } catch { return null; }
  });
  ipcMain.handle('jobs:run', (_e, jobs) => {
    for (const raw of Array.isArray(jobs) ? jobs : []) {
      try { const j = cleanJob(raw); queue.push(j); send(j.id, { status: 'queued' }); }
      catch (err) { if (raw && typeof raw.id === 'string') send(raw.id, { status: 'error', error: err.message }); }
    }
    pump();
  });
  ipcMain.handle('jobs:cancel', (_e, id) => cancel(String(id)));
  ipcMain.handle('jobs:cancelAll', () => { [...queue.map((j) => j.id), ...running.keys()].forEach(cancel); });

  ipcMain.handle('pdf:thumbs', (_e, p, token, max) => {
    stopPreview();
    try { if (typeof p !== 'string' || inspect(p).detected !== 'pdf') return; } catch { return; }
    const w = new Worker(workerPath, { workerData: { id: 'preview', type: 'pdf.preview', inputs: [p], outDir: '', options: { max: Math.min(Number(max) || 12, 500) }, env: {} } });
    preview = { token, w };
    const emit = (d) => win && !win.isDestroyed() && win.webContents.send('pdf:thumb', { token, ...d });
    w.on('message', (m) => { if (m.thumb) emit(m.thumb); if (m.done && m.error) emit({ error: m.error }); });
    w.on('error', (e) => emit({ error: e.message }));
    w.on('exit', () => { if (preview && preview.w === w) preview = null; });
  });
  ipcMain.handle('pdf:thumbs:cancel', (_e, token) => stopPreview(token));

  ipcMain.handle('media:probe', async (_e, p) => { try { if (typeof p !== 'string') return { error: 'Invalid file' }; return await probe(tools().ffprobe, p); } catch (e) { return { error: e.message }; } });
  ipcMain.handle('media:url', (_e, p) => {
    try { const i = inspect(p); if (!MEDIA.includes(i.detected)) return null; } catch { return null; }
    const id = require('crypto').randomUUID();
    mediaMap.set(id, p);
    if (mediaMap.size > 60) mediaMap.delete(mediaMap.keys().next().value);
    return `ffmedia://m/${id}`;
  });
  ipcMain.handle('archive:list', (_e, p, password) => new Promise((resolve) => {
    try { if (typeof p !== 'string' || !fs.statSync(p).isFile()) throw new Error('Not a file'); } catch { return resolve({ error: 'File not found' }); }
    const w = new Worker(workerPath, { workerData: { id: 'list', type: 'archive.list', inputs: [p], outDir: '', options: { password: String(password || '') }, env: { ...tools() } } });
    let done = false, list = null;
    const finish = (r) => { if (!done) { done = true; clearTimeout(t); w.terminate(); resolve(r); } };
    const t = setTimeout(() => finish({ error: 'Reading the archive took too long.' }), 60000);
    w.on('message', (m) => { if (m.list) list = m.list; if (m.done) finish(m.error ? { error: m.error } : list || { entries: [], total: 0, truncated: false }); });
    w.on('error', (e) => finish({ error: e.message }));
  }));
  ipcMain.handle('storage:info', async () => {
    const out = { dbBytes: 0, outBytes: 0, outFiles: 0, capped: false };
    try { out.dbBytes = fs.statSync(path.join(app.getPath('userData'), 'formatflow.db')).size; } catch { /* no db yet */ }
    const walk = async (dir) => {
      for (const e of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (out.outFiles >= 20000) { out.capped = true; return; }
        const p = path.join(dir, e.name);
        if (e.isDirectory()) await walk(p); else if (e.isFile()) { out.outFiles++; out.outBytes += (await fs.promises.stat(p).catch(() => ({ size: 0 }))).size; }
      }
    };
    await walk(db.getSettings().outDir);
    return out;
  });
  ipcMain.handle('ocr:langs', () => ocrLangs());
  ipcMain.handle('ocr:folder', () => shell.openPath(tessDir));
  ipcMain.handle('lo:status', () => ({ found: !!findLo() }));
  ipcMain.handle('lo:download', () => shell.openExternal(LO_URL));

  ipcMain.handle('history:list', (_e, q, t) => db.listHistory(String(q || ''), String(t || '')));
  ipcMain.handle('history:remove', (_e, id) => db.removeHistory(Number(id)));
  ipcMain.handle('history:clear', () => db.clearHistory());
  ipcMain.handle('stats', () => db.stats());
  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:set', (_e, patch) => db.setSettings(patch));
  ipcMain.handle('file:rename', (_e, p, name) => { try { return renameOutput(String(p), name); } catch (e) { return { error: e.message }; } });
  ipcMain.handle('shell:open', (_e, p) => { if (pathAllowed(p)) return shell.openPath(p); });
  ipcMain.handle('shell:show', (_e, p) => { if (pathAllowed(p)) shell.showItemInFolder(p); });
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), dbPath: path.join(app.getPath('userData'), 'formatflow.db') }));

  if (app.isPackaged) Menu.setApplicationMenu(null); // no developer menu in the installed app
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
