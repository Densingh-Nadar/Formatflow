// Shared pdf.js (read/render) helpers. Runs in worker threads only.
const fs = require('fs');
const path = require('path');
let L;
exports.lib = async () => (L = L || (await import('pdfjs-dist/legacy/build/pdf.mjs')));
const pkgDir = path.dirname(require.resolve('pdfjs-dist/package.json'));
// pdf.js demands folder URLs that END WITH "/" (Windows paths end with "\\"), and reads them with fs.readFile,
// which accepts forward slashes on every OS.
const dirUrl = (...parts) => path.join(pkgDir, ...parts).replace(/\\/g, '/') + '/';

exports.open = async (p) => {
  const lib = await exports.lib();
  try {
    return await lib.getDocument({
      data: new Uint8Array(fs.readFileSync(p)), useSystemFonts: true, isEvalSupported: false, verbosity: 0, fontExtraProperties: true,
      standardFontDataUrl: dirUrl('standard_fonts'), cMapUrl: dirUrl('cmaps'), cMapPacked: true, iccUrl: dirUrl('iccs'), wasmUrl: dirUrl('wasm'),
    }).promise;
  } catch (e) {
    if (e && e.name === 'PasswordException') throw new Error(`${path.basename(p)} is password-protected. Unlocking is not available yet.`);
    const why = String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 160);
    throw new Error(`${path.basename(p)} could not be opened: ${why}`);
  }
};
exports.renderPage = async (page, scale, fmt, quality = 85) => {
  const { createCanvas } = require('@napi-rs/canvas');
  const vp = page.getViewport({ scale }), w = Math.ceil(vp.width), h = Math.ceil(vp.height);
  const canvas = createCanvas(w, h), ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { buf: fmt === 'jpg' ? canvas.toBuffer('image/jpeg', quality) : canvas.toBuffer('image/png'), width: w, height: h };
};
