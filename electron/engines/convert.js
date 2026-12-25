const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const D = require('docx');
const { open, lib, renderPage } = require('./pdfjs');
const { analyze, bodySize, blocks } = require('./layout');
const ocr = require('./ocr');
const { progress, baseName, extOf, writeUnique } = require('./common');

const IMG_EXT = ['jpg', 'png', 'webp', 'gif', 'tiff'];
const textChars = (p) => p.chars;

// Reads every page of a PDF (text layer, images) and runs OCR where needed.
async function readPdf(inp, o, env, warnings, scale) {
  const L = await lib(), doc = await open(inp), n = doc.numPages, pages = [];
  const mode = ['auto', 'always', 'never'].includes(o.ocr) ? o.ocr : 'auto';
  let engine = null;
  try {
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i), a = await analyze(page, L), noText = textChars(a) < 25;
      if (mode === 'always' || (mode === 'auto' && noText)) {
        engine = engine || (await ocr.create(String(o.lang || 'eng'), env.tessDir));
        a.ocrText = await engine.recognize((await renderPage(page, 2.5, 'png')).buf);
      } else if (noText) {
        warnings.push(`Page ${i} has no text layer and OCR is off.`);
        a.pageImage = (await renderPage(page, 1.5, 'jpg', 85)).buf;
      }
      pages.push(a); page.cleanup();
      progress((i / n) * (scale || 90));
    }
  } finally { if (engine) await engine.close(); }
  return pages;
}
const ocrParas = (t) => t.split(/\n\s*\n/).map((s) => s.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);

const ALIGN = { center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT };
const textPara = (b) => new D.Paragraph({
  alignment: ALIGN[b.align],
  heading: [undefined, D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3][b.heading || 0], bullet: b.bullet ? { level: 0 } : undefined, spacing: { after: 120 },
  children: [new D.TextRun({ text: b.text, bold: b.bold, italics: b.italic, color: '000000', size: Math.max(12, Math.round(b.size * 2)) })] });

// A table rebuilt from drawn border lines: same column widths, merged cells kept.
function gridTable(b, contentPt) {
  const w = b.xs.slice(1).map((x, i) => x - b.xs[i]), total = w.reduce((a, x) => a + x, 0), k = Math.min(1, contentPt / total);
  const cw = w.map((x) => Math.max(120, Math.round(x * k * 20)));
  const rows = Array.from({ length: b.rows }, () => []);
  for (const c of b.cells) rows[c.r].push(c);
  return new D.Table({
    columnWidths: cw, width: { size: cw.reduce((a, x) => a + x, 0), type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED,
    rows: rows.map((r) => new D.TableRow({ children: r.sort((a, z) => a.c - z.c).map((c) => new D.TableCell({
      columnSpan: c.cs > 1 ? c.cs : undefined, rowSpan: c.rs > 1 ? c.rs : undefined,
      width: { size: cw.slice(c.c, c.c + c.cs).reduce((a, x) => a + x, 0), type: D.WidthType.DXA },
      children: c.paras.filter((q) => q.type === 'p').length ? c.paras.filter((q) => q.type === 'p').map(textPara) : [new D.Paragraph('')] })) })),
  });
}

function buildDocx(pages, body) {
  const sections = pages.map((p) => {
    // Word page margins follow the PDF's text margins, so lines wrap where they did in the PDF
    const m = Math.round(Math.min(120, Math.max(24, p.margins ? p.margins.left : 36)));
    const pxW = ((p.width - 2 * m) * 96) / 72, pxH = ((p.height - 72) * 96) / 72, kids = [];
    if (p.ocrText !== undefined) ocrParas(p.ocrText).forEach((t) => kids.push(new D.Paragraph({ children: [new D.TextRun({ text: t, size: Math.round(body * 2) })], spacing: { after: 120 } })));
    else if (p.pageImage) {
      let w = pxW, h = (pxW * p.height) / p.width; if (h > pxH) { h = pxH; w = (pxH * p.width) / p.height; }
      kids.push(new D.Paragraph({ children: [new D.ImageRun({ type: 'jpg', data: p.pageImage, transformation: { width: Math.round(w), height: Math.round(h) } })] }));
    } else {
      for (const b of blocks(p, body)) {
        if (b.type === 'img') {
          let w = (b.w * 96) / 72, h = (b.h * 96) / 72; const s = Math.min(1, pxW / w, pxH / h); w *= s; h *= s;
          kids.push(new D.Paragraph({ alignment: ALIGN[b.align], children: [new D.ImageRun({ type: b.fmt, data: b.data, transformation: { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) } })], spacing: { after: 120 } }));
        } else if (b.type === 'gtable') {
          kids.push(gridTable(b, p.width - 2 * m), new D.Paragraph(''));
        } else if (b.type === 'table') {
          kids.push(new D.Table({ width: { size: 100, type: D.WidthType.PERCENTAGE },
            rows: b.rows.map((r) => new D.TableRow({ children: r.map((t) => new D.TableCell({ width: { size: Math.floor(100 / r.length), type: D.WidthType.PERCENTAGE }, children: [new D.Paragraph({ children: [new D.TextRun({ text: t, size: Math.round(body * 2) })] })] })) })) }));
          kids.push(new D.Paragraph(''));
        } else {
          kids.push(textPara(b));
        }
      }
    }
    if (!kids.length) kids.push(new D.Paragraph(''));
    return { properties: { page: { size: { width: Math.round(p.width * 20), height: Math.round(p.height * 20) }, margin: { top: 720, bottom: 720, left: m * 20, right: m * 20 } } }, children: kids };
  });
  return D.Packer.toBuffer(new D.Document({ styles: { default: { document: { run: { font: 'Arial' } } } }, sections }));
}

