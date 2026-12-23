const { parentPort } = require('worker_threads');
const { open, renderPage } = require('./pdfjs');
const { num, progress, baseName, writeUnique, parsePages } = require('./common');

exports.run = async (job) => {
  const inp = job.inputs[0], o = job.options, doc = await open(inp), n = doc.numPages;

  if (job.type === 'pdf.preview') { // streams thumbnails to the UI one by one
    const max = Math.min(n, num(o.max, 1, 1000, 12));
    for (let i = 1; i <= max; i++) {
      const page = await doc.getPage(i), w = page.getViewport({ scale: 1 }).width;
      const r = await renderPage(page, num(o.width, 60, 600, 170) / w, 'jpg', 65);
      parentPort.postMessage({ thumb: { page: i, total: n, url: 'data:image/jpeg;base64,' + r.buf.toString('base64') } });
      page.cleanup();
    }
    return { outputs: [] };
  }
  const outputs = [];
  if (job.type === 'pdf.toImages') {
    const idx = parsePages(o.pages, n), fmt = o.format === 'png' ? 'png' : 'jpg', scale = num(o.dpi, 36, 600, 150) / 72, q = num(o.quality, 1, 100, 85);
    for (let k = 0; k < idx.length; k++) {
      const page = await doc.getPage(idx[k] + 1), r = await renderPage(page, scale, fmt, q);
      outputs.push(await writeUnique(job.outDir, `${baseName(inp)}-page-${idx[k] + 1}`, fmt, r.buf));
      page.cleanup(); progress(((k + 1) / idx.length) * 100);
    }
  } else { // pdf.toPptx: each page becomes a picture slide (not editable text)
    const PptxGenJS = require('pptxgenjs'), pptx = new PptxGenJS();
    const first = await doc.getPage(1), v = first.getViewport({ scale: 1 }), W = v.width / 72, H = v.height / 72;
    pptx.defineLayout({ name: 'PDF', width: W, height: H }); pptx.layout = 'PDF';
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i), r = await renderPage(page, 150 / 72, 'jpg', 88);
      const w = (r.width / 150), h = (r.height / 150), s = Math.min(W / w, H / h);
      pptx.addSlide().addImage({ data: 'image/jpeg;base64,' + r.buf.toString('base64'), x: (W - w * s) / 2, y: (H - h * s) / 2, w: w * s, h: h * s });
      page.cleanup(); progress((i / n) * 95);
    }
    outputs.push(await writeUnique(job.outDir, baseName(inp), 'pptx', await pptx.write({ outputType: 'nodebuffer' })));
  }
  return { outputs };
};
