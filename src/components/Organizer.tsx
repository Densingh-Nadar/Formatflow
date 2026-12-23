import { useEffect, useState } from 'react';
import { RotateCcw, RotateCw, Trash2, ChevronLeft, ChevronRight, FolderOpen, Upload, Save } from 'lucide-react';
import type { FileInfo, Settings } from '../types';
import JobList, { useJobs } from './JobList';
import { usePdfThumbs } from './PdfThumbs';
import { fmtSize } from '../lib/format';

type Entry = { src: number; rot: number };

export default function Organizer({ settings, initialPaths }: { settings: Settings; initialPaths?: string[] }) {
  const [file, setFile] = useState<FileInfo | null>(null);
  const { pages: urls, total, err } = usePdfThumbs(file?.path, 500);
  const [arr, setArr] = useState<Entry[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [outDir, setOutDir] = useState(settings.outDir);
  const [msg, setMsg] = useState('');
  const jobs = useJobs();

  useEffect(() => { if (initialPaths?.length) load(initialPaths); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setArr(Array.from({ length: total }, (_, i) => ({ src: i, rot: 0 }))); setSel(new Set()); }, [total, file?.path]);

  const load = async (paths: string[]) => {
    const info = (await window.api.inspect(paths)).find((i) => i.detected === 'pdf');
    if (!info) return setMsg('Choose a PDF file (the actual file type must be PDF).');
    setMsg(''); setFile(info);
  };
  const browse = async () => { const r = await window.api.pickFiles('pdf'); if (r.length) load([r[0].path]); };
  const toggle = (s: number) => setSel((o) => { const n = new Set(o); n.has(s) ? n.delete(s) : n.add(s); return n; });
  const rotate = (d: number) => setArr((a) => a.map((p) => (sel.has(p.src) ? { ...p, rot: (p.rot + d + 360) % 360 } : p)));
  const del = () => { setArr((a) => a.filter((p) => !sel.has(p.src))); setSel(new Set()); };
  const move = (dir: number) => setArr((a) => {
    const n = [...a];
    if (dir < 0) { for (let i = 1; i < n.length; i++) if (sel.has(n[i].src) && !sel.has(n[i - 1].src)) [n[i - 1], n[i]] = [n[i], n[i - 1]]; }
    else for (let i = n.length - 2; i >= 0; i--) if (sel.has(n[i].src) && !sel.has(n[i + 1].src)) [n[i], n[i + 1]] = [n[i + 1], n[i]];
    return n;
  });
  const save = async (onlySelected: boolean) => {
    if (!file) return;
    const pages = (onlySelected ? arr.filter((p) => sel.has(p.src)) : arr).map((p) => ({ i: p.src, rot: p.rot }));
    await jobs.run([{ id: crypto.randomUUID(), type: 'pdf.organize', inputs: [file.path], outDir, options: { pages }, label: `${file.name} (${pages.length} pages)`, meta: { orig: 'pdf', next: 'pdf' } } as any]);
  };

  return (
    <div className="space-y-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); load(window.api.pathsFor(Array.from(e.dataTransfer.files))); }}>
      {!file ? (
        <div onClick={browse} className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line py-12 text-center hover:border-brand/50">
          <Upload className="text-brand" /><div className="text-sm font-medium">Drop a PDF here or click to browse</div>
          <div className="text-xs text-muted">Then click pages to select them. Rotate, delete, reorder, or extract the selection.</div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="mr-2 text-sm"><span className="font-medium">{file.name}</span> <span className="text-muted">· {fmtSize(file.size)} · {arr.length}/{total} pages · {sel.size} selected</span></div>
            <button className="btn" onClick={() => setSel(new Set(arr.map((p) => p.src)))}>Select all</button>
            <button className="btn" onClick={() => setSel(new Set())}>None</button>
            <span className="mx-1 h-5 w-px bg-line" />
            <button className="btn" disabled={!sel.size} onClick={() => rotate(-90)} title="Rotate left"><RotateCcw size={15} /></button>
            <button className="btn" disabled={!sel.size} onClick={() => rotate(90)} title="Rotate right"><RotateCw size={15} /></button>
            <button className="btn" disabled={!sel.size} onClick={() => move(-1)} title="Move earlier"><ChevronLeft size={15} /></button>
            <button className="btn" disabled={!sel.size} onClick={() => move(1)} title="Move later"><ChevronRight size={15} /></button>
            <button className="btn" disabled={!sel.size} onClick={del}><Trash2 size={15} />Delete</button>
            <span className="flex-1" />
            <button className="btn" onClick={() => setFile(null)}>Change file</button>
          </div>
          {err && <div className="text-sm text-red-400">{err}</div>}
          <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-3">
            {arr.map((p, idx) => (
              <button key={p.src} onClick={() => toggle(p.src)} className={`rounded-lg border p-2 text-center transition-colors ${sel.has(p.src) ? 'border-brand bg-brand/10' : 'border-line bg-panel hover:border-brand/40'}`}>
                <div className="flex h-40 items-center justify-center overflow-hidden">
                  {urls[p.src] ? <img src={urls[p.src]} className="max-h-36 max-w-full bg-white shadow transition-transform" style={{ transform: `rotate(${p.rot}deg)`, maxHeight: p.rot % 180 ? 120 : 144, maxWidth: p.rot % 180 ? 120 : '100%' }} /> : <div className="text-xs text-muted">…</div>}
                </div>
                <div className="mt-1 text-xs text-muted">#{idx + 1} · original p.{p.src + 1}{p.rot ? ` · ${p.rot}°` : ''}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-panel p-3">
            <div className="input min-w-0 max-w-xs flex-1 truncate text-xs" title={outDir}>{outDir}</div>
            <button className="btn px-2" onClick={async () => { const d = await window.api.pickFolder(); if (d) setOutDir(d); }}><FolderOpen size={15} /></button>
            <span className="flex-1" />
            <button className="btn" disabled={!sel.size || jobs.active} onClick={() => save(true)}>Extract selected pages</button>
            <button className="btn btn-primary" disabled={!arr.length || jobs.active} onClick={() => save(false)}><Save size={15} />Save all pages as new PDF</button>
          </div>
          <JobList jobs={jobs} />
        </>
      )}
      {msg && <div className="text-sm text-brand">{msg}</div>}
    </div>
  );
}
