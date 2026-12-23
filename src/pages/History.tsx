import { useCallback, useEffect, useState } from 'react';
import { Trash2, FolderOpen, ExternalLink } from 'lucide-react';
import type { HistoryRow } from '../types';
import { fmtDate, fmtSize } from '../lib/format';

export default function History() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [q, setQ] = useState('');
  const [t, setT] = useState('');
  const load = useCallback(() => window.api.history.list(q, t).then(setRows), [q, t]);
  useEffect(() => { load(); }, [load]);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold">History</h1>
        <input className="input w-56" placeholder="Search file name..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" value={t} onChange={(e) => setT(e.target.value)}><option value="">All types</option><option value="image">Image</option><option value="pdf">PDF</option><option value="doc">Documents / OCR</option><option value="video">Video</option><option value="audio">Audio</option><option value="archive">Archives</option></select>
        <button className="btn" disabled={!rows.length} onClick={async () => { if (confirm('Delete all history records? Your files are not touched.')) { await window.api.history.clear(); load(); } }}>Clear history</button>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        {rows.length === 0 && <div className="p-10 text-center text-sm text-muted">No history yet.</div>}
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-sm last:border-0">
            <div className="min-w-0 flex-1"><div className="truncate">{r.name}</div><div className="text-xs text-muted">{r.orig_format.toUpperCase()} → {r.new_format.toUpperCase()} · {fmtSize(r.in_size)} → {r.status === 'success' ? fmtSize(r.out_size) : '-'} · {fmtDate(r.created_at)}</div></div>
            <span className={`text-xs ${r.status === 'success' ? 'text-teal' : 'text-red-400'}`}>{r.status}</span>
            {r.status === 'success' && <><button className="btn px-2" title="Open file" onClick={() => window.api.open(r.out_path)}><ExternalLink size={14} /></button><button className="btn px-2" title="Show in folder" onClick={() => window.api.show(r.out_path)}><FolderOpen size={14} /></button></>}
            <button className="btn px-2" title="Delete record" onClick={async () => { await window.api.history.remove(r.id); load(); }}><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
