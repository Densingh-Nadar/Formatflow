import { useEffect, useState } from 'react';
import { Upload, X, ArrowUp, ArrowDown, FolderOpen, FolderPlus, Play, AlertTriangle, Info, Folder } from 'lucide-react';
import type { Tool, Field } from '../lib/tools';
import type { FileInfo, Settings } from '../types';
import { fmtSize } from '../lib/format';
import JobList, { useJobs } from './JobList';
import PdfStrip from './PdfThumbs';
import MediaPanel from './MediaPanel';

const IMAGE_TYPES = ['jpg', 'png', 'webp', 'gif', 'tiff'];
const BADGE: Record<string, string> = { pdf: 'bg-red-500/15 text-red-400', docx: 'bg-blue-500/15 text-blue-400', doc: 'bg-blue-500/15 text-blue-400', xlsx: 'bg-emerald-500/15 text-emerald-400', xls: 'bg-emerald-500/15 text-emerald-400', pptx: 'bg-orange-500/15 text-orange-400', ppt: 'bg-orange-500/15 text-orange-400',
  mp4: 'bg-purple-500/15 text-purple-400', mkv: 'bg-purple-500/15 text-purple-400', mov: 'bg-purple-500/15 text-purple-400', webm: 'bg-purple-500/15 text-purple-400', avi: 'bg-purple-500/15 text-purple-400',
  mp3: 'bg-teal/15 text-teal', wav: 'bg-teal/15 text-teal', flac: 'bg-teal/15 text-teal', ogg: 'bg-teal/15 text-teal', m4a: 'bg-teal/15 text-teal', aac: 'bg-teal/15 text-teal',
  zip: 'bg-lime-500/15 text-lime-400', '7z': 'bg-lime-500/15 text-lime-400', rar: 'bg-lime-500/15 text-lime-400' };

function Thumb({ path }: { path: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { window.api.thumb(path).then(setSrc); }, [path]);
  return src ? <img src={src} className="h-9 w-9 rounded object-cover" /> : <div className="h-9 w-9 rounded bg-panel2" />;
}

