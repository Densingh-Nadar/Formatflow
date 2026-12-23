import { useEffect, useState } from 'react';

export function usePdfThumbs(path: string | undefined, max: number) {
  const [pages, setPages] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [err, setErr] = useState('');
  useEffect(() => {
    setPages([]); setTotal(0); setErr('');
    if (!path) return;
    const token = crypto.randomUUID();
    const off = window.api.onThumb((t) => {
      if (t.token !== token) return;
      if (t.error) setErr(t.error);
      else if (t.page && t.url) { setTotal(t.total ?? 0); setPages((p) => { const n = [...p]; n[t.page! - 1] = t.url!; return n; }); }
    });
    window.api.thumbs(path, token, max);
    return () => { off(); window.api.thumbsCancel(token); };
  }, [path, max]);
  return { pages, total, err };
}

export default function PdfStrip({ path }: { path: string }) {
  const { pages, total, err } = usePdfThumbs(path, 8);
  if (err) return <div className="rounded-md bg-panel2 p-2.5 text-xs text-red-400">Preview unavailable: {err}</div>;
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="mb-2 text-xs text-muted">Preview {total ? `· ${total} page${total > 1 ? 's' : ''}` : '· loading…'}</div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {pages.map((u, i) => u && <img key={i} src={u} className="h-36 shrink-0 rounded border border-line bg-white" />)}
        {total > 8 && <div className="flex h-36 w-20 shrink-0 items-center justify-center text-xs text-muted">+{total - 8} more</div>}
      </div>
    </div>
  );
}
