// Video and audio jobs, powered by the bundled FFmpeg. Progress is real: it comes from FFmpeg's own timestamps.
const fs = require('fs');
const path = require('path');
const { probe } = require('./probe');
const { num, progress, baseName, extOf, writeUnique, uniquePath, tmpName, run, onCancel } = require('./common');

const AUDIO = {
  mp3: (k) => ['-c:a', 'libmp3lame', '-b:a', k + 'k'],
  aac: (k) => ['-c:a', 'aac', '-b:a', k + 'k', '-f', 'adts'],
  m4a: (k) => ['-c:a', 'aac', '-b:a', k + 'k'],
  ogg: (k) => ['-c:a', 'libvorbis', '-b:a', k + 'k'],
  opus: (k) => ['-c:a', 'libopus', '-b:a', k + 'k'],
  wav: () => ['-c:a', 'pcm_s16le'],
  flac: () => ['-c:a', 'flac'],
};
const CRF = { x264: { high: 18, balanced: 23, small: 28 }, vp9: { high: 24, balanced: 31, small: 38 } };
const PRESET_AUDIO = { high: 192, balanced: 128, small: 96 };
const CONTAINERS = ['mp4', 'mkv', 'mov', 'avi', 'webm'];

// "90", "1:30", "01:02:03.5" -> seconds (null when blank)
function parseTime(v, label) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(s)) throw new Error(`${label} must look like 90, 1:30 or 00:01:30.5`);
  return s.split(':').reduce((a, x) => a * 60 + Number(x), 0);
}

function videoArgs(fmt, o, srcHeight) {
  const preset = ['high', 'balanced', 'small', 'custom'].includes(o.preset) ? o.preset : 'balanced';
  const webm = fmt === 'webm', codec = webm ? 'libvpx-vp9' : 'libx264', fam = webm ? 'vp9' : 'x264';
  const a = ['-c:v', codec];
  if (preset === 'custom') a.push('-b:v', num(o.kbps, 50, 100000, 2000) + 'k');
  else a.push('-crf', String(CRF[fam][preset]), ...(webm ? ['-b:v', '0'] : []));
  if (webm) a.push('-deadline', 'good', '-cpu-used', '4', '-row-mt', '1');
  else a.push('-preset', 'medium', '-pix_fmt', 'yuv420p');
  if (fmt === 'mp4' || fmt === 'mov') a.push('-movflags', '+faststart');
  // resolution: only ever scales DOWN; width is kept even
  let h = num(o.height, 0, 4320, 0);
  if (preset === 'small' && o.capSmall !== false && !h && srcHeight > 720 && o.autoCap) h = 720;
  const vf = h ? ['-vf', `scale=-2:min(ih\\,${h})`] : [];
  const abr = preset === 'custom' ? num(o.audioKbps, 32, 512, 128) : PRESET_AUDIO[preset];
  const au = webm ? ['-c:a', 'libopus', '-b:a', abr + 'k'] : fmt === 'avi' ? ['-c:a', 'libmp3lame', '-b:a', abr + 'k'] : ['-c:a', 'aac', '-b:a', abr + 'k'];
  return [...vf, ...a, ...au];
}

