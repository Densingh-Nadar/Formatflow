// ZIP / 7Z / RAR / TAR handling. 7-Zip does ZIP, 7Z, TAR, GZ, BZ2, XZ; RAR is read with unrar (extract only).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parentPort } = require('worker_threads');
const { num, progress, baseName, extOf, run, onCancel, uniquePath, tmpName } = require('./common');

const MAX_LIST = 20000;
const ENV = process.platform === 'win32' ? undefined : { ...process.env, LC_ALL: 'C.UTF-8' };
const sevenRun = (job, args, opts = {}) => run(job.env.sevenZip, args, { ...opts, env: ENV });
const LEVEL = { store: 0, fast: 1, normal: 5, max: 9 };
const unsafe = (name) => { const n = String(name).replace(/\\/g, '/'); return n.startsWith('/') || /^[A-Za-z]:/.test(n) || n.split('/').includes('..'); };
const friendly = (txt) => /wrong password|can not open encrypted|enter password|data error in encrypted/i.test(txt) ? 'This archive is password-protected. Enter the correct password.' : null;

function parseSlt(out) {
  const entries = [];
  for (const block of out.split(/\r?\n\r?\n/)) {
    const f = {};
    for (const line of block.split(/\r?\n/)) { const i = line.indexOf(' = '); if (i > 0) f[line.slice(0, i)] = line.slice(i + 3); }
    if (f.Path === undefined || f.Type !== undefined && f.Physical_Size !== undefined && f.Folder === undefined) continue;
    entries.push({ name: f.Path, isDir: f.Folder === '+' || /^D/.test(f.Attributes || ''), size: Number(f.Size) || 0, packed: Number(f['Packed Size']) || 0, modified: f.Modified || '', encrypted: f.Encrypted === '+' });
  }
  return entries;
}
const sevenList = async (job, archive, pwd) => {
  const r = await sevenRun(job, ['l', '-slt', '-ba', '-sccUTF-8', '-spd', `-p${pwd || ''}`, archive]);
  const bad = friendly(r.out + r.err);
  if (r.code !== 0 && bad) throw new Error(pwd ? 'The password is wrong.' : bad);
  if (r.code !== 0 && r.code !== 1) throw new Error('This file could not be read as an archive (it may be damaged).');
  return parseSlt(r.out);
};

async function rarOpen(archive, pwd, targetPath) {
  const { createExtractorFromFile } = require('node-unrar-js');
  try { return await createExtractorFromFile({ filepath: archive, targetPath, password: pwd || undefined }); }
  catch (e) { throw rarError(e); }
}
const rarError = (e) => {
  const r = e && (e.reason || e.message || '');
  if (/PASSWORD/i.test(r)) return new Error(/BAD/i.test(r) ? 'The password is wrong.' : 'This archive is password-protected. Enter the password.');
  if (/BAD_ARCHIVE|BAD_DATA|NOT_ENOUGH/i.test(r)) return new Error('This RAR file could not be read (it may be damaged or incomplete).');
  return new Error('RAR extraction failed: ' + (e && (e.msg || e.message || e.reason) || 'unknown error'));
};
async function rarList(archive, pwd) {
  const ex = await rarOpen(archive, pwd);
  try {
    const { fileHeaders } = ex.getFileList(), out = [];
    for (const h of fileHeaders) out.push({ name: h.name, isDir: !!h.flags.directory, size: h.unpSize, packed: h.packSize, modified: h.time || '', encrypted: !!h.flags.encrypted });
    return out;
  } catch (e) { throw rarError(e); }
}
const listEntries = async (job, archive, pwd) => {
  if (extOf(archive) === 'rar') return rarList(archive, pwd);
  const list = await sevenList(job, archive, pwd);
  // single-stream formats (.gz .bz2 .xz) may not list their inner file: synthesize it
  if (!list.length && ['gz', 'bz2', 'xz'].includes(extOf(archive))) return [{ name: baseName(archive), isDir: false, size: 0, packed: 0, modified: '', encrypted: false }];
  return list;
};

function walk(dir, fn) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); fn(p, e); if (e.isDirectory()) walk(p, fn); } }
const dirSize = (dir) => { let n = 0; walk(dir, (p, e) => { if (e.isFile()) n += fs.statSync(p).size; }); return n; };

// After extraction: nothing may point outside the destination (symlinks are removed, never followed).
function sanitize(dest) {
  const real = fs.realpathSync(dest); let removed = 0;
  walk(dest, (p, e) => {
    if (fs.lstatSync(p).isSymbolicLink()) { fs.unlinkSync(p); removed++; return; }
    const rp = fs.realpathSync(p);
    if (rp !== real && !rp.startsWith(real + path.sep)) { fs.rmSync(p, { recursive: true, force: true }); removed++; }
  });
  return removed;
}
const writeList = (names) => { const p = path.join(os.tmpdir(), `formatflow-list-${Math.random().toString(36).slice(2)}.txt`); fs.writeFileSync(p, '\uFEFF' + names.join('\n'), 'utf8'); onCancel(() => fs.rmSync(p, { force: true })); return p; };
const onSevenOut = (chunk) => { const m = [...chunk.matchAll(/(\d{1,3})%/g)]; if (m.length) progress(Math.min(98, Number(m[m.length - 1][1]))); };

