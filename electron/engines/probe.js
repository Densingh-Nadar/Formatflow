// ffprobe wrapper, usable from the main process and from workers.
const { execFile } = require('child_process');
const path = require('path');
exports.probe = (bin, file) => new Promise((resolve, reject) => {
  if (!bin) return reject(new Error('The media engine (ffprobe) was not found.'));
  execFile(bin, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file], { timeout: 30000, maxBuffer: 20e6, windowsHide: true }, (e, out) => {
    if (e) return reject(new Error(`${path.basename(file)} is not a readable media file.`));
    try { resolve(exports.summarize(JSON.parse(out))); } catch { reject(new Error('Could not read media information.')); }
  });
});
exports.summarize = (j) => {
  const v = (j.streams || []).find((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
  const a = (j.streams || []).find((s) => s.codec_type === 'audio');
  const fr = v && v.avg_frame_rate && v.avg_frame_rate.includes('/') ? v.avg_frame_rate.split('/').map(Number) : null;
  return {
    duration: Number(j.format && j.format.duration) || Number(v && v.duration) || Number(a && a.duration) || 0,
    size: Number(j.format && j.format.size) || 0,
    bitrate: Number(j.format && j.format.bit_rate) || 0,
    video: v ? { codec: v.codec_name, width: v.width, height: v.height, fps: fr && fr[1] ? Math.round((fr[0] / fr[1]) * 100) / 100 : 0, bitrate: Number(v.bit_rate) || 0 } : null,
    audio: a ? { codec: a.codec_name, channels: a.channels, sampleRate: Number(a.sample_rate) || 0, bitrate: Number(a.bit_rate) || 0 } : null,
  };
};