export default function ToolRunner({ tool, settings, initialPaths }: { tool: Tool; settings: Settings; initialPaths?: string[] }) {
  const defaultOf = (f: Field) => (f.key === 'quality' ? settings.imageQuality : f.key === 'preset' && tool.id === 'vcompress' ? settings.videoPreset : f.key === 'dpi' ? String(settings.pdfDpi) : f.default);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [opts, setOpts] = useState<Record<string, any>>(() => Object.fromEntries(tool.fields.map((f) => [f.key, defaultOf(f)])));
  const [outDir, setOutDir] = useState(settings.outDir);
  const [msg, setMsg] = useState('');
  const [over, setOver] = useState(false);
  const [langs, setLangs] = useState<{ code: string; name: string }[]>([]);
  const [lo, setLo] = useState<boolean | null>(null);
  const jobs = useJobs();
  const anyType = tool.accepts.includes('*');

  useEffect(() => {
    if (tool.fields.some((f) => f.source === 'ocrLangs')) window.api.ocrLangs().then((l) => { setLangs(l); if (l.some((x) => x.code === settings.ocrLang)) setOpts((o) => ('lang' in o ? { ...o, lang: settings.ocrLang } : o)); });
  }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tool.needsLO) window.api.loStatus().then((s) => setLo(s.found)); }, [tool]);

  const optionsOf = (f: Field): [string, string][] => (f.source === 'ocrLangs' ? langs.map((l) => [l.code, `${l.name} (${l.code})`] as [string, string]) : f.optionsFor ? f.optionsFor(files) : f.options ?? []);
  // keep dropdown values valid when the file selection changes
  useEffect(() => {
    setOpts((o) => {
      const n = { ...o }; let changed = false;
      for (const f of tool.fields) if (f.type === 'select') { const op = optionsOf(f); if (op.length && !op.some(([v]) => v === String(n[f.key]))) { n[f.key] = op[0][0]; changed = true; } }
      return changed ? n : o;
    });
  }, [files, langs]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (paths: string[]) => {
    const infos = await window.api.inspect(paths);
    const ok = infos.filter((i) => anyType || tool.accepts.includes(i.detected));
    const bad = infos.length - ok.length;
    setMsg(bad ? `${bad} file(s) skipped: the actual file type is not supported by this tool (${tool.accepts.join(', ').toUpperCase()}).` : '');
    setFiles((f) => [...f, ...ok.filter((i) => !f.some((x) => x.path === i.path))]);
  };
  useEffect(() => { if (initialPaths?.length) add(initialPaths); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const browse = async () => { const r = await window.api.pickFiles(tool.filter); if (r.length) add(r.map((x) => x.path)); };
  const addFolder = async () => { const d = await window.api.pickFolder(); if (d) add([d]); };
  const move = (i: number, d: number) => setFiles((f) => { const n = [...f]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  const merged = { ...opts, ...tool.fixed };
  const noLoNeeded = files.length > 0 && files.every((f) => (merged.format === 'txt' && f.detected === 'docx') || (merged.format === 'pdf' && f.detected === 'txt'));
  const loBlocked = !!tool.needsLO && lo === false && !noLoNeeded;
  const emptySelect = tool.fields.some((f) => f.type === 'select' && (!f.showIf || f.showIf(opts)) && optionsOf(f).length === 0);

  const start = async () => {
    const meta = { orig: files[0].detected, next: String(merged.format || tool.out || files[0].detected) };
    const mk = (inputs: string[], label: string) => ({ id: crypto.randomUUID(), type: tool.job, inputs, outDir, options: merged, label, meta });
    await jobs.run(tool.perFile ? files.map((f) => mk([f.path], f.name)) : [mk(files.map((f) => f.path), files.length === 1 ? files[0].name : `${files.length} items`)]);
  };
  const canRun = files.length >= (tool.minFiles ?? 1) && !jobs.active && !loBlocked && !emptySelect;
  const first = files[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); add(window.api.pathsFor(Array.from(e.dataTransfer.files))); }} onClick={browse}
          className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed py-9 text-center transition-colors ${over ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/50'}`}>
          <Upload className="text-brand" />
          <div className="text-sm font-medium">Drop {anyType ? 'files or folders' : 'files'} here or click to browse</div>
          <div className="text-xs text-muted">{anyType ? 'Any files and folders' : `Accepts: ${tool.accepts.join(', ').toUpperCase()}`}{tool.minFiles ? ` · at least ${tool.minFiles} files` : ''}</div>
        </div>
        {tool.folders && <button className="btn" onClick={addFolder}><FolderPlus size={15} />Add a folder</button>}
        {msg && <div className="flex items-center gap-2 rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-sm"><AlertTriangle size={16} className="text-brand" />{msg}</div>}
        {loBlocked && (
          <div className="flex items-center gap-3 rounded-md border border-brand/40 bg-brand/10 px-3 py-2 text-sm">
            <AlertTriangle size={16} className="shrink-0 text-brand" /><span className="flex-1">This conversion needs LibreOffice (free), which was not found on this computer. Install it once, then restart FormatFlow.</span>
            <button className="btn shrink-0" onClick={() => window.api.openLoPage()}>Get LibreOffice</button>
          </div>
        )}

        {files.length > 0 && (
          <div className="divide-y divide-line rounded-xl border border-line bg-panel">
            {files.map((f, i) => (
              <div key={f.path} className="flex items-center gap-3 px-3 py-2">
                {f.isDir ? <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-yellow-500/15 text-yellow-400"><Folder size={18} /></div>
                  : IMAGE_TYPES.includes(f.detected) ? <Thumb path={f.path} /> : <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded text-[10px] font-bold uppercase ${BADGE[f.detected] ?? 'bg-panel2 text-muted'}`}>{f.detected.slice(0, 4)}</div>}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{f.name}</div>
                  <div className="text-xs text-muted">{f.isDir ? 'Folder' : `${f.detected.toUpperCase()} · ${fmtSize(f.size)}`}{f.mismatch && <span className="ml-2 text-brand">extension says .{f.ext}, content is {f.detected}</span>}</div>
                </div>
                {tool.reorder && <><button className="btn px-1.5" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={14} /></button><button className="btn px-1.5" disabled={i === files.length - 1} onClick={() => move(i, 1)}><ArrowDown size={14} /></button></>}
                <button className="btn px-1.5" onClick={() => setFiles(files.filter((x) => x !== f))}><X size={14} /></button>
              </div>
            ))}
          </div>
        )}
        {tool.preview && first?.detected === 'pdf' && <PdfStrip path={first.path} />}
        {tool.media && first && !first.isDir && <MediaPanel tool={tool} file={first} opts={opts} />}
        <JobList jobs={jobs} />
      </div>

      <div className="h-fit space-y-4 rounded-xl border border-line bg-panel p-4">
        <div className="text-sm font-semibold">Options</div>
        {tool.fields.filter((f) => !f.showIf || f.showIf(opts)).map((f) => (
          <label key={f.key} className="block space-y-1 text-sm">
            {f.type !== 'checkbox' && <span className="text-xs text-muted">{f.label}{f.type === 'range' && `: ${opts[f.key]}`}</span>}
            {f.type === 'select' && <select className="input w-full" value={String(opts[f.key])} onChange={(e) => setOpts({ ...opts, [f.key]: e.target.value })}>{optionsOf(f).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
            {f.type === 'range' && <input type="range" className="w-full accent-orange-500" min={f.min} max={f.max} value={opts[f.key]} onChange={(e) => setOpts({ ...opts, [f.key]: +e.target.value })} />}
            {f.type === 'number' && <input type="number" className="input w-full" value={opts[f.key]} onChange={(e) => setOpts({ ...opts, [f.key]: e.target.value })} />}
            {(f.type === 'text' || f.type === 'password') && <input type={f.type} autoComplete="off" placeholder={f.placeholder} className="input w-full" value={opts[f.key]} onChange={(e) => setOpts({ ...opts, [f.key]: e.target.value })} />}
            {f.type === 'checkbox' && <span className="flex items-center gap-2"><input type="checkbox" className="accent-orange-500" checked={!!opts[f.key]} onChange={(e) => setOpts({ ...opts, [f.key]: e.target.checked })} />{f.label}</span>}
            {f.type === 'select' && optionsOf(f).length === 0 && <span className="text-xs text-brand">{files.length ? 'No conversion available for this selection. Pick files of the same kind.' : 'Add files first.'}</span>}
          </label>
        ))}
        <div className="space-y-1">
          <div className="text-xs text-muted">Output folder</div>
          <div className="flex gap-2"><div className="input min-w-0 flex-1 truncate text-xs" title={outDir}>{outDir}</div>
            <button className="btn px-2" onClick={async () => { const d = await window.api.pickFolder(); if (d) setOutDir(d); }}><FolderOpen size={15} /></button></div>
          <div className="text-[11px] text-muted">Originals are never changed. Existing files are never overwritten; new files get a number suffix.</div>
        </div>
        {tool.note && <div className="flex gap-2 rounded-md bg-panel2 p-2.5 text-xs text-muted"><Info size={14} className="mt-0.5 shrink-0" /><span>{tool.note}</span></div>}
        <div className="flex gap-2">
          <button className="btn btn-primary flex-1 justify-center" disabled={!canRun} onClick={start}><Play size={15} />{tool.job.startsWith('archive.create') ? 'Create' : 'Convert'}{files.length > 1 && tool.perFile ? ` ${files.length} files` : ''}</button>
          {jobs.active && <button className="btn" onClick={() => window.api.cancelAll()}>Cancel all</button>}
        </div>
      </div>
    </div>
  );
}