// Runs ffmpeg writing to a temporary file, then moves it to a free output name. Cancel removes the partial file.
async function encode(job, args, { ext, base, duration, suffix = '' }) {
  const tmp = tmpName(job.outDir, ext);
  onCancel(() => { try { fs.unlinkSync(tmp); } catch { /* nothing written yet */ } });
  let last = 0;
  const onStdout = (chunk) => {
    for (const line of chunk.split(/\r?\n/)) {
      const m = line.match(/^out_time(?:_us|_ms)?=(.+)$/);
      if (!m || !duration) continue;
      let t = NaN;
      if (m[1].includes(':')) t = m[1].split(':').reduce((a, x) => a * 60 + Number(x), 0);
      else if (/^\d+$/.test(m[1])) t = Number(m[1]) / 1e6;
      if (Number.isFinite(t)) { const p = Math.min(99, (t / duration) * 100); if (p - last >= 1) { last = p; progress(p); } }
    }
  };
  const r = await run(job.env.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', '-nostats', ...args, tmp], { onStdout });
  if (r.code !== 0) {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    const msg = (r.err.split(/\r?\n/).filter(Boolean).pop() || 'unknown error').replace(job.outDir, '…');
    throw new Error(/Invalid data found|moov atom not found/i.test(msg) ? 'The file looks corrupted or is not a valid media file.' : `FFmpeg could not finish: ${msg}`);
  }
  const final = uniquePath(job.outDir, base + suffix, ext);
  fs.renameSync(tmp, final);
  return { path: final, size: fs.statSync(final).size };
}

exports.run = async (job) => {
  const o = job.options, warnings = [], t = job.type, kind = t.split('.')[1], inp = job.inputs[0], inExt = extOf(inp);
  if (!job.env.ffmpeg) throw new Error('The media engine (FFmpeg) is missing from this installation.');
  const info = await probe(job.env.ffprobe, inp);
  const needVideo = t.startsWith('video.') && kind !== 'toAudio';
  if (needVideo && !info.video) throw new Error('This file has no video track.');
  if ((kind === 'toAudio' || t.startsWith('audio.')) && !info.audio) throw new Error('This file has no audio track.');
  const base = baseName(inp);
  progress(2);

  if (t === 'video.convert' || t === 'video.compress') {
    const fmt = t === 'video.compress' ? (CONTAINERS.includes(inExt) ? inExt : 'mp4') : (CONTAINERS.includes(o.format) ? o.format : 'mp4');
    const args = ['-i', inp, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', ...videoArgs(fmt, { ...o, autoCap: t === 'video.compress' }, info.video.height)];
    const out = await encode(job, args, { ext: fmt, base, duration: info.duration, suffix: t === 'video.compress' ? '-compressed' : '' });
    if (t === 'video.compress' && out.size >= fs.statSync(inp).size) warnings.push('The result is not smaller than the original: this video was already compressed efficiently. Try the "Small size" preset or a lower resolution.');
    return { outputs: [out], warnings };
  }

  if (t === 'video.trim' || t === 'audio.trim') {
    const start = parseTime(o.start, 'Start') ?? 0, end = parseTime(o.end, 'End');
    if (end !== null && end <= start) throw new Error('End must be later than Start.');
    if (info.duration && start >= info.duration) throw new Error(`Start is beyond the end of the file (${info.duration.toFixed(1)} s long).`);
    const dur = end === null ? null : end - start;
    const copy = t === 'audio.trim' || o.mode !== 'precise';
    const isVideo = t === 'video.trim';
    const ext = copy ? (inExt === 'asf' ? 'wmv' : inExt) : (CONTAINERS.includes(inExt) ? inExt : 'mp4');
    const args = ['-ss', String(start), '-i', inp, ...(dur ? ['-t', String(dur)] : []), ...(isVideo ? ['-map', '0:v:0', '-map', '0:a:0?'] : ['-map', '0:a:0']),
      ...(copy ? ['-c', 'copy', '-avoid_negative_ts', 'make_zero'] : videoArgs(ext, { preset: 'balanced' }, 0))];
    const total = dur || Math.max(0.1, info.duration - start);
    const out = await encode(job, args, { ext, base, duration: total, suffix: '-trimmed' });
    if (isVideo && copy) warnings.push('Fast mode cuts at the nearest keyframe, so the start can be off by a second or two. Use Precise mode for exact cuts.');
    return { outputs: [out], warnings };
  }

  if (t === 'video.toAudio' || t === 'audio.convert' || t === 'audio.compress') {
    const fmt = AUDIO[o.format] ? o.format : 'mp3', kbps = num(o.bitrate, 32, 512, 192), vol = Number(o.volume) || 0;
    const af = vol ? ['-af', `volume=${Math.max(-30, Math.min(30, vol))}dB`] : [];
    const args = ['-i', inp, '-vn', '-map', '0:a:0', ...af, ...AUDIO[fmt](kbps)];
    const out = await encode(job, args, { ext: fmt, base, duration: info.duration, suffix: t === 'audio.compress' ? '-compressed' : '' });
    if (t === 'audio.compress' && out.size >= fs.statSync(inp).size) warnings.push('The result is not smaller than the original. Try a lower bitrate.');
    return { outputs: [out], warnings };
  }

  if (t === 'audio.merge') {
    const fmt = AUDIO[o.format] ? o.format : 'mp3', kbps = num(o.bitrate, 32, 512, 192);
    const infos = [info];
    for (const f of job.inputs.slice(1)) { const i = await probe(job.env.ffprobe, f); if (!i.audio) throw new Error(`${path.basename(f)} has no audio track.`); infos.push(i); }
    const n = job.inputs.length;
    const fc = job.inputs.map((_, i) => `[${i}:a:0]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo[a${i}]`).join(';') + ';' + job.inputs.map((_, i) => `[a${i}]`).join('') + `concat=n=${n}:v=0:a=1[out]`;
    const args = [...job.inputs.flatMap((f) => ['-i', f]), '-filter_complex', fc, '-map', '[out]', ...AUDIO[fmt](kbps)];
    return { outputs: [await encode(job, args, { ext: fmt, base: 'merged', duration: infos.reduce((a, i) => a + i.duration, 0) })], warnings };
  }

  if (t === 'video.toGif') {
    const fps = num(o.fps, 1, 30, 12), width = num(o.width, 64, 1280, 480), start = parseTime(o.start, 'Start') ?? 0, dur = Math.min(60, num(o.duration, 1, 60, 5));
    const vf = `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4`;
    const out = await encode(job, ['-ss', String(start), '-t', String(dur), '-i', inp, '-an', '-filter_complex', vf, '-loop', '0'], { ext: 'gif', base, duration: Math.min(dur, Math.max(0.1, info.duration - start)) });
    if (out.size > 25 * 1048576) warnings.push('This GIF is large. Lower the width, frame rate or length to shrink it.');
    return { outputs: [out], warnings };
  }

  if (t === 'video.frames') {
    const every = Math.max(0.05, Math.min(3600, Number(o.every) || 1)), fmt = o.format === 'png' ? 'png' : 'jpg', max = num(o.max, 1, 5000, 300);
    const start = parseTime(o.start, 'Start') ?? 0, dur = parseTime(o.duration, 'Length');
    const dir = uniquePath(job.outDir, base + '-frames', '');
    fs.mkdirSync(dir);
    onCancel(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ } });
    const span = dur || Math.max(0.1, info.duration - start);
    const args = ['-ss', String(start), ...(dur ? ['-t', String(dur)] : []), '-i', inp, '-an', '-vf', `fps=1/${every}`, '-frames:v', String(max), ...(fmt === 'jpg' ? ['-q:v', '2'] : []), path.join(dir, `frame-%04d.${fmt}`)];
    const r = await run(job.env.ffmpeg, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args]);
    const files = fs.readdirSync(dir);
    if (r.code !== 0 || !files.length) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error('No frames could be extracted. ' + (r.err.split(/\r?\n/).filter(Boolean).pop() || '')); }
    progress(95);
    const size = files.reduce((a, f) => a + fs.statSync(path.join(dir, f)).size, 0);
    return { outputs: [{ path: dir, size }], warnings, note: `${files.length} frame${files.length > 1 ? 's' : ''} saved in the folder${files.length === max && span / every > max ? ` (stopped at the ${max}-frame limit)` : ''}.` };
  }
  throw new Error('Unknown media job: ' + t);
};
