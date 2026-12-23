const fs = require('fs');
const path = require('path');
// Offline OCR: language data is read from a local folder only (no downloads).
exports.create = async (lang, dir) => {
  for (const l of String(lang).split('+')) {
    if (!/^[A-Za-z_]{3,12}$/.test(l) || !fs.existsSync(path.join(dir, l + '.traineddata')))
      throw new Error(`OCR language "${l}" is not installed. Add ${l}.traineddata to the OCR language folder (Settings).`);
  }
  const { createWorker } = require('tesseract.js');
  const w = await createWorker(lang, 1, { langPath: dir, gzip: false, cacheMethod: 'none', logger: () => {} });
  return { recognize: async (buf) => (await w.recognize(buf)).data.text, close: () => w.terminate() };
};
