const sharp = require('sharp');
const path = require('path');
const { num, progress, baseName, extOf, writeUnique } = require('./common');

function toIco(png) { // PNG-in-ICO container (valid for Windows Vista+)
  const h = Buffer.alloc(22);
  h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12);
  h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}
exports.run = async (job) => {
  const inp = job.inputs[0], o = job.options, inExt = extOf(inp);
  const kind = job.type.split('.')[1];
  const fmt = kind === 'convert' ? String(o.format) : (['jpg', 'png', 'webp', 'tiff', 'gif'].includes(String(o.format)) ? String(o.format) : inExt);
  if (!['jpg', 'png', 'webp', 'tiff', 'gif', 'ico'].includes(fmt)) throw new Error('Unsupported output format: ' + fmt);
  const q = num(o.quality, 1, 100, 80);
  const animated = ['gif', 'webp'].includes(inExt) && ['gif', 'webp'].includes(fmt);
  let s = sharp(inp, { animated }).rotate();
  progress(10);
  if (kind === 'resize') {
    const w = o.width ? num(o.width, 1, 20000, undefined) : undefined, h = o.height ? num(o.height, 1, 20000, undefined) : undefined;
    if (!w && !h) throw new Error('Enter a width or height');
    s = s.resize({ width: w, height: h, fit: ['inside', 'cover', 'fill'].includes(o.fit) ? o.fit : 'inside', withoutEnlargement: !!o.noEnlarge });
  }
  if (fmt === 'jpg') s = s.flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true });
  else if (fmt === 'png') s = s.png({ compressionLevel: 9, palette: kind === 'compress' && q < 90, quality: q });
  else if (fmt === 'webp') s = s.webp({ quality: q });
  else if (fmt === 'tiff') s = s.tiff({ quality: q, compression: 'lzw' });
  else if (fmt === 'gif') s = s.gif();
  else if (fmt === 'ico') s = s.resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png();
  let buf = await s.toBuffer();
  if (fmt === 'ico') buf = toIco(buf);
  const suffix = kind === 'compress' ? '-compressed' : kind === 'resize' ? '-resized' : '';
  return { outputs: [await writeUnique(job.outDir, baseName(inp) + suffix, fmt, buf)] };
};