const blockText = (b) => {
  if (b.type === 'table') return b.rows.map((r) => r.join('\t')).join('\n');
  if (b.type === 'gtable') { const rows = Array.from({ length: b.rows }, () => []); b.cells.forEach((c) => rows[c.r].push(c.paras.map((q) => q.text || '').join(' ').trim())); return rows.map((r) => r.join('\t')).join('\n'); }
  return (b.bullet ? '• ' : '') + b.text;
};

function pagesToText(pages, body) {
  return pages.map((p) => {
    if (p.ocrText !== undefined) return p.ocrText.trim();
    return blocks(p, body).filter((b) => b.type !== 'img').map(blockText).join('\n\n');
  }).join('\n\n\n');
}

async function toXlsx(pages, body) {
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook();
  const val = (t) => (/^-?\d{1,3}(,\d{3})+(\.\d+)?$|^-?\d+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : t);
  pages.forEach((p, i) => {
    const ws = wb.addWorksheet(`Page ${i + 1}`);
    if (p.ocrText !== undefined) p.ocrText.split('\n').filter((l) => l.trim()).forEach((l) => ws.addRow([l.trim()]));
    else for (const b of blocks(p, body)) {
      if (b.type === 'img') continue;
      if (b.type === 'table') b.rows.forEach((r) => ws.addRow(r.map(val)));
      else if (b.type === 'gtable') {
        const start = ws.rowCount + 1;
        b.cells.forEach((c) => { const cell = ws.getCell(start + c.r, c.c + 1); cell.value = val(c.paras.map((q) => q.text || '').join(' ').trim()); if (c.cs > 1 || c.rs > 1) ws.mergeCells(start + c.r, c.c + 1, start + c.r + c.rs - 1, c.c + c.cs); });
        ws.getRow(start + b.rows).values = [];
      } else ws.addRow([(b.bullet ? '• ' : '') + b.text]);
    }
    ws.columns.forEach((col) => { let m = 8; col.eachCell({ includeEmpty: false }, (cell) => (m = Math.max(m, Math.min(60, String(cell.value ?? '').length + 2)))); col.width = m; });
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

exports.run = async (job) => {
  const inp = job.inputs[0], o = job.options, env = job.env || {}, warnings = [], base = baseName(inp);
  const isPdf = extOf(inp) === 'pdf';
  if (!isPdf && job.type !== 'ocr.run') throw new Error(`${path.basename(inp)} is not a PDF file.`);
  const target = job.type === 'pdf.toDocx' ? 'docx' : job.type === 'pdf.toTxt' ? 'txt' : job.type === 'pdf.toXlsx' ? 'xlsx' : (['txt', 'docx'].includes(o.format) ? o.format : 'txt');
  let pages;
  if (isPdf) pages = await readPdf(inp, job.type === 'ocr.run' ? { ...o, ocr: 'always' } : o, env, warnings, 88);
  else { // OCR of a single image
    if (!IMG_EXT.includes(extOf(inp))) throw new Error('Unsupported input for OCR');
    const png = await sharp(inp).rotate().png().toBuffer(), meta = await sharp(png).metadata(), engine = await ocr.create(String(o.lang || 'eng'), env.tessDir);
    try { pages = [{ width: Math.min(meta.width * 0.75, 612), height: Math.min(meta.height * 0.75, 792), lines: [], images: [], ocrText: await engine.recognize(png) }]; } finally { await engine.close(); }
    progress(80);
  }
  const body = bodySize(pages); let buf;
  if (target === 'docx') buf = await buildDocx(pages, body);
  else if (target === 'xlsx') buf = await toXlsx(pages, body);
  else buf = Buffer.from(pagesToText(pages, body), 'utf8');
  if (target === 'txt' && !buf.toString().trim()) warnings.push('No text was found in this file.');
  return { outputs: [await writeUnique(job.outDir, base, target, buf)], warnings };
};
