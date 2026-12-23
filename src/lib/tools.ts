import type { FileInfo } from '../types';

export type Field = {
  key: string; label: string; type: 'select' | 'range' | 'number' | 'text' | 'checkbox' | 'password'; default: unknown; placeholder?: string;
  options?: [string, string][]; optionsFor?: (files: FileInfo[]) => [string, string][]; source?: 'ocrLangs';
  min?: number; max?: number; showIf?: (o: Record<string, any>) => boolean;
};
export type Tool = {
  id: string; job: string; title: string; desc: string; filter: 'image' | 'pdf' | 'doc' | 'ocr' | 'video' | 'audio' | 'videoaudio' | 'archive' | 'any'; accepts: string[]; perFile: boolean;
  minFiles?: number; reorder?: boolean; fields: Field[]; note?: string; fixed?: Record<string, unknown>; out?: string;
  needsLO?: boolean; preview?: boolean; media?: 'video' | 'audio'; estimate?: boolean; folders?: boolean; custom?: 'organizer' | 'viewer';
};

const IMG_IN = ['jpg', 'png', 'webp', 'gif', 'tiff'];
export const VIDEO_IN = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'flv', 'wmv', 'mpeg'];
export const AUDIO_IN = ['mp3', 'wav', 'flac', 'ogg', 'aac', 'm4a', 'wma'];
export const ARCHIVE_IN = ['zip', '7z', 'rar', 'tar', 'gz', 'bz2', 'xz'];
const quality: Field = { key: 'quality', label: 'Quality', type: 'range', min: 1, max: 100, default: 80 };
const lang: Field = { key: 'lang', label: 'OCR language', type: 'select', source: 'ocrLangs', default: 'eng' };
const ocrMode: Field = { key: 'ocr', label: 'OCR for scanned pages', type: 'select', default: 'auto',
  options: [['auto', 'Automatic (only pages without text)'], ['always', 'Always (ignore existing text)'], ['never', 'Off']] };

export const IMAGE_TOOLS: Tool[] = [
  { id: 'convert', job: 'image.convert', title: 'Image Converter', desc: 'Convert between image formats', filter: 'image', accepts: IMG_IN, perFile: true,
    note: 'Output: JPG, PNG, WEBP, TIFF, GIF, ICO. BMP is not available (the bundled image engine cannot read or write it).',
    fields: [{ key: 'format', label: 'Output format', type: 'select', default: 'webp', options: [['jpg', 'JPG'], ['png', 'PNG'], ['webp', 'WEBP'], ['tiff', 'TIFF'], ['gif', 'GIF'], ['ico', 'ICO (256×256)']] },
      { ...quality, showIf: (o) => ['jpg', 'webp', 'tiff'].includes(o.format) }] },
  { id: 'compress', job: 'image.compress', title: 'Image Compressor', desc: 'Reduce file size', filter: 'image', accepts: ['jpg', 'png', 'webp'], perFile: true,
    note: 'Lower quality means smaller files. For PNG, quality below 90 reduces the colour palette.', fields: [quality] },
  { id: 'resize', job: 'image.resize', title: 'Image Resizer', desc: 'Resize your images', filter: 'image', accepts: IMG_IN, perFile: true,
    fields: [{ key: 'width', label: 'Width (px)', type: 'number', default: 1280 }, { key: 'height', label: 'Height (px)', type: 'number', default: '' },
      { key: 'fit', label: 'Fit', type: 'select', default: 'inside', options: [['inside', 'Keep aspect ratio'], ['cover', 'Crop to fill'], ['fill', 'Stretch']] },
      { key: 'noEnlarge', label: 'Never enlarge smaller images', type: 'checkbox', default: true }, quality] },
];

