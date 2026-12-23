import { useEffect, useRef, useState } from 'react';
import { Ban, CheckCircle2, XCircle, AlertTriangle, RotateCcw, FolderOpen } from 'lucide-react';
import type { JobUpdate } from '../types';
import { fmtSize } from '../lib/format';

type Row = JobUpdate & { name: string };
type Job = { id: string; label: string; [k: string]: unknown };

export function useJobs() {
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [order, setOrder] = useState<string[]>([]);
  const store = useRef<Record<string, Job>>({});
  useEffect(() => window.api.onJobUpdate((u) => setRows((r) => (r[u.id] ? { ...r, [u.id]: { ...r[u.id], ...u } } : r))), []);
  const run = async (jobs: Job[]) => {
    jobs.forEach((j) => (store.current[j.id] = j));
    setRows(Object.fromEntries(jobs.map((j) => [j.id, { id: j.id, name: j.label, status: 'queued' as const }])));
    setOrder(jobs.map((j) => j.id));
    await window.api.runJobs(jobs);
  };
  // re-queue only the jobs that failed or were cancelled (new ids, same settings)
  const retry = async () => {
    const again = order.filter((id) => ['error', 'cancelled'].includes(rows[id]?.status)).map((id) => ({ ...store.current[id], id: crypto.randomUUID() }));
    if (!again.length) return;
    const kept = order.filter((id) => rows[id]?.status === 'done');
    again.forEach((j) => (store.current[j.id] = j));
    setRows((r) => ({ ...Object.fromEntries(kept.map((id) => [id, r[id]])), ...Object.fromEntries(again.map((j) => [j.id, { id: j.id, name: j.label, status: 'queued' as const }])) }));
    setOrder([...kept, ...again.map((j) => j.id)]);
    await window.api.runJobs(again);
  };
  const active = order.some((id) => ['queued', 'running'].includes(rows[id]?.status));
  return { rows, order, run, retry, active };
}

export default function JobList({ jobs }: { jobs: ReturnType<typeof useJobs> }) {
  const { rows, order } = jobs;
  const [, tick] = useState(0);
  useEffect(() => { tick((x) => x + 1); }, [order]);
  if (!order.length) return null;
  const list = order.map((id) => rows[id]).filter(Boolean);
  const n = (s: string) => list.filter((r) => r.status === s).length, failed = n('error') + n('cancelled'), done = list.filter((r) => r.status === 'done' && r.outputs?.length);
  return (
    <div className="space-y-2">
      {list.length > 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2 text-xs text-muted">
          <span><b className="text-teal">{n('done')}</b> done</span>
          {n('error') > 0 && <span><b className="text-red-400">{n('error')}</b> failed</span>}
          {n('cancelled') > 0 && <span><b>{n('cancelled')}</b> cancelled</span>}
          {n('running') + n('queued') > 0 && <span><b className="text-brand">{n('running')}</b> running · <b>{n('queued')}</b> waiting</span>}
          <span className="flex-1" />
          {failed > 0 && !jobs.active && <button className="btn px-2 py-0.5 text-xs" onClick={jobs.retry}><RotateCcw size={12} />Retry {failed} failed</button>}
          {done.length > 0 && <button className="btn px-2 py-0.5 text-xs" onClick={() => window.api.show(done[0].outputs![0].path)}><FolderOpen size={12} />Open output folder</button>}
        </div>
      )}
      {list.map((r) => {
        const id = r.id, live = r.status === 'queued' || r.status === 'running', inS = r.inSize ?? 0, outS = r.outSize ?? 0;
        return (
          <div key={id} className="rounded-xl border border-line bg-panel p-3">
            <div className="flex items-center gap-2 text-sm">
              {r.status === 'done' && <CheckCircle2 size={16} className="text-teal" />}{r.status === 'error' && <XCircle size={16} className="text-red-400" />}{r.status === 'cancelled' && <Ban size={16} className="text-muted" />}
              <span className="flex-1 truncate">{r.name}</span>
              <span className="text-xs capitalize text-muted">{r.status}{r.status === 'running' && r.progress ? ` · ${r.progress}%` : ''}</span>
              {live && <button className="btn px-2 py-0.5 text-xs" onClick={() => window.api.cancel(id)}>Cancel</button>}
            </div>
            {live && <div className="mt-2 h-1.5 overflow-hidden rounded bg-panel2"><div className={`h-full rounded bg-brand ${r.status === 'running' && !r.progress ? 'indeterminate' : ''}`} style={r.progress ? { width: `${r.progress}%` } : r.status === 'queued' ? { width: 0 } : undefined} /></div>}
            {r.status === 'error' && <div className="mt-1.5 text-xs text-red-400">{r.error}</div>}
            {r.status === 'done' && r.outputs && (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <span>{fmtSize(inS)} → {fmtSize(outS)}{inS > 0 && outS > 0 && ` (${(((outS - inS) / inS) * 100).toFixed(0)}%)`}{r.outputs.length > 1 && ` · ${r.outputs.length} files`}</span>
                  <span className="flex-1" />
                  <button className="btn px-2 py-0.5 text-xs" onClick={() => window.api.open(r.outputs![0].path)}>Open</button>
                  <button className="btn px-2 py-0.5 text-xs" onClick={() => window.api.show(r.outputs![0].path)}>Show in folder</button>
                </div>
                {r.note && <div className="mt-1.5 text-xs text-muted">{r.note}</div>}
                {r.warnings?.map((w, i) => <div key={i} className="mt-1.5 flex items-start gap-1.5 text-xs text-brand"><AlertTriangle size={13} className="mt-0.5 shrink-0" />{w}</div>)}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
