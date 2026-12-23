// Runs one job in a worker thread. Originals are never modified; outputs never overwrite existing files.
const { workerData: job, parentPort } = require('worker_threads');
const fs = require('fs');

const ENGINE = {
  'image.convert': 'image', 'image.compress': 'image', 'image.resize': 'image',
  'pdf.merge': 'pdfops', 'pdf.split': 'pdfops', 'pdf.compress': 'pdfops', 'pdf.organize': 'pdfops', 'pdf.numbers': 'pdfops', 'pdf.watermark': 'pdfops', 'img.toPdf': 'pdfops',
  'pdf.toImages': 'render', 'pdf.toPptx': 'render', 'pdf.preview': 'render',
  'pdf.toDocx': 'convert', 'pdf.toTxt': 'convert', 'pdf.toXlsx': 'convert', 'ocr.run': 'convert',
  'doc.convert': 'office',
  'video.convert': 'media', 'video.compress': 'media', 'video.trim': 'media', 'video.toAudio': 'media', 'video.toGif': 'media', 'video.frames': 'media',
  'audio.convert': 'media', 'audio.compress': 'media', 'audio.trim': 'media', 'audio.merge': 'media',
  'archive.create': 'archive', 'archive.extract': 'archive', 'archive.list': 'archive',
};
(async () => {
  try {
    const inSize = job.inputs.reduce((a, p) => a + fs.statSync(p).size, 0);
    const res = await require('./engines/' + ENGINE[job.type]).run(job);
    parentPort.postMessage({ done: true, inSize, ...res });
  } catch (e) {
    parentPort.postMessage({ done: true, error: e.message || String(e) });
  }
})();
