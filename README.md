# FormatFlow

**Every File. Every Format. One Place.**

FormatFlow is an offline desktop app for Windows that converts, compresses, edits and manages files: images, PDFs, documents, video, audio and archives. Everything runs on your own computer. There is no cloud, no account, no login and no upload. Your files never leave your PC.

<!--
Add screenshots here after you take them (Win + Shift + S), save them in docs/screenshots/, then uncomment:
![Home](docs/screenshots/home.png)
![PDF to Word](docs/screenshots/pdf-to-word.png)
-->

## Features

**Image tools**
- Convert between JPG, PNG, WEBP, TIFF, GIF and ICO
- Compress and resize images, with batch processing and thumbnails

**PDF tools**
- Merge, split by page or range, compress
- Organize pages visually: select, rotate, delete, reorder, extract
- Images to PDF, PDF to images (JPG or PNG), page numbers, text watermark
- Page previews for every PDF tool

**Document tools**
- PDF to Word (keeps headings, paragraphs, bullet lists, tables including bordered forms, merged cells and images)
- PDF to Excel, PDF to PowerPoint, PDF to text
- Offline OCR for scanned PDFs and photos (English included, more languages can be added)
- Word, Excel and PowerPoint to PDF, and DOCX / ODT / RTF / XLS / PPT conversions (uses LibreOffice)

**Video tools** (bundled FFmpeg)
- Convert (MP4, MKV, MOV, AVI, WEBM), compress with presets or a custom bitrate, with a size estimate
- Trim, extract audio, make GIFs, extract frames, and preview before converting

**Audio tools**
- Convert (MP3, AAC, M4A, OGG, Opus, WAV, FLAC), compress, trim, merge, change volume, extract from video

**Archives** (bundled 7-Zip)
- Create ZIP and 7Z, with optional AES-256 passwords
- Extract ZIP, 7Z, RAR, TAR, GZ, BZ2 and XZ, view the contents, extract only selected files

**Everywhere**
- Smart file detection: drop any file and see only the tools that can really work with it
- Batch queue with per-file progress, cancel, and retry of failed items
- Conversion history with search and filters, stored locally in SQLite
- Dark and light themes, settings for defaults, storage information

## Privacy and safety

- 100% offline: no network access is needed to convert files
- Original files are never modified, and existing files are never overwritten (new files get a number suffix)
- The real file type is detected from the file contents, not just the extension
- Archive extraction blocks unsafe paths (zip-slip) and removes links; extracted files are never run
- Secure Electron setup: context isolation on, Node integration off, sandboxed window, validated IPC

## Install (Windows 10 / 11, 64-bit)

Download the installer from the **Releases** page, run it, then open **FormatFlow** from the Start menu or Windows search.
The installer is not code-signed, so Windows SmartScreen may warn you: choose **More info > Run anyway**.

Word, Excel and PowerPoint conversions need [LibreOffice](https://www.libreoffice.org/download/) (free) installed once. Everything else works out of the box.

## Build from source

Requirements: Windows, [Node.js](https://nodejs.org/) LTS.

```powershell
npm install
npm run dev        # run in development
npm run dist       # build the installer into the release folder
```

If the build stops with "Cannot create symbolic link", turn on Windows Developer Mode or run the terminal as Administrator.
`npm run dist:dir` builds just the app folder without an installer.

## Tech stack

| Area | Technology |
|---|---|
| App shell | Electron |
| Interface | React, TypeScript, Tailwind CSS, Vite |
| Database | SQLite (sql.js) |
| Images | Sharp |
| PDF | pdf-lib, pdf.js |
| Documents | docx, ExcelJS, PptxGenJS, mammoth, LibreOffice (optional) |
| OCR | Tesseract (tesseract.js) |
| Video and audio | FFmpeg |
| Archives | 7-Zip, node-unrar-js |

Heavy work runs in worker threads and child processes, so the interface never freezes and every job can be cancelled.

## Project structure

```
electron/          main process, secure preload bridge, job queue, database
electron/engines/  image, PDF, layout analysis, OCR, Office, media (FFmpeg), archive (7-Zip)
src/               React interface (pages, components, tool definitions)
scripts/           helper scripts (icon generation)
build/             app icon
```

## Known limitations

- PDF to Word is best-effort: complex layouts, multi-column pages and unusual fonts may need manual fixing
- PDF to PowerPoint creates picture slides (the text is not editable)
- PDF compression only optimises structure; it does not re-compress embedded images
- RAR files can be extracted but not created
- Password-protecting and unlocking PDFs is not available yet
- BMP images are not supported
- The video preview player cannot play some codecs (such as HEVC), but conversion still works

## Roadmap

- Image crop, rotate, flip and before/after comparison
- PDF password protect and unlock
- Phone access over local Wi-Fi

## Licenses of bundled components

FormatFlow bundles or uses FFmpeg (the bundled build includes GPL components such as x264), 7-Zip (LGPL, with the unRAR license restriction), Tesseract OCR (Apache-2.0) and pdf.js (Apache-2.0). LibreOffice (MPL) is installed separately by the user. Check the licenses of these components before redistributing builds of the app.

## License

Choose a license for the FormatFlow source code before publishing it (for example MIT), and add it as a `LICENSE` file.
