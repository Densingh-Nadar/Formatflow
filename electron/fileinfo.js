const fs = require('fs');
const path = require('path');

const ALIAS = { jpeg: 'jpg', tif: 'tiff', m4v: 'mp4', '3gp': 'mp4', mpg: 'mpeg', oga: 'ogg', opus: 'ogg', tgz: 'gz', tbz2: 'bz2', txz: 'xz' };
const s = (b, from, to) => b.subarray(from, to).toString('latin1');

// Detect the real format from magic bytes, not the extension.
function detect(b, ext) {
  if (s(b, 0, 4) === '%PDF') return 'pdf';
  if (b[0] === 0x89 && s(b, 1, 4) === 'PNG') return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (s(b, 0, 4) === 'GIF8') return 'gif';
  if (s(b, 0, 4) === 'RIFF') { const t = s(b, 8, 12); if (t === 'WEBP') return 'webp'; if (t === 'AVI ') return 'avi'; if (t === 'WAVE') return 'wav'; }
  if ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a) || (b[0] === 0x4d && b[1] === 0x4d && b[3] === 0x2a)) return 'tiff';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) return 'ico';
  if (s(b, 4, 8) === 'ftyp') { const brand = s(b, 8, 12); return brand === 'qt  ' ? 'mov' : brand === 'M4A ' || ext === 'm4a' ? 'm4a' : 'mp4'; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return s(b, 0, 64).includes('webm') ? 'webm' : 'mkv';
  if (s(b, 0, 4) === 'fLaC') return 'flac';
  if (s(b, 0, 4) === 'OggS') return 'ogg';
  if (s(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x06) !== 0)) return (b[1] & 0xf6) === 0xf0 ? 'aac' : 'mp3';
  if (s(b, 0, 3) === 'FLV') return 'flv';
  if (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2 && b[3] === 0x75) return ext === 'wma' ? 'wma' : 'wmv';
  if (b[0] === 0 && b[1] === 0 && b[2] === 1 && (b[3] === 0xba || b[3] === 0xb3)) return 'mpeg';
  if (s(b, 0, 2) === 'BM') return 'bmp';
  if (s(b, 0, 6) === '7z\xbc\xaf\x27\x1c') return '7z';
  if (s(b, 0, 6) === 'Rar!\x1a\x07') return 'rar';
  if (b[0] === 0x1f && b[1] === 0x8b) return 'gz';
  if (s(b, 0, 3) === 'BZh') return 'bz2';
  if (s(b, 0, 6) === '\xfd7zXZ\x00') return 'xz';
  if (s(b, 257, 262) === 'ustar') return 'tar';
  if (b[0] === 0x50 && b[1] === 0x4b) return 'zip';
  if (s(b, 0, 5) === '{\\rtf') return 'rtf';
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) return 'ole';
  return 'unknown';
}

exports.inspect = (p) => {
  const st = fs.statSync(p);
  let ext = path.extname(p).slice(1).toLowerCase();
  ext = ALIAS[ext] || ext;
  if (st.isDirectory()) return { path: p, name: path.basename(p), size: 0, ext: '', detected: 'folder', mismatch: false, isDir: true };
  if (!st.isFile()) throw new Error('Not a file');
  const fd = fs.openSync(p, 'r');
  const head = Buffer.alloc(4096), n = fs.readSync(fd, head, 0, 4096, 0), buf = Buffer.concat([head.subarray(0, n), Buffer.alloc(Math.max(0, 600 - n))]);
  let tail = Buffer.alloc(0);
  if (st.size > 22) { const len = Math.min(st.size, 262144); tail = Buffer.alloc(len); fs.readSync(fd, tail, 0, len, st.size - len); }
  fs.closeSync(fd);
  let detected = detect(buf, ext);
  if (detected === 'zip') { // OOXML lists its parts in the zip directory at the end; OpenDocument stores a mimetype first
    const t = tail.toString('latin1'), h = head.toString('latin1');
    if (t.includes('word/document.xml')) detected = 'docx';
    else if (t.includes('xl/workbook.xml')) detected = 'xlsx';
    else if (t.includes('ppt/presentation.xml')) detected = 'pptx';
    else if (h.includes('application/vnd.oasis.opendocument.text')) detected = 'odt';
    else if (h.includes('application/vnd.oasis.opendocument.spreadsheet')) detected = 'ods';
    else if (h.includes('application/vnd.oasis.opendocument.presentation')) detected = 'odp';
  } else if (detected === 'ole') detected = ['doc', 'xls', 'ppt'].includes(ext) ? ext : 'unknown';
  else if (detected === 'unknown' && ext === 'txt' && !head.subarray(0, n).includes(0)) detected = 'txt';
  else if (detected === 'mp4' && ext === 'mov') detected = 'mov';
  else if (detected === 'aac' && ext === 'mp3') detected = 'mp3';
  return { path: p, name: path.basename(p), size: st.size, ext, detected, mismatch: detected !== 'unknown' && ext !== detected && !(detected === 'mp4' && ext === 'mov') };
};
