const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { progress, baseName, extOf, writeUnique, run, onCancel } = require('./common');

const FAMILY = { doc: 'w', docx: 'w', odt: 'w', rtf: 'w', txt: 'w', xls: 's', xlsx: 's', ods: 's', ppt: 'p', pptx: 'p', odp: 'p' };
const TARGETS = { w: ['pdf', 'docx', 'odt', 'rtf', 'txt'], s: ['pdf', 'xlsx', 'ods'], p: ['pdf', 'pptx', 'odp'] };
const FILTER = { pdf: 'pdf', docx: 'docx', odt: 'odt', rtf: 'rtf', txt: 'txt:Text (encoded):UTF8', xlsx: 'xlsx', ods: 'ods', pptx: 'pptx', odp: 'odp' };

async function textToPdf(text) {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const size = 11, lead = 15, W = 595.28, H = 841.89, M = 56, maxW = W - 2 * M;
  let page = doc.addPage([W, H]), y = H - M, lost = 0;
  const safe = (s) => s.replace(/\t/g, '    ').replace(/[^\x20-\x7E\xA0-\xFF]/g, () => (lost++, '?'));
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const words = safe(raw).split(' '); let line = '';
    const emit = (t) => { if (y < M) { page = doc.addPage([W, H]); y = H - M; } if (t) page.drawText(t, { x: M, y, size, font, color: rgb(0, 0, 0) }); y -= lead; };
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (font.widthOfTextAtSize(t, size) > maxW && line) { emit(line); line = w; } else line = t;
    }
    emit(line);
  }
  return { bytes: await doc.save(), lost };
}

async function runSoffice(soffice, args, tmp) {
  onCancel(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const r = await run(soffice, args, { timeoutMs: 600000 });
  if (r.code !== 0) throw new Error('LibreOffice could not convert this file (exit code ' + r.code + '). It may be corrupted or password-protected.');
}

exports.run = async (job) => {
  const inp = job.inputs[0], from = extOf(inp), to = String(job.options.format || ''), warnings = [];
  const fam = FAMILY[from];
  if (!fam || !TARGETS[fam].includes(to) || from === to) throw new Error(`Converting .${from} to .${to} is not supported.`);
  progress(5);
  // Conversions that do not need LibreOffice
  if (from === 'docx' && to === 'txt') {
    const r = await require('mammoth').extractRawText({ path: inp });
    return { outputs: [await writeUnique(job.outDir, baseName(inp), 'txt', Buffer.from(r.value, 'utf8'))], warnings };
  }
  if (from === 'txt' && to === 'pdf') {
    let text = fs.readFileSync(inp, 'utf8').replace(/^\uFEFF/, '');
    const { bytes, lost } = await textToPdf(text);
    if (lost) warnings.push(`${lost} character(s) outside the Latin alphabet were replaced with "?". Use "Word to PDF" with LibreOffice for full Unicode.`);
    return { outputs: [await writeUnique(job.outDir, baseName(inp), 'pdf', Buffer.from(bytes))], warnings };
  }
  const soffice = job.env && job.env.loPath;
  if (!soffice) throw new Error('LibreOffice is required for this conversion but was not found. Install it (free) from libreoffice.org, then try again.');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'formatflow-'));
  try {
    await runSoffice(soffice, ['--headless', '--norestore', '--nolockcheck', '--nodefault', '--nofirststartwizard', `-env:UserInstallation=${pathToFileURL(path.join(tmp, 'profile')).href}`, '--convert-to', FILTER[to], '--outdir', tmp, inp], tmp);
    progress(85);
    const made = path.join(tmp, baseName(inp) + '.' + to);
    if (!fs.existsSync(made)) throw new Error('LibreOffice did not produce an output file.');
    return { outputs: [await writeUnique(job.outDir, baseName(inp), to, fs.readFileSync(made))], warnings };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