async function create(job) {
  const o = job.options, fmt = o.format === '7z' ? '7z' : 'zip', pwd = String(o.password || '');
  const level = LEVEL[o.level] ?? 5, tmp = tmpName(job.outDir, fmt);
  onCancel(() => fs.rmSync(tmp, { force: true }));
  const list = writeList(job.inputs);
  const args = ['a', `-t${fmt}`, `-mx=${level}`, '-bsp1', '-spd', '-sccUTF-8', '-scsUTF-8'];
  if (pwd) args.push(`-p${pwd}`, ...(fmt === 'zip' ? ['-mem=AES256'] : ['-mhe=on']));
  const r = await sevenRun(job, [...args, tmp, `@${list}`], { onStdout: onSevenOut });
  fs.rmSync(list, { force: true });
  if (r.code !== 0 && r.code !== 1) { fs.rmSync(tmp, { force: true }); throw new Error('Could not create the archive: ' + ((r.err || r.out).split(/\r?\n/).filter(Boolean).pop() || 'unknown error')); }
  const base = job.inputs.length === 1 ? baseName(job.inputs[0]) : 'archive', final = uniquePath(job.outDir, base, fmt);
  fs.renameSync(tmp, final);
  return { outputs: [{ path: final, size: fs.statSync(final).size }], warnings: r.code === 1 ? ['Some files could not be added (they may be locked or in use). The archive contains everything else.'] : [], note: pwd ? `Encrypted with AES-256. Keep the password safe: it cannot be recovered.` : undefined };
}

async function extract(job) {
  const o = job.options, inp = job.inputs[0], pwd = String(o.password || ''), ext = extOf(inp), warnings = [];
  const entries = await listEntries(job, inp, pwd);
  if (!entries.length) throw new Error('This archive is empty.');
  const bad = entries.find((e) => unsafe(e.name));
  if (bad) throw new Error(`Extraction blocked: the archive contains an unsafe path ("${bad.name}"), which could write files outside the destination folder.`);
  if (!pwd && entries.some((e) => e.encrypted)) throw new Error('This archive is password-protected. Enter the password.');
  let wanted = null;
  if (Array.isArray(o.files) && o.files.length) {
    const known = new Set(entries.map((e) => e.name));
    wanted = o.files.map(String);
    if (wanted.some((n) => !known.has(n))) throw new Error('A selected file is not in the archive.');
  }
  const dest = uniquePath(job.outDir, '.formatflow-' + Math.random().toString(36).slice(2, 8) + '.part', '');
  fs.mkdirSync(dest);
  onCancel(() => fs.rmSync(dest, { recursive: true, force: true }));
  let listFile = null;
  try {
    if (ext === 'rar') {
      const ex = await rarOpen(inp, pwd, dest);
      let done = 0;
      const total = wanted ? wanted.length : entries.length;
      try { for (const _ of ex.extract({ files: wanted || undefined }).files) progress((++done / total) * 95); } catch (e) { throw rarError(e); }
    } else {
      const args = ['x', inp, `-o${dest}`, '-y', '-aos', '-bsp1', '-spd', '-sccUTF-8', '-scsUTF-8', `-p${pwd}`];
      if (wanted) { listFile = writeList(wanted); args.push(`-i@${listFile}`); }
      const r = await sevenRun(job, args, { onStdout: onSevenOut });
      if (r.code !== 0 && r.code !== 1) throw new Error(friendly(r.out + r.err) ? (pwd ? 'The password is wrong.' : friendly(r.out + r.err)) : 'Extraction failed: ' + ((r.err || r.out).split(/\r?\n/).filter(Boolean).pop() || 'the archive may be damaged'));
      if (r.code === 1) warnings.push('Some files could not be extracted (warnings from 7-Zip).');
      // .tar.gz / .tar.bz2 / .tar.xz arrive as a single .tar: unpack that too
      const top = fs.readdirSync(dest);
      if (['gz', 'bz2', 'xz'].includes(ext) && top.length === 1 && /\.tar$/i.test(top[0])) {
        const tar = path.join(dest, top[0]);
        const r2 = await sevenRun(job, ['x', tar, `-o${dest}`, '-y', '-aos', '-spd', '-sccUTF-8']);
        if (r2.code === 0) fs.rmSync(tar, { force: true });
      }
    }
    const removed = sanitize(dest);
    if (removed) warnings.push(`${removed} link(s) in the archive were removed for safety.`);
  } catch (e) { fs.rmSync(dest, { recursive: true, force: true }); throw e; }
  finally { if (listFile) fs.rmSync(listFile, { force: true }); }
  // Like 7-Zip's "extract here": one top-level folder goes straight into the output folder, otherwise wrap in a folder named after the archive
  const top = fs.readdirSync(dest, { withFileTypes: true });
  let finalDir;
  if (top.length === 1 && top[0].isDirectory()) { finalDir = uniquePath(job.outDir, top[0].name, ''); fs.renameSync(path.join(dest, top[0].name), finalDir); fs.rmSync(dest, { recursive: true, force: true }); }
  else { finalDir = uniquePath(job.outDir, baseName(inp).replace(/\.tar$/i, ''), ''); fs.renameSync(dest, finalDir); }
  let n = 0; walk(finalDir, (p, e) => { if (e.isFile()) n++; });
  progress(99);
  return { outputs: [{ path: finalDir, size: dirSize(finalDir) }], warnings, note: `${n} file${n === 1 ? '' : 's'} extracted into a new folder. Extracted files are never run.` };
}

exports.run = async (job) => {
  if (!job.env.sevenZip) throw new Error('The archive engine (7-Zip) is missing from this installation.');
  if (job.type === 'archive.create') return create(job);
  if (job.type === 'archive.extract') return extract(job);
  const entries = await listEntries(job, job.inputs[0], String(job.options.password || ''));
  parentPort.postMessage({ list: { entries: entries.slice(0, MAX_LIST), total: entries.length, truncated: entries.length > MAX_LIST } });
  return { outputs: [] };
};
