import { useEffect, useState } from 'react';
import type { FileInfo, MediaInfo } from '../types';
import type { Tool } from '../lib/tools';
import { fmtDuration, fmtSize } from '../lib/format';

// rough output size: depends on the picture, so it is labelled an estimate
function estimate(info: MediaInfo, o: Record<string, any>): number | null {
  if (!info.duration || !info.video) return null;
  const h = Number(o.height) || 0, scale = h && h < info.video.height ? (h / info.video.height) ** 2 : 1;
  if (o.preset === 'custom') return (((Number(o.kbps) || 0) + (Number(o.audioKbps) || 128)) * 1000 / 8) * info.duration;
  const f = ({ high: 0.8, balanced: 0.5, small: 0.3 } as Record<string, number>)[o.preset] ?? 0.5, a = ({ high: 192, balanced: 128, small: 96 } as Record<string, number>)[o.preset] ?? 128;
  const vb = info.video.bitrate || info.bitrate * 0.9;
  return ((vb * f * scale + a * 1000) / 8) * info.duration;
}

export default function MediaPanel({ tool, file, opts }: { tool: Tool; file: FileInfo; opts: Record<string, any> }) {
  const [info, setInfo] = useState<MediaInfo | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [playErr, setPlayErr] = useState(false);
  useEffect(() => {
    setInfo(null); setUrl(null); setPlayErr(false);
    window.api.probe(file.path).then(setInfo);
    window.api.mediaUrl(file.path).then(setUrl);
  }, [file.path]);
  const est = info && !info.error && tool.estimate ? estimate(info, opts) : null;
  const isVideo = tool.media === 'video' && info && !info.error && info.video;
  return (
    <div className="space-y-2 rounded-xl border border-line bg-panel p-3">
      <div className="text-xs text-muted">Preview</div>
      {url && !playErr && (isVideo
        ? <video key={url} src={url} controls preload="metadata" className="max-h-64 w-full rounded bg-black" onError={() => setPlayErr(true)} />
        : <audio key={url} src={url} controls preload="metadata" className="w-full" onError={() => setPlayErr(true)} />)}
      {playErr && <div className="text-xs text-muted">This format cannot be played in the preview, but it can still be converted.</div>}
      {!info && <div className="text-xs text-muted">Reading file details…</div>}
      {info?.error && <div className="text-xs text-red-400">{info.error}</div>}
      {info && !info.error && (
        <div className="text-xs text-muted">
          {fmtDuration(info.duration)}{info.video && ` · ${info.video.width}×${info.video.height}${info.video.fps ? ` · ${info.video.fps} fps` : ''}`}{info.video && ` · ${info.video.codec.toUpperCase()}`}{info.audio && ` · ${info.audio.codec.toUpperCase()}${info.audio.channels ? (info.audio.channels > 1 ? ' stereo' : ' mono') : ''}`} · {fmtSize(file.size)}
        </div>
      )}
      {est && <div className="rounded-md bg-panel2 px-2.5 py-1.5 text-xs">Estimated output: <b>≈ {fmtSize(est)}</b> <span className="text-muted">(rough estimate; original {fmtSize(file.size)})</span></div>}
    </div>
  );
}
