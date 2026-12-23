import { useEffect, useMemo, useState } from 'react';
import { Upload, Lock, FolderOpen, Folder, File as FileIcon } from 'lucide-react';
import type { ArchiveEntry, FileInfo, Settings } from '../types';
import { fmtSize } from '../lib/format';
import JobList, { useJobs } from './JobList';

export default function ArchiveViewer({ settings, initialPaths }: { settings: Settings; initialPaths?: string[] }) {
  const [file, setFile] = useState<FileInfo | null>(null);
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [total, setTotal] = useState(0);
  const [pwd, setPwd] = useState('');
  const [needPwd, setNeedPwd] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [outDir, setOutDir] = useState(settings.outDir);
  const jobs = useJobs();

  const open = async (path: string, password = '') => {
    setBusy(true); setErr('');
    const r = await window.api.archiveList(path, password);
    setBusy(false);
    if (r.error) { setNeedPwd(/password/i.test(r.error)); setErr(r.error); setEntries([]); return; }
    setNeedPwd(false); setEntries(r.entries ?? []); setTotal(r.total ?? 0); setTruncated(!!r.truncated); setSel(new Set());
  };
  const load = async (paths: string[]) => {
    const info = (await window.api.inspect(paths))[0];
    if (!info || info.isDir) return setErr('Choose an archive file (ZIP, 7Z, RAR, TAR, GZ, BZ2 or XZ).');
    setFile(info); setPwd(''); open(info.path);
  };
  useEffect(() => { if (initialPaths?.length) load(initialPaths); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const browse = async () => { const r = await window.api.pickFiles('archive'); if (r.length) load([r[0].path]); };

  const shown = useMemo(() => entries.filter((e) => e.name.toLowerCase().includes(filter.toLowerCase())).slice(0, 1500), [entries, filter]);
  const toggle = (e: ArchiveEntry) => setSel((o) => {
    const n = new Set(o), on = !n.has(e.name);
    for (const x of e.isDir ? entries.filter((y) => y.name === e.name || y.name.startsWith(e.name.replace(/\/$/, '') + '/')) : [e]) on ? n.add(x.name) : n.delete(x.name);
    return n;
  });
  const extract = async (onlySelected: boolean) => {
    if (!file) return;
    const files = onlySelected ? entries.filter((e) => !e.isDir && sel.has(e.name)).map((e) => e.name) : [];
    await jobs.run([{ id: crypto.randomUUID(), type: 'archive.extract', inputs: [file.path], outDir, options: { password: pwd, files }, label: onlySelected ? `${file.name} (${files.length} selected)` : file.name, meta: { orig: file.detected, next: 'folder' } }]);
  };
  const nSel = entries.filter((e) => !e.isDir && sel.has(e.name)).length;

  return (
    <div className="space-y-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); load(window.api.pathsFor(Array.from(e.dataTransfer.files))); }}>
      {!file ? (
        <div onClick={browse} className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line py-12 text-center hover:border-brand/50">
          <Upload className="text-brand" /><div className="text-sm font-medium">Drop an archive here or click to browse</div>
          <div className="text-xs text-muted">ZIP, 7Z, RAR, TAR, GZ, BZ2, XZ. Look inside, then extract everything or just what you select.</div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-2 text-sm"><span className="font-medium">{file.name}</span> <span className="text-muted">· {fmtSize(file.size)} · {total} entr{total === 1 ? 'y' : 'ies'}{nSel ? ` · ${nSel} selected` : ''}</span></div>
            <input className="input w-48" placeholder="Filter names…" value={filter} onChange={(e) => setFilter(e.target.value)} />
            <button className="btn" onClick={() => setSel(new Set(entries.map((e) => e.name)))}>Select all</button>
            <button className="btn" onClick={() => setSel(new Set())}>None</button>
            <span className="flex-1" />
            <button className="btn" onClick={() => { setFile(null); setEntries([]); setErr(''); setNeedPwd(false); }}>Change file</button>
          </div>
          {busy && <div className="text-sm text-muted">Reading archive…</div>}
          {err && <div className="rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-sm text-brand">{err}</div>}
          {needPwd && (
            <div className="flex items-center gap-2"><Lock size={15} className="text-brand" /><input type="password" autoComplete="off" className="input w-60" placeholder="Archive password" value={pwd} onChange={(e) => setPwd(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && open(file.path, pwd)} />
              <button className="btn btn-primary" onClick={() => open(file.path, pwd)}>Unlock</button></div>
          )}
          {entries.length > 0 && (
            <div className="max-h-[420px] overflow-y-auto rounded-xl border border-line bg-panel">
              <div className="sticky top-0 grid grid-cols-[28px_1fr_90px_90px_150px] gap-2 border-b border-line bg-panel px-3 py-2 text-xs text-muted"><span /><span>Name</span><span className="text-right">Size</span><span className="text-right">Packed</span><span>Modified</span></div>
              {shown.map((e) => (
                <label key={e.name} className="grid cursor-pointer grid-cols-[28px_1fr_90px_90px_150px] items-center gap-2 border-b border-line px-3 py-1.5 text-sm last:border-0 hover:bg-panel2">
                  <input type="checkbox" className="accent-orange-500" checked={sel.has(e.name)} onChange={() => toggle(e)} />
                  <span className="flex min-w-0 items-center gap-1.5">{e.isDir ? <Folder size={14} className="shrink-0 text-yellow-400" /> : <FileIcon size={14} className="shrink-0 text-muted" />}<span className="truncate" title={e.name}>{e.name}</span>{e.encrypted && <Lock size={12} className="shrink-0 text-brand" />}</span>
                  <span className="text-right text-xs text-muted">{e.isDir ? '' : fmtSize(e.size)}</span><span className="text-right text-xs text-muted">{e.isDir ? '' : fmtSize(e.packed)}</span><span className="truncate text-xs text-muted">{e.modified.slice(0, 16)}</span>
                </label>
              ))}
              {(truncated || shown.length === 1500) && <div className="p-2 text-center text-xs text-muted">Showing the first {shown.length} entries{truncated ? ` of ${total}` : ''}. Use the filter to narrow down.</div>}
            </div>
          )}
          {entries.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel p-3">
              <div className="input min-w-0 max-w-xs flex-1 truncate text-xs" title={outDir}>{outDir}</div>
              <button className="btn px-2" onClick={async () => { const d = await window.api.pickFolder(); if (d) setOutDir(d); }}><FolderOpen size={15} /></button>
              <span className="flex-1" />
              <button className="btn" disabled={!nSel || jobs.active} onClick={() => extract(true)}>Extract {nSel} selected</button>
              <button className="btn btn-primary" disabled={jobs.active} onClick={() => extract(false)}>Extract all</button>
            </div>
          )}
          <JobList jobs={jobs} />
        </>
      )}
      {!file && err && <div className="text-sm text-brand">{err}</div>}
    </div>
  );
}
