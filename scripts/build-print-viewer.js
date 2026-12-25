// Bundles the print preview's page viewer (PDF.js) into dist/main.
const path = require('path');
const { buildSync } = require('esbuild');

const root = path.join(__dirname, '..');
buildSync({
  entryPoints: [path.join(root, 'src/printPreview/viewer.ts')],
  outfile: path.join(root, 'dist/main/printPreviewViewer.js'),
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome140',
  define: { 'import.meta.url': '""' },
  logLevel: 'warning',
});
