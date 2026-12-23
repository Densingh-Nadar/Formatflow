const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const { num, progress, baseName, writeUnique, parseRanges } = require('./common');

async function loadPdf(p) {
  try { return await PDFDocument.load(await fs.promises.readFile(p)); }
  catch (e) {
    if (/encrypted/i.test(e.message)) throw new Error(`${path.basename(p)} is password-protected. Unlocking is not available yet.`);
    throw new Error(`${path.basename(p)} could not be read (corrupted or not a valid PDF).`);
  }
}
const SIZES = { a4: [595.28, 841.89], letter: [612, 792] };

async function imagesToPdf(job) {
  const o = job.options, out = await PDFDocument.create();
  const size = ['image', 'a4', 'letter'].includes(o.pageSize) ? o.pageSize : 'a4', margin = num(o.margin, 0, 100, 24);
  for (let i = 0; i < job.inputs.length; i++) {
    const s = sharp(job.inputs[i]).rotate(), meta = await sharp(job.inputs[i]).rotate().metadata();
    const buf = await (meta.hasAlpha ? s.png() : s.jpeg({ quality: 92 })).toBuffer();
    const img = meta.hasAlpha ? await out.embedPng(buf) : await out.embedJpg(buf);
    let [pw, ph] = size === 'image' ? [Math.min(img.width * 0.75, 1800), Math.min(img.height * 0.75, 1800)] : SIZES[size];
    if (size !== 'image' && img.width > img.height) [pw, ph] = [ph, pw];
    const page = out.addPage([pw, ph]);
    const m = size === 'image' ? 0 : margin, k = Math.min((pw - 2 * m) / img.width, (ph - 2 * m) / img.height);
    page.drawImage(img, { x: (pw - img.width * k) / 2, y: (ph - img.height * k) / 2, width: img.width * k, height: img.height * k });
    progress(((i + 1) / job.inputs.length) * 95);
  }
  return [await writeUnique(job.outDir, job.inputs.length === 1 ? baseName(job.inputs[0]) : 'images', 'pdf', await out.save())];
}

exports.run = async (job) => {
  const kind = job.type.split('.')[1], o = job.options, outputs = [];
  if (job.type === 'img.toPdf') return { outputs: await imagesToPdf(job) };

  if (kind === 'merge') {
    const out = await PDFDocument.create();
    for (let i = 0; i < job.inputs.length; i++) {
      const src = await loadPdf(job.inputs[i]);
      (await out.copyPages(src, src.getPageIndices())).forEach((pg) => out.addPage(pg));
      progress(((i + 1) / job.inputs.length) * 95);
    }
    outputs.push(await writeUnique(job.outDir, 'merged', 'pdf', await out.save()));
  } else if (kind === 'split') {
    const src = await loadPdf(job.inputs[0]), n = src.getPageCount(), base = baseName(job.inputs[0]);
    const groups = o.mode === 'ranges' ? parseRanges(o.ranges, n) : src.getPageIndices().map((i) => [i + 1, i + 1]);
    for (let g = 0; g < groups.length; g++) {
      const [a, b] = groups[g], out = await PDFDocument.create();
      (await out.copyPages(src, Array.from({ length: b - a + 1 }, (_, k) => a - 1 + k))).forEach((pg) => out.addPage(pg));
      outputs.push(await writeUnique(job.outDir, `${base}-${a === b ? a : a + '-' + b}`, 'pdf', await out.save()));
      progress(((g + 1) / groups.length) * 100);
    }
  } else if (kind === 'compress') { // structural optimisation only
    const src = await loadPdf(job.inputs[0]);
    outputs.push(await writeUnique(job.outDir, baseName(job.inputs[0]) + '-optimized', 'pdf', await src.save({ useObjectStreams: true })));
  } else if (kind === 'organize') { // pages: [{i, rot}] in final order
    const src = await loadPdf(job.inputs[0]), n = src.getPageCount();
    const list = Array.isArray(o.pages) ? o.pages : [];
    if (!list.length || list.length > 5000) throw new Error('No pages selected');
    for (const p of list) if (!Number.isInteger(p.i) || p.i < 0 || p.i >= n || ![0, 90, 180, 270].includes(p.rot)) throw new Error('Invalid page selection');
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, list.map((p) => p.i));
    copied.forEach((pg, k) => { pg.setRotation(degrees((pg.getRotation().angle + list[k].rot) % 360)); out.addPage(pg); });
    outputs.push(await writeUnique(job.outDir, baseName(job.inputs[0]) + '-organized', 'pdf', await out.save()));
  } else if (kind === 'numbers') {
    const doc = await loadPdf(job.inputs[0]), font = await doc.embedFont(StandardFonts.Helvetica);
    const size = num(o.size, 6, 48, 11), start = num(o.start, -999, 9999, 1), total = doc.getPageCount(), pos = String(o.position || 'bottom-center');
    doc.getPages().forEach((pg, i) => {
      const n = start + i, text = o.format === 'page-n' ? `Page ${n}` : o.format === 'page-n-of-m' ? `Page ${n} of ${total + start - 1}` : String(n);
      const { width, height } = pg.getSize(), w = font.widthOfTextAtSize(text, size);
      const x = pos.endsWith('left') ? 28 : pos.endsWith('right') ? width - 28 - w : (width - w) / 2;
      const y = pos.startsWith('top') ? height - 28 - size : 28;
      pg.drawText(text, { x, y, size, font, color: rgb(0.2, 0.2, 0.2) });
      progress(((i + 1) / total) * 95);
    });
    outputs.push(await writeUnique(job.outDir, baseName(job.inputs[0]) + '-numbered', 'pdf', await doc.save()));
  } else if (kind === 'watermark') {
    const text = String(o.text || '').slice(0, 100).trim();
    if (!text) throw new Error('Enter the watermark text');
    const doc = await loadPdf(job.inputs[0]), font = await doc.embedFont(StandardFonts.HelveticaBold);
    const size = num(o.size, 10, 200, 60), opacity = num(o.opacity, 5, 100, 25) / 100, ang = [0, 45, -45].includes(Number(o.angle)) ? Number(o.angle) : 45;
    const color = { gray: rgb(0.5, 0.5, 0.5), red: rgb(0.85, 0.1, 0.1), blue: rgb(0.1, 0.3, 0.85) }[o.color] || rgb(0.5, 0.5, 0.5);
    let w; try { w = font.widthOfTextAtSize(text, size); } catch { throw new Error('The watermark uses characters that PDF standard fonts cannot draw. Use Latin letters, digits and common punctuation.'); }
    const t = (ang * Math.PI) / 180, h = size * 0.35, total = doc.getPageCount();
    doc.getPages().forEach((pg, i) => {
      const { width, height } = pg.getSize();
      pg.drawText(text, { x: width / 2 - (w / 2) * Math.cos(t) + h * Math.sin(t), y: height / 2 - (w / 2) * Math.sin(t) - h * Math.cos(t), size, font, color, opacity, rotate: degrees(ang) });
      progress(((i + 1) / total) * 95);
    });
    outputs.push(await writeUnique(job.outDir, baseName(job.inputs[0]) + '-watermarked', 'pdf', await doc.save()));
  }
  return { outputs };
};
