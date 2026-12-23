import { useEffect, useState } from 'react';
import type { Settings, StorageInfo } from '../types';
import { fmtSize } from '../lib/format';

export default function SettingsPage({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const [info, setInfo] = useState<{ version: string; dbPath: string } | null>(null);
  const [langs, setLangs] = useState<{ code: string; name: string }[]>([]);
  const [lo, setLo] = useState<boolean | null>(null);
  const [st, setSt] = useState<StorageInfo | null>(null);
  const [saved, setSaved] = useState(0);
  const refresh = () => { window.api.storageInfo().then(setSt); window.api.stats().then((s) => setSaved(s.saved)); };
  useEffect(() => { window.api.appInfo().then(setInfo); window.api.ocrLangs().then(setLangs); window.api.loStatus().then((s) => setLo(s.found)); refresh(); }, []);
  const set = async (p: Partial<Settings>) => { onChange(await window.api.settings.set(p)); if (p.outDir) refresh(); };
  const row = 'flex items-center justify-between gap-3';
  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <div className="space-y-4 rounded-xl border border-line bg-panel p-5 text-sm">
        <label className={row}>Theme<select className="input" value={settings.theme} onChange={(e) => set({ theme: e.target.value as Settings['theme'] })}><option value="dark">Dark</option><option value="light">Light</option></select></label>
        <div className="space-y-1"><div>Default output folder</div>
          <div className="flex gap-2"><div className="input min-w-0 flex-1 truncate text-xs">{settings.outDir}</div><button className="btn" onClick={async () => { const d = await window.api.pickFolder(); if (d) set({ outDir: d }); }}>Change</button></div></div>
        <label className="block space-y-1"><div>Default image quality: {settings.imageQuality}</div><input type="range" min={1} max={100} className="w-full accent-orange-500" value={settings.imageQuality} onChange={(e) => set({ imageQuality: +e.target.value })} /></label>
        <label className={row}>Default video compression preset<select className="input" value={settings.videoPreset} onChange={(e) => set({ videoPreset: e.target.value as Settings['videoPreset'] })}><option value="high">High quality</option><option value="balanced">Balanced</option><option value="small">Small size</option></select></label>
        <label className={row}>Default PDF to Images resolution<select className="input" value={settings.pdfDpi} onChange={(e) => set({ pdfDpi: +e.target.value })}><option value={72}>72 dpi (screen)</option><option value={150}>150 dpi (good)</option><option value={300}>300 dpi (print)</option></select></label>
        <label className={row}>Default OCR language<select className="input" value={settings.ocrLang} onChange={(e) => set({ ocrLang: e.target.value })}>{langs.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>
        <label className={row}><span>Files processed at the same time<div className="text-xs text-muted">More is faster on strong PCs but uses more memory.</div></span><select className="input" value={settings.maxParallel} onChange={(e) => set({ maxParallel: +e.target.value })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <p className="text-xs text-muted">Changes apply to tools you open next. The app interface is English only for now.</p>
      </div>
      <div className="space-y-2 rounded-xl border border-line bg-panel p-5 text-sm">
        <div className="font-semibold">Storage</div>
        <div className="grid grid-cols-2 gap-3">
          <div><div className="text-lg font-semibold">{st ? fmtSize(st.outBytes) : '…'}</div><div className="text-xs text-muted">in the output folder{st ? ` (${st.outFiles}${st.capped ? '+' : ''} files)` : ''}</div></div>
          <div><div className="text-lg font-semibold text-teal">{fmtSize(saved)}</div><div className="text-xs text-muted">saved by compressing</div></div>
        </div>
        <div className="text-xs text-muted">History database: {st ? fmtSize(st.dbBytes) : '…'}</div>
      </div>
      <div className="space-y-2 rounded-xl border border-line bg-panel p-5 text-sm">
        <div className="font-semibold">OCR languages</div>
        <div className="text-muted">Installed: {langs.length ? langs.map((l) => l.name).join(', ') : 'none'}</div>
        <p className="text-xs text-muted">To add a language, download its <code>.traineddata</code> file (for example <code>hin.traineddata</code>) from the Tesseract "tessdata_best" project, put it in the folder below, and reopen the tool. No internet is needed afterwards.</p>
        <button className="btn" onClick={() => window.api.openLangFolder()}>Open language folder</button>
      </div>
      <div className="space-y-2 rounded-xl border border-line bg-panel p-5 text-sm">
        <div className="font-semibold">LibreOffice</div>
        <div className={lo ? 'text-teal' : 'text-brand'}>{lo === null ? 'Checking…' : lo ? 'Found. Word, Excel and PowerPoint conversions are available.' : 'Not found. Word/Excel/PowerPoint conversions are unavailable until it is installed.'}</div>
        {lo === false && <button className="btn" onClick={() => window.api.openLoPage()}>Get LibreOffice (free)</button>}
      </div>
      <div className="space-y-2 rounded-xl border border-line bg-panel p-5 text-sm">
        <div className="font-semibold">About FormatFlow</div>
        <div className="text-muted">Version {info?.version} · Every File. Every Format. One Place.</div>
        <div className="text-muted">All processing happens on this computer. No files are uploaded and no account is needed.</div>
        <div className="break-all text-xs text-muted">History database: {info?.dbPath}</div>
        <button className="btn" onClick={async () => { if (confirm('Delete all history records? Your files are not touched.')) { await window.api.history.clear(); refresh(); } }}>Clear conversion history</button>
      </div>
    </div>
  );
}
