import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const DIST_DIR = path.resolve(process.cwd(), 'dist');
const RELEASE_DIR = path.resolve(process.cwd(), 'release');
const PKG = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'));

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ directory not found. Run npm run build first.');
  process.exit(1);
}

fs.mkdirSync(RELEASE_DIR, { recursive: true });
const zip = new JSZip();

function addDirToZip(dirPath, zipFolder) {
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      addDirToZip(fullPath, zipFolder.folder(entry.name));
    } else {
      zipFolder.file(entry.name, fs.readFileSync(fullPath));
    }
  }
}

addDirToZip(DIST_DIR, zip);
const outPath = path.join(RELEASE_DIR, `margin-extension-v${PKG.version}.zip`);
const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
fs.writeFileSync(outPath, buffer);
console.log(`Packaged extension ZIP: ${outPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
