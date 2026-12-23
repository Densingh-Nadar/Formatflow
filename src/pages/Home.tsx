import { useEffect, useState } from 'react';
import { Search, ArrowRight, Image, FileText, FileType, Film, Music, Archive, Zap, Clock, Upload, Sparkles } from 'lucide-react';
import type { FileInfo, Stats } from '../types';
import type { Page } from '../components/Sidebar';
import { CATEGORIES, TOOL_TITLES, type Tool } from '../lib/tools';
import { fmtSize, fmtDate } from '../lib/format';

const ICON = { image: Image, pdf: FileText, document: FileType, video: Film, audio: Music, compression: Archive } as const;
const COLOR = { image: 'text-orange-400 bg-orange-500/15', pdf: 'text-red-400 bg-red-500/15', document: 'text-blue-400 bg-blue-500/15', video: 'text-purple-400 bg-purple-500/15', audio: 'text-teal bg-teal/15', compression: 'text-lime-400 bg-lime-500/15' } as const;
type Entry = { title: string; desc: string; page: Page; tool: string; cat: keyof typeof ICON };
const POPULAR: [keyof typeof ICON, string, string?][] = [['image', 'convert'], ['image', 'compress'], ['image', 'resize'], ['document', 'pdfword'], ['pdf', 'merge'], ['video', 'vcompress', 'Video Compressor'], ['audio', 'aconvert', 'Audio Converter'], ['compression', 'aextract', 'File Extractor']];
const ALL: Entry[] = CATEGORIES.flatMap((c) => c.tools.map((t) => ({ title: TOOL_TITLES[t.job] && c.page !== 'compression' && c.page !== 'document' ? (['video', 'audio', 'pdf'].includes(c.page) ? TOOL_TITLES[t.job] : t.title) : t.title, desc: t.desc, page: c.page as Page, tool: t.id, cat: c.page as keyof typeof ICON })));
const find = (cat: string, id: string) => ALL.find((e) => e.cat === cat && e.tool === id)!;
const TITLES = TOOL_TITLES;

