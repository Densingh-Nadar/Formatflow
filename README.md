# FormatFlow: Every File. Every Format. One Place.
Offline Windows file converter (Electron + React + TypeScript + Tailwind + SQLite).

## Run
    npm install        # also rebuilds native modules (better-sqlite3, sharp) for Electron
    npm run dev        # development
    npm run dist       # builds the Windows installer into /release

## Status
| Area | Status |
|---|---|
| Layout, sidebar, dashboard, smart file detection, history, settings | Working |
| Image convert / compress / resize (JPG, PNG, WEBP, TIFF, GIF, ICO out) | Working |
| PDF merge, split, organize pages, page numbers, watermark, images to PDF, PDF to images, previews | Working |
| PDF compress | Structure optimisation only (no image re-encoding) |
| PDF to Word / Excel / Text (tables, bullets, images), OCR (offline, English bundled) | Working, best-effort layout |
| PDF to PowerPoint | Working, slides are page pictures (not editable) |
| Word/Excel/PowerPoint to PDF, DOCX/ODT/RTF/XLS/PPT conversions | Needs LibreOffice installed (DOCX to TXT and TXT to PDF need nothing) |
| Video: convert, compress (presets + custom bitrate + size estimate), trim, extract audio, to GIF, extract frames, preview | Working (bundled FFmpeg) |
| Audio: convert, compress, trim, merge, volume, extract from video, preview | Working (bundled FFmpeg) |
| Archives: create ZIP/7Z (AES-256 password), extract ZIP/7Z/RAR/TAR/GZ/BZ2/XZ, viewer, extract selected, batch | Working (bundled 7-Zip + unrar) |
| Batch queue (configurable parallelism, per-file progress and cancel, retry failed) | Working |
| Password-protect / unlock PDF | Not implemented |
| Windows installer build, final offline test pass | Phase 5 (run `npm run dist` on Windows) |

## Third-party components and licences
FFmpeg (bundled build includes GPL components such as x264), 7-Zip (LGPL, with the unRAR licence restriction for RAR),
Tesseract OCR (Apache-2.0), pdf.js (Apache-2.0), LibreOffice (MPL, installed separately). Keep their licence notices
with any installer you distribute, and check the FFmpeg/GPL terms before distributing commercially.

## Install it like a normal Windows app
    npm install
    npm run dist
This creates `release\FormatFlow-Setup-<version>.exe`. Run it: it installs FormatFlow, adds a Start Menu entry and a desktop icon,
so you can open it by typing "FormatFlow" in Windows search. Your history and settings are kept if you reinstall or update.
If the build stops with "Cannot create symbolic link", turn on Windows Developer Mode (Settings > System > For developers)
or run the terminal as Administrator, then run `npm run dist` again.
`npm run dist:dir` builds just the app folder (`release\win-unpacked\FormatFlow.exe`) without an installer.
The installer is not code-signed, so Windows SmartScreen may show "Windows protected your PC": click More info > Run anyway.

## Bundling LibreOffice into the installer (optional)
Copy a portable LibreOffice so that `vendor/libreoffice/program/soffice.exe` exists, then run `npm run dist`.

## Architecture
- `electron/main.js` window, validated IPC, job queue (cancellable), PDF preview streaming, media preview protocol
- `electron/worker.js` runs each job in a worker thread; `electron/engines/*` image, PDF, layout analysis, OCR, Office, media (FFmpeg), archive (7-Zip/unrar)
- `electron/db.js` SQLite (sql.js) history and settings; `electron/fileinfo.js` real file-type detection
- `electron/preload.js` the only bridge to the UI (context isolation on, Node off, sandboxed)
- `src/` React UI
