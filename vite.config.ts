/// <reference types="vitest/config" />
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const LEGAL_CSP = [
  "default-src 'self'",
  "script-src 'none'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

/** Strict per-page CSP injected on production builds only (dev server needs inline HMR scripts). */
const PAGE_CSP: Record<string, string> = {
  'index.html': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' https://lanyard.cnrad.dev data:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
  'studio.html': [
    "default-src 'self'",
    // Google's sign-in script, loaded only when the user connects YouTube for subscriber alerts.
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data:",
    "frame-src 'self' https://accounts.google.com/gsi/",
    "connect-src 'self' https: ws://127.0.0.1:4455",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '),
  'widget.html': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:",
    "connect-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; '),
  // The page the desktop app opens in the browser. It may post only to the app, on this computer.
  'desktop-signin.html': [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data:",
    "frame-src https://accounts.google.com/gsi/",
    "connect-src 'self' https://accounts.google.com/gsi/",
    "form-action http://127.0.0.1:*",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; '),
  'status.html': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self' https: ws://127.0.0.1:4455",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; '),
  'privacy.html': LEGAL_CSP,
  'terms.html': LEGAL_CSP,
};

function productionCsp(): Plugin {
  return {
    name: 'production-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const name = ctx.filename.split(/[\\/]/).pop() ?? '';
        const content = PAGE_CSP[name];
        if (!content) return [];
        return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }];
      },
    },
  };
}

export default defineConfig({
  // Relative asset paths, so the build works under any GitHub Pages sub-path.
  base: './',
  plugins: [react(), tailwindcss(), productionCsp()],
  server: {
    // The desktop app's Rust build writes thousands of files under src-tauri/target. The dev server must not
    // watch them, or every Rust build reloads the open Studio page.
    watch: { ignored: ['**/src-tauri/**'] },
  },
  test: {
    // Keep test discovery out of the Rust build output and other generated folders.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.git/**', '**/src-tauri/**', '**/.github/**'],
  },
  build: {
    rolldownOptions: {
      input: {
        home: resolve(import.meta.dirname, 'index.html'),
        studio: resolve(import.meta.dirname, 'studio.html'),
        widget: resolve(import.meta.dirname, 'widget.html'),
        status: resolve(import.meta.dirname, 'status.html'),
        desktopSignin: resolve(import.meta.dirname, 'desktop-signin.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        terms: resolve(import.meta.dirname, 'terms.html'),
      },
    },
  },
});
