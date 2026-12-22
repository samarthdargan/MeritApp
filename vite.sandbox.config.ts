import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, 'src/reader/sandboxViewer.ts'),
      name: 'MarginSandboxViewer',
      formats: ['iife'],
      fileName: () => 'sandbox-viewer.js',
    },
  },
});
