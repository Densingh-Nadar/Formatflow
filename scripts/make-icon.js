// Builds build/icon.ico (16-256 px) from build/icon.png so the installer, the app and its shortcuts all show the FormatFlow logo.
const sharp = require('sharp');
const fs = require('fs');
const SIZES = [16, 24, 32, 48, 64, 128, 256];
(async () => {
  const src = process.argv[2] || 'build/icon.png';
  const imgs = [];
  for (const s of SIZES) imgs.push(await sharp(src).resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer());
  const head = Buffer.alloc(6 + 16 * SIZES.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(SIZES.length, 4);
  let offset = head.length;
  SIZES.forEach((s, i) => {
    const o = 6 + i * 16;
    head[o] = s === 256 ? 0 : s; head[o + 1] = s === 256 ? 0 : s;
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(imgs[i].length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += imgs[i].length;
  });
  fs.writeFileSync('build/icon.ico', Buffer.concat([head, ...imgs]));
  console.log('build/icon.ico written:', fs.statSync('build/icon.ico').size, 'bytes,', SIZES.join('/'), 'px');
})();