export default function Home({ onOpen, incoming, onConsumed }: { onOpen: (p: Page, tool?: string, paths?: string[]) => void; incoming: string[] | null; onConsumed: () => void }) {
  const [q, setQ] = useState('');
  const [s, setS] = useState<Stats | null>(null);
  const [dropped, setDropped] = useState<FileInfo[]>([]);
  const [over, setOver] = useState(false);
  useEffect(() => { window.api.stats().then(setS); }, []);
  const detect = async (paths: string[]) => { const infos = await window.api.inspect(paths); setDropped(infos); };
  useEffect(() => { if (incoming?.length) { detect(incoming); onConsumed(); } }, [incoming]); // eslint-disable-line react-hooks/exhaustive-deps

  const popular = POPULAR.map(([cat, id, title]) => ({ ...find(cat, id), ...(title ? { title } : {}) }));
  const list = q ? ALL.filter((e) => `${e.title} ${e.desc}`.toLowerCase().includes(q.toLowerCase())) : popular;
  const quick = ([['image', 'convert'], ['image', 'compress'], ['document', 'pdfword'], ['pdf', 'merge']] as const).map(([c, t]) => find(c, t));

  // smart detection: only tools that really accept every dropped file
  const types = dropped.map((f) => f.detected);
  const fits = (t: Tool, all: boolean) => (all ? types.every((x) => t.accepts.includes('*') || t.accepts.includes(x)) : types.some((x) => t.accepts.includes(x)));
  const cand = (all: boolean) => CATEGORIES.flatMap((c) => c.tools.filter((t) => fits(t, all) && !(t.accepts.includes('*') && dropped.length === 0)).map((t) => ({ c, t })));
  const exact = cand(true), partial = exact.length ? [] : cand(false).filter(({ t }) => !t.accepts.includes('*'));
  const shownSuggest = exact.length ? exact : partial;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">Welcome to Format<span className="text-brand">Flow</span></h1>
        <p className="mt-1 text-muted">Every File. Every Format. One Place.</p>
        <div className="relative mt-4 max-w-xl"><Search size={17} className="absolute left-3 top-2.5 text-muted" /><input className="input w-full py-2.5 pl-9" placeholder="Search for tools..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>

      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setOver(false); detect(window.api.pathsFor(Array.from(e.dataTransfer.files))); }}
        onClick={async () => { const r = await window.api.pickFiles('any'); if (r.length) setDropped(r); }}
        className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed px-5 py-4 transition-colors ${over ? 'border-brand bg-brand/10' : 'border-line hover:border-brand/50'}`}>
        <Upload className="shrink-0 text-brand" />
        <div><div className="text-sm font-medium">Not sure which tool? Drop any file here</div><div className="text-xs text-muted">FormatFlow checks what the file really is and shows only the tools that can work with it.</div></div>
      </div>

      {dropped.length > 0 && (
        <section className="space-y-3 rounded-xl border border-line bg-panel p-4">
          <div className="flex items-center gap-2 font-semibold"><Sparkles size={17} className="text-brand" />What you dropped<span className="flex-1" /><button className="btn px-2 py-0.5 text-xs" onClick={() => setDropped([])}>Clear</button></div>
          <div className="divide-y divide-line text-sm">
            {dropped.slice(0, 8).map((f) => (
              <div key={f.path} className="flex items-center gap-3 py-1.5"><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-xs text-muted">{f.isDir ? 'Folder' : `${f.detected === 'unknown' ? 'Unknown type' : f.detected.toUpperCase()} · ${fmtSize(f.size)}`}</span>
                {f.mismatch && <span className="text-xs text-brand">extension says .{f.ext}</span>}</div>
            ))}
            {dropped.length > 8 && <div className="py-1.5 text-xs text-muted">…and {dropped.length - 8} more</div>}
          </div>
          {shownSuggest.length === 0 ? <div className="text-sm text-muted">No tool can work with {dropped.length > 1 ? 'these files' : 'this file'} yet.{dropped.length === 1 && types[0] === 'unknown' ? ' Its type was not recognised.' : ''} You can still put {dropped.length > 1 ? 'them' : 'it'} into an archive.</div>
            : <>
              <div className="text-xs text-muted">{exact.length ? 'Compatible tools' : 'Your files are different kinds. These tools work with some of them:'}</div>
              <div className="flex flex-wrap gap-2">
                {shownSuggest.map(({ c, t }) => (
                  <button key={c.page + t.id} className="btn" onClick={() => onOpen(c.page as Page, t.id, dropped.map((f) => f.path))}>
                    <span className={`rounded px-1 text-[10px] uppercase ${COLOR[c.page as keyof typeof COLOR]}`}>{c.title}</span>{t.title}
                  </button>
                ))}
              </div>
            </>}
          {dropped.length > 0 && !dropped.some((f) => f.isDir) && <button className="btn" onClick={() => onOpen('compression', 'acreate', dropped.map((f) => f.path))}><Archive size={15} />Put into an archive</button>}
        </section>
      )}

      <section>
        <h2 className="mb-3 border-l-4 border-brand pl-3 text-lg font-semibold">{q ? 'Results' : 'Popular Tools'}</h2>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {list.map((e) => { const Icon = ICON[e.cat]; return (
            <button key={e.cat + e.tool} onClick={() => onOpen(e.page, e.tool)} className="group flex items-center gap-3 rounded-xl border border-line bg-panel p-3.5 text-left hover:border-brand/50">
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${COLOR[e.cat]}`}><Icon size={22} /></div>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{e.title}</div><div className="truncate text-xs text-muted">{e.desc}</div></div>
              <ArrowRight size={16} className="text-muted group-hover:text-brand" />
            </button>); })}
          {!list.length && <div className="text-sm text-muted">No tools match "{q}".</div>}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <section className="rounded-xl border border-line bg-panel p-4">
          <div className="mb-3 flex items-center gap-2 font-semibold"><Clock size={18} className="text-muted" />Recent Files</div>
          {s?.recent.length ? s.recent.map((r) => (
            <div key={r.id} className="flex items-center gap-3 border-t border-line py-2 text-sm first:border-0">
              <div className="min-w-0 flex-1"><div className="truncate">{r.name}</div><div className="text-xs text-muted">{TITLES[r.type] ?? r.type} · {r.orig_format.toUpperCase()} → {r.new_format.toUpperCase()}</div></div>
              <span className={`text-xs ${r.status === 'success' ? 'text-teal' : 'text-red-400'}`}>{r.status === 'success' ? fmtSize(r.out_size) : 'Failed'}</span>
              <span className="text-xs text-muted">{fmtDate(r.created_at)}</span>
            </div>
          )) : <div className="py-6 text-center text-sm text-muted">Nothing processed yet. Pick a tool to get started.</div>}
        </section>
        <div className="space-y-4">
          <section className="rounded-xl border border-line bg-panel p-4">
            <div className="mb-3 flex items-center gap-2 font-semibold"><Zap size={18} className="text-brand" />Quick Actions</div>
            <div className="grid grid-cols-2 gap-2">{quick.map((e) => { const Icon = ICON[e.cat]; return <button key={e.title} className="btn justify-start text-xs" onClick={() => onOpen(e.page, e.tool)}><Icon size={15} />{e.title}</button>; })}</div>
          </section>
          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-line bg-panel p-4"><div className="text-2xl font-semibold">{s?.total ?? 0}</div><div className="text-xs text-muted">Files converted</div></div>
            <div className="rounded-xl border border-line bg-panel p-4"><div className="text-2xl font-semibold text-teal">{fmtSize(s?.saved ?? 0)}</div><div className="text-xs text-muted">Storage saved</div></div>
          </section>
          {!!s?.top.length && <section className="rounded-xl border border-line bg-panel p-4 text-sm"><div className="mb-2 font-semibold">Frequently used</div>
            {s.top.map((t) => <div key={t.type} className="flex justify-between py-0.5"><span>{TITLES[t.type] ?? t.type}</span><span className="text-muted">{t.count}×</span></div>)}</section>}
        </div>
      </div>
    </div>
  );
}
