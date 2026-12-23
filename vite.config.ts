import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Strict CSP is applied to production builds only (dev server needs inline HMR scripts).
const csp = {
  name: 'csp',
  apply: 'build' as const,
  transformIndexHtml: (html: string) =>
    html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' ffmedia:">`),
};
export default defineConfig({ base: './', plugins: [react(), csp], server: { port: 5173, strictPort: true } });