export const PDF_TOOLS: Tool[] = [
  { id: 'merge', job: 'pdf.merge', title: 'Merge', desc: 'Combine PDFs into one', filter: 'pdf', accepts: ['pdf'], perFile: false, minFiles: 2, reorder: true, preview: true, fields: [] },
  { id: 'split', job: 'pdf.split', title: 'Split', desc: 'Split by page or range', filter: 'pdf', accepts: ['pdf'], perFile: true, preview: true,
    fields: [{ key: 'mode', label: 'Split mode', type: 'select', default: 'each', options: [['each', 'Every page to its own file'], ['ranges', 'Custom ranges']] },
      { key: 'ranges', label: 'Page ranges (each comma group becomes a file)', type: 'text', default: '1-3,5', showIf: (o) => o.mode === 'ranges' }] },
  { id: 'compress', job: 'pdf.compress', title: 'Compress', desc: 'Optimise PDF structure', filter: 'pdf', accepts: ['pdf'], perFile: true, fields: [],
    note: 'This optimises the PDF structure only. It does not re-compress embedded images, so scanned or image-heavy PDFs may barely shrink.' },
  { id: 'organize', job: 'pdf.organize', title: 'Organize Pages', desc: 'Select, rotate, delete, reorder pages', filter: 'pdf', accepts: ['pdf'], perFile: true, fields: [], custom: 'organizer' },
  { id: 'imgpdf', job: 'img.toPdf', title: 'Images to PDF', desc: 'Make a PDF from pictures', filter: 'image', accepts: IMG_IN, perFile: false, reorder: true, out: 'pdf',
    fields: [{ key: 'pageSize', label: 'Page size', type: 'select', default: 'a4', options: [['a4', 'A4 (fit image)'], ['letter', 'US Letter (fit image)'], ['image', 'Same size as image']] },
      { key: 'margin', label: 'Margin (points)', type: 'number', default: 24, showIf: (o) => o.pageSize !== 'image' }] },
  { id: 'toimg', job: 'pdf.toImages', title: 'PDF to Images', desc: 'Save pages as JPG or PNG', filter: 'pdf', accepts: ['pdf'], perFile: true, preview: true,
    fields: [{ key: 'format', label: 'Format', type: 'select', default: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG']] },
      { key: 'dpi', label: 'Resolution', type: 'select', default: '150', options: [['72', '72 dpi (screen)'], ['150', '150 dpi (good)'], ['300', '300 dpi (print)']] },
      { key: 'pages', label: 'Pages (blank = all, e.g. 1-3,5)', type: 'text', default: '' }] },
  { id: 'numbers', job: 'pdf.numbers', title: 'Page Numbers', desc: 'Add page numbers', filter: 'pdf', accepts: ['pdf'], perFile: true, preview: true,
    fields: [{ key: 'position', label: 'Position', type: 'select', default: 'bottom-center', options: [['bottom-center', 'Bottom centre'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-center', 'Top centre'], ['top-right', 'Top right'], ['top-left', 'Top left']] },
      { key: 'format', label: 'Format', type: 'select', default: 'n', options: [['n', '1, 2, 3'], ['page-n', 'Page 1'], ['page-n-of-m', 'Page 1 of 10']] },
      { key: 'size', label: 'Font size', type: 'number', default: 11 }, { key: 'start', label: 'Start at', type: 'number', default: 1 }] },
  { id: 'watermark', job: 'pdf.watermark', title: 'Watermark', desc: 'Stamp text on every page', filter: 'pdf', accepts: ['pdf'], perFile: true, preview: true,
    note: 'Text watermarks support Latin letters, digits and common punctuation.',
    fields: [{ key: 'text', label: 'Watermark text', type: 'text', default: 'CONFIDENTIAL' }, { key: 'size', label: 'Font size', type: 'number', default: 60 },
      { key: 'opacity', label: 'Opacity (%)', type: 'number', default: 25 },
      { key: 'angle', label: 'Angle', type: 'select', default: '45', options: [['45', 'Diagonal ↗'], ['-45', 'Diagonal ↘'], ['0', 'Horizontal']] },
      { key: 'color', label: 'Colour', type: 'select', default: 'gray', options: [['gray', 'Gray'], ['red', 'Red'], ['blue', 'Blue']] }] },
];

const FAMILY: Record<string, 'w' | 's' | 'p'> = { doc: 'w', docx: 'w', odt: 'w', rtf: 'w', txt: 'w', xls: 's', xlsx: 's', ods: 's', ppt: 'p', pptx: 'p', odp: 'p' };
const TARGETS: Record<string, [string, string][]> = {
  w: [['docx', 'Word (DOCX)'], ['odt', 'OpenDocument Text (ODT)'], ['rtf', 'Rich Text (RTF)'], ['txt', 'Plain text (TXT)'], ['pdf', 'PDF']],
  s: [['xlsx', 'Excel (XLSX)'], ['ods', 'OpenDocument Sheet (ODS)'], ['pdf', 'PDF']],
  p: [['pptx', 'PowerPoint (PPTX)'], ['odp', 'OpenDocument Presentation (ODP)'], ['pdf', 'PDF']],
};
const WORD = ['doc', 'docx', 'odt', 'rtf', 'txt'], SHEET = ['xls', 'xlsx', 'ods'], SLIDES = ['ppt', 'pptx', 'odp'];

export const DOC_TOOLS: Tool[] = [
  { id: 'pdfword', job: 'pdf.toDocx', title: 'PDF to Word', desc: 'Convert PDF to editable DOCX', filter: 'pdf', accepts: ['pdf'], perFile: true, out: 'docx', preview: true,
    note: 'Keeps headings, paragraphs, tables (including bordered forms), bullets and images where it can. Complex layouts, multi-column pages and unusual fonts may need manual formatting afterwards. Scanned pages are read with OCR.',
    fields: [ocrMode, { ...lang, showIf: (o) => o.ocr !== 'never' }] },
  { id: 'ocr', job: 'ocr.run', title: 'OCR', desc: 'Read text from scans and photos', filter: 'ocr', accepts: [...IMG_IN, 'pdf'], perFile: true,
    note: 'Accuracy depends on scan quality. Clear, straight pages at 200-300 dpi work best. Add more languages in Settings.',
    fields: [{ key: 'format', label: 'Output', type: 'select', default: 'txt', options: [['txt', 'Text file (TXT)'], ['docx', 'Word (DOCX)']] }, lang] },
  { id: 'pdftext', job: 'pdf.toTxt', title: 'Extract Text', desc: 'PDF text to a TXT file', filter: 'pdf', accepts: ['pdf'], perFile: true, out: 'txt', preview: true, fields: [ocrMode, { ...lang, showIf: (o) => o.ocr !== 'never' }] },
  { id: 'pdfexcel', job: 'pdf.toXlsx', title: 'PDF to Excel', desc: 'Tables and lines to XLSX', filter: 'pdf', accepts: ['pdf'], perFile: true, out: 'xlsx', preview: true, fields: [],
    note: 'Tables keep their cells; other text becomes one row per line. Scanned PDFs are not supported here (use OCR first).' },
  { id: 'pdfppt', job: 'pdf.toPptx', title: 'PDF to PowerPoint', desc: 'Pages as slides', filter: 'pdf', accepts: ['pdf'], perFile: true, out: 'pptx', preview: true, fields: [],
    note: 'Each page becomes one picture slide. The text on the slides is NOT editable.' },
  { id: 'word2pdf', job: 'doc.convert', title: 'Word to PDF', desc: 'DOC, DOCX, ODT, RTF, TXT', filter: 'doc', accepts: WORD, perFile: true, out: 'pdf', fixed: { format: 'pdf' }, needsLO: true, fields: [] },
  { id: 'excel2pdf', job: 'doc.convert', title: 'Excel to PDF', desc: 'XLS, XLSX, ODS', filter: 'doc', accepts: SHEET, perFile: true, out: 'pdf', fixed: { format: 'pdf' }, needsLO: true, fields: [] },
  { id: 'ppt2pdf', job: 'doc.convert', title: 'PowerPoint to PDF', desc: 'PPT, PPTX, ODP', filter: 'doc', accepts: SLIDES, perFile: true, out: 'pdf', fixed: { format: 'pdf' }, needsLO: true, fields: [] },
  { id: 'convertdoc', job: 'doc.convert', title: 'Convert Documents', desc: 'DOCX, ODT, RTF, TXT, XLSX, ODS, PPTX…', filter: 'doc', accepts: [...WORD, ...SHEET, ...SLIDES], perFile: true, needsLO: true,
    note: 'Choose files of the same kind (all documents, all spreadsheets or all presentations). DOCX to TXT and TXT to PDF work without LibreOffice.',
    fields: [{ key: 'format', label: 'Convert to', type: 'select', default: 'docx',
      optionsFor: (files) => { const fam = new Set(files.map((f) => FAMILY[f.detected])); if (fam.size !== 1) return []; const f = [...fam][0]; return TARGETS[f].filter(([v]) => !files.every((x) => x.detected === v)); } }] },
];

// ---------- video ----------
const resolution: Field = { key: 'height', label: 'Resolution (never enlarges)', type: 'select', default: '',
  options: [['', 'Original'], ['2160', '4K (2160p)'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p'], ['360', '360p'], ['240', '240p']] };
const vpreset: Field = { key: 'preset', label: 'Quality', type: 'select', default: 'balanced', options: [['high', 'High quality'], ['balanced', 'Balanced'], ['small', 'Small size'], ['custom', 'Custom bitrate']] };
const vkbps: Field = { key: 'kbps', label: 'Video bitrate (kbps)', type: 'number', default: 2000, showIf: (o) => o.preset === 'custom' };
const akbps: Field = { key: 'audioKbps', label: 'Audio bitrate (kbps)', type: 'select', default: '128', options: [['64', '64'], ['96', '96'], ['128', '128'], ['192', '192'], ['256', '256']], showIf: (o) => o.preset === 'custom' };
const AUDIO_FORMATS: [string, string][] = [['mp3', 'MP3'], ['aac', 'AAC'], ['m4a', 'M4A (AAC)'], ['ogg', 'OGG (Vorbis)'], ['opus', 'Opus'], ['wav', 'WAV (lossless)'], ['flac', 'FLAC (lossless)']];
const LOSSY = ['mp3', 'aac', 'm4a', 'ogg', 'opus'];
const abitrate = (def = '192'): Field => ({ key: 'bitrate', label: 'Bitrate (kbps)', type: 'select', default: def, options: [['64', '64'], ['96', '96'], ['128', '128'], ['160', '160'], ['192', '192'], ['256', '256'], ['320', '320']], showIf: (o) => LOSSY.includes(o.format) });
const startF: Field = { key: 'start', label: 'Start (e.g. 1:30)', type: 'text', default: '', placeholder: '0:00' };
const endF: Field = { key: 'end', label: 'End (blank = to the end)', type: 'text', default: '', placeholder: '2:00' };
const toAudio: Tool = { id: 'toaudio', job: 'video.toAudio', title: 'Extract Audio', desc: 'Save the sound of a video', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video',
  fields: [{ key: 'format', label: 'Audio format', type: 'select', default: 'mp3', options: AUDIO_FORMATS }, abitrate()] };

export const VIDEO_TOOLS: Tool[] = [
  { id: 'vconvert', job: 'video.convert', title: 'Convert', desc: 'MP4, MKV, MOV, AVI, WEBM', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video',
    note: 'Re-encodes with H.264 (VP9 for WEBM). The original is never changed. WEBM is slower to encode.',
    fields: [{ key: 'format', label: 'Output format', type: 'select', default: 'mp4', options: [['mp4', 'MP4'], ['mkv', 'MKV'], ['mov', 'MOV'], ['avi', 'AVI'], ['webm', 'WEBM']] }, vpreset, resolution, vkbps, akbps] },
  { id: 'vcompress', job: 'video.compress', title: 'Compress', desc: 'Make videos smaller', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video', estimate: true,
    note: 'Keeps the original format where possible. "Small size" also limits big videos to 720p. The estimate is rough: the real size depends on the picture.',
    fields: [vpreset, resolution, vkbps, akbps] },
  { id: 'vtrim', job: 'video.trim', title: 'Trim', desc: 'Cut a part of a video', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video',
    fields: [startF, endF, { key: 'mode', label: 'Mode', type: 'select', default: 'fast', options: [['fast', 'Fast (no re-encoding, nearest keyframe)'], ['precise', 'Precise (re-encodes, slower)']] }] },
  toAudio,
  { id: 'vgif', job: 'video.toGif', title: 'To GIF', desc: 'Make an animated GIF', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video',
    note: 'Up to 60 seconds. GIFs get large quickly: keep the width and frame rate low.',
    fields: [startF, { key: 'duration', label: 'Length (seconds, max 60)', type: 'number', default: 5 }, { key: 'width', label: 'Width (px)', type: 'number', default: 480 }, { key: 'fps', label: 'Frames per second', type: 'number', default: 12 }] },
  { id: 'vframes', job: 'video.frames', title: 'Extract Frames', desc: 'Save frames as pictures', filter: 'video', accepts: VIDEO_IN, perFile: true, media: 'video',
    fields: [{ key: 'every', label: 'One frame every (seconds)', type: 'number', default: 1 }, { key: 'format', label: 'Format', type: 'select', default: 'jpg', options: [['jpg', 'JPG'], ['png', 'PNG']] },
      startF, { key: 'duration', label: 'Length (blank = rest of video)', type: 'text', default: '', placeholder: '0:30' }, { key: 'max', label: 'Maximum frames', type: 'number', default: 300 }] },
];

// ---------- audio ----------
export const AUDIO_TOOLS: Tool[] = [
  { id: 'aconvert', job: 'audio.convert', title: 'Convert', desc: 'MP3, WAV, FLAC, AAC, OGG, M4A', filter: 'audio', accepts: AUDIO_IN, perFile: true, media: 'audio',
    fields: [{ key: 'format', label: 'Output format', type: 'select', default: 'mp3', options: AUDIO_FORMATS }, abitrate(), { key: 'volume', label: 'Volume change (dB)', type: 'range', min: -20, max: 20, default: 0 }] },
  { id: 'acompress', job: 'audio.compress', title: 'Compress', desc: 'Smaller audio files', filter: 'audio', accepts: AUDIO_IN, perFile: true, media: 'audio',
    note: 'Lower bitrates make smaller files with less quality. 96 kbps is fine for speech; use 192 kbps or more for music.',
    fields: [{ key: 'format', label: 'Output format', type: 'select', default: 'mp3', options: AUDIO_FORMATS.filter(([v]) => LOSSY.includes(v)) }, abitrate('96')] },
  { id: 'atrim', job: 'audio.trim', title: 'Trim', desc: 'Cut a part of a track', filter: 'audio', accepts: AUDIO_IN, perFile: true, media: 'audio', note: 'Cuts without re-encoding, so quality is unchanged.', fields: [startF, endF] },
  { id: 'amerge', job: 'audio.merge', title: 'Merge', desc: 'Join tracks one after another', filter: 'audio', accepts: AUDIO_IN, perFile: false, minFiles: 2, reorder: true,
    note: 'Tracks play in the order shown. Mixed formats are fine; the result is stereo, 44.1 kHz.',
    fields: [{ key: 'format', label: 'Output format', type: 'select', default: 'mp3', options: AUDIO_FORMATS }, abitrate()] },
  { ...toAudio, id: 'aextract', title: 'From Video' },
];

// ---------- archives ----------
export const ARCHIVE_TOOLS: Tool[] = [
  { id: 'acreate', job: 'archive.create', title: 'Create Archive', desc: 'ZIP or 7Z from files and folders', filter: 'any', accepts: ['*'], perFile: false, folders: true,
    note: 'Passwords use AES-256 encryption. If you forget the password, the archive cannot be opened (not even by us).',
    fields: [{ key: 'format', label: 'Format', type: 'select', default: 'zip', options: [['zip', 'ZIP (opens everywhere)'], ['7z', '7Z (smaller, needs 7-Zip)']] },
      { key: 'level', label: 'Compression', type: 'select', default: 'normal', options: [['store', 'None (fastest)'], ['fast', 'Fast'], ['normal', 'Normal'], ['max', 'Maximum (slowest)']] },
      { key: 'password', label: 'Password (optional)', type: 'password', default: '' }] },
  { id: 'aextract', job: 'archive.extract', title: 'Extract', desc: 'ZIP, 7Z, RAR, TAR, GZ, BZ2, XZ', filter: 'archive', accepts: ARCHIVE_IN, perFile: true,
    note: 'Files go into a new folder, existing files are never overwritten, and extracted files are never run. Unsafe paths in an archive are blocked. RAR files can be extracted but not created.',
    fields: [{ key: 'password', label: 'Password (if the archive has one)', type: 'password', default: '' }] },
  { id: 'viewer', job: 'archive.extract', title: 'Archive Viewer', desc: 'Look inside, extract selected files', filter: 'archive', accepts: ARCHIVE_IN, perFile: true, fields: [], custom: 'viewer' },
];

export const CATEGORIES = [
  { page: 'image', title: 'Image', tools: IMAGE_TOOLS }, { page: 'pdf', title: 'PDF', tools: PDF_TOOLS }, { page: 'document', title: 'Document', tools: DOC_TOOLS },
  { page: 'video', title: 'Video', tools: VIDEO_TOOLS }, { page: 'audio', title: 'Audio', tools: AUDIO_TOOLS }, { page: 'compression', title: 'Archive', tools: ARCHIVE_TOOLS },
] as const;
export const TOOL_TITLES: Record<string, string> = Object.fromEntries(
  CATEGORIES.flatMap((c) => c.tools.map((t) => [t.job, ['video', 'audio', 'pdf', 'compression'].includes(c.page) && !t.title.includes(c.title) ? `${c.title} ${t.title}` : t.title])));
