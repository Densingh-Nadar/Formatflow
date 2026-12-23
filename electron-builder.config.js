const fs = require('fs');
// No asar: worker threads, native modules (sharp, canvas), FFmpeg and 7-Zip run straight from disk.
// To bundle LibreOffice, copy a portable LibreOffice into vendor/libreoffice (so that
// vendor/libreoffice/program/soffice.exe exists) before running `npm run dist`.
module.exports = {
  appId: 'com.formatflow.app',
  productName: 'FormatFlow',
  copyright: 'FormatFlow',
  asar: false,
  artifactName: 'FormatFlow-Setup-${version}.${ext}',
  directories: { buildResources: 'build', output: 'release' },
  files: ['electron/**', 'dist/**', 'build/icon.png', 'package.json'],
  extraResources: fs.existsSync('vendor/libreoffice') ? [{ from: 'vendor/libreoffice', to: 'libreoffice' }] : [],
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'build/icon.ico' },
  nsis: {
    oneClick: false,                       // normal install wizard (choose folder)
    perMachine: false,                     // installs for this user: no administrator rights needed
    allowToChangeInstallationDirectory: true,
    createStartMenuShortcut: true,         // makes "FormatFlow" appear in Start and Windows search
    createDesktopShortcut: 'always',
    shortcutName: 'FormatFlow',
    runAfterFinish: true,
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
    uninstallDisplayName: 'FormatFlow',
    deleteAppDataOnUninstall: false,       // keeps your history and settings if you reinstall
  },
};
