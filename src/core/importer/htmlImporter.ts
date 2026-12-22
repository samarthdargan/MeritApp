import JSZip from 'jszip';
import type { DocumentResource, TocHeading } from '../../shared/types';

export interface ImportedHtmlPackage {
  title: string;
  sourceFilename: string;
  htmlContent: string;
  textContent: string;
  resources: Array<{ path: string; mimeType: string; data: ArrayBuffer }>;
  missingReferences: string[];
}

const MIME_BY_EXT: Record<string, string> = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'application/javascript',
  mjs: 'application/javascript',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
  pdf: 'application/pdf',
};

export function guessMimeType(filename: string, fallback = 'application/octet-stream'): string {
  const clean = filename.split('?')[0].split('#')[0];
  const ext = clean.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? fallback;
}

export function normalizeResourcePath(rawPath: string): string {
  const clean = rawPath.split('?')[0].split('#')[0].replace(/\\/g, '/').trim();
  const parts = clean.split('/');
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
    } else {
      stack.push(part);
    }
  }
  return stack.join('/');
}

export function extractHtmlMetadata(
  html: string,
  fallbackFilename: string,
): { title: string; textContent: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const titleEl = doc.querySelector('title')?.textContent?.trim();
  const h1El = doc.querySelector('h1')?.textContent?.trim();
  const fallback = fallbackFilename.replace(/\.(html?|zip)$/i, '').replace(/[_-]+/g, ' ').trim();
  const title = titleEl || h1El || fallback || 'Untitled Document';

  // Clone body and strip scripts/styles to extract clean searchable text
  const bodyClone = doc.body?.cloneNode(true) as HTMLElement | undefined;
  if (bodyClone) {
    bodyClone.querySelectorAll('script, style, noscript, template').forEach((el) => el.remove());
  }
  const textContent = (bodyClone?.textContent || '').replace(/\s+/g, ' ').trim();

  return { title, textContent };
}

export function sanitizeHtmlForSafeMode(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Remove executable and dangerous embedded elements
  doc
    .querySelectorAll('script, object, embed, applet, base, meta[http-equiv="refresh" i]')
    .forEach((el) => el.remove());

  // Strip inline event handlers and javascript:/vbscript: URLs
  const all = doc.querySelectorAll('*');
  for (const el of Array.from(all)) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if (
        (name === 'href' || name === 'src' || name === 'action' || name === 'xlink:href' || name === 'formaction') &&
        (val.startsWith('javascript:') || val.startsWith('vbscript:') || val.startsWith('data:text/html'))
      ) {
        el.removeAttribute(attr.name);
      }
    }
    if (el.tagName === 'IFRAME') {
      // Nested iframes inside safe mode stay sandboxed without scripts
      el.setAttribute('sandbox', '');
      if (el.hasAttribute('srcdoc')) {
        el.setAttribute('srcdoc', sanitizeHtmlForSafeMode(el.getAttribute('srcdoc') || ''));
      }
    }
  }

  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

function isRelativeAssetUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#')) return false;
  if (/^(https?:|data:|blob:|mailto:|tel:|javascript:)/i.test(trimmed)) return false;
  return true;
}

function resolveRelativePath(baseDir: string, ref: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(ref);
    } catch {
      return ref;
    }
  })();
  if (decoded.startsWith('/')) {
    return normalizeResourcePath(decoded.slice(1));
  }
  return normalizeResourcePath(baseDir ? `${baseDir}/${decoded}` : decoded);
}

export function findResourceInMap<T>(
  map: Map<string, T>,
  ref: string,
  baseDir = '',
): T | undefined {
  const exact = resolveRelativePath(baseDir, ref);
  if (map.has(exact)) return map.get(exact);
  const lowerExact = exact.toLowerCase();
  for (const [k, v] of map.entries()) {
    if (k.toLowerCase() === lowerExact) return v;
  }
  // Fallback: match by basename or trailing path segment (helps browser-saved *_files folders)
  const cleanRef = normalizeResourcePath(ref).toLowerCase();
  const basename = cleanRef.split('/').pop() || cleanRef;
  for (const [k, v] of map.entries()) {
    const lk = k.toLowerCase();
    if (lk.endsWith('/' + cleanRef) || lk === cleanRef || lk.endsWith('/' + basename)) {
      return v;
    }
  }
  return undefined;
}

export function rewriteHtmlResources(
  html: string,
  resources: Array<Pick<DocumentResource, 'path' | 'mimeType' | 'data'>>,
  urlFactory: (data: ArrayBuffer, mimeType: string) => string,
): { html: string; missingResources: string[] } {
  const resourceMap = new Map<string, { url: string; mimeType: string; data: ArrayBuffer }>();
  for (const res of resources) {
    const norm = normalizeResourcePath(res.path);
    resourceMap.set(norm, {
      url: urlFactory(res.data, res.mimeType),
      mimeType: res.mimeType,
      data: res.data,
    });
  }

  const missingSet = new Set<string>();
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const rewriteAttr = (el: Element, attr: string) => {
    const val = el.getAttribute(attr);
    if (!val || !isRelativeAssetUrl(val)) return;
    const found = findResourceInMap(resourceMap, val);
    if (found) {
      el.setAttribute(attr, found.url);
    } else {
      missingSet.add(val);
    }
  };

  doc.querySelectorAll('img[src], script[src], source[src], audio[src], video[src], iframe[src]').forEach((el) => {
    rewriteAttr(el, 'src');
  });

  doc.querySelectorAll('link[href]').forEach((el) => {
    const rel = (el.getAttribute('rel') || '').toLowerCase();
    if (rel.includes('stylesheet') || rel.includes('icon')) {
      rewriteAttr(el, 'href');
    }
  });

  // Rewrite url(...) inside inline <style> blocks
  doc.querySelectorAll('style').forEach((styleEl) => {
    const css = styleEl.textContent || '';
    const replaced = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, ref) => {
      if (!isRelativeAssetUrl(ref)) return full;
      const found = findResourceInMap(resourceMap, ref);
      if (found) {
        return `url(${quote}${found.url}${quote})`;
      }
      missingSet.add(ref);
      return full;
    });
    styleEl.textContent = replaced;
  });

  return {
    html: '<!doctype html>\n' + doc.documentElement.outerHTML,
    missingResources: Array.from(missingSet),
  };
}

export function extractCleanReadingHtml(html: string): {
  cleanHtml: string;
  headings: TocHeading[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitizeHtmlForSafeMode(html), 'text/html');

  // Prefer semantic main content if available and substantial
  const candidate =
    doc.querySelector('article') ||
    doc.querySelector('main') ||
    doc.querySelector('[role="main"]') ||
    doc.body;

  const clone = (candidate ?? doc.body).cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('nav, footer, aside, header .nav, .navbar, .sidebar, .advertisement, .ads')
    .forEach((el) => {
      // Only strip chrome elements if they don't contain most of the page
      if ((el.textContent?.length ?? 0) < (clone.textContent?.length ?? 0) * 0.45) {
        el.remove();
      }
    });

  const headings: TocHeading[] = [];
  clone.querySelectorAll('h1, h2, h3, h4').forEach((h, idx) => {
    const text = (h.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    const id = h.id || `margin-heading-${idx + 1}`;
    h.id = id;
    headings.push({
      id,
      text,
      level: Number(h.tagName.slice(1)),
    });
  });

  return { cleanHtml: clone.innerHTML, headings };
}

export function extractHeadingsFromHtml(html: string): TocHeading[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const headings: TocHeading[] = [];
  doc.querySelectorAll('h1, h2, h3, h4').forEach((h, idx) => {
    const text = (h.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    headings.push({
      id: h.id || `margin-heading-${idx + 1}`,
      text,
      level: Number(h.tagName.slice(1)),
    });
  });
  return headings;
}

function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file buffer'));
    reader.readAsArrayBuffer(blob);
  });
}

function readBlobAsText(blob: Blob): Promise<string> {
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file text'));
    reader.readAsText(blob);
  });
}

export async function importZipArchive(file: File): Promise<ImportedHtmlPackage[]> {
  const buffer = await readBlobAsArrayBuffer(file);
  const zip = await JSZip.loadAsync(buffer);
  const htmlEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];
  const otherEntries: Array<{ path: string; entry: JSZip.JSZipObject }> = [];

  zip.forEach((relativePath, entry) => {
    if (entry.dir) return;
    if (relativePath.startsWith('__MACOSX/') || relativePath.endsWith('.DS_Store')) return;
    if (/\.html?$/i.test(relativePath)) {
      htmlEntries.push({ path: relativePath, entry });
    } else {
      otherEntries.push({ path: relativePath, entry });
    }
  });

  if (htmlEntries.length === 0) {
    throw new Error(`ZIP archive "${file.name}" does not contain an .html or .htm file.`);
  }

  // Prefer root-level index.html or shallowest HTML file as main entry
  htmlEntries.sort((a, b) => {
    const aDepth = a.path.split('/').length;
    const bDepth = b.path.split('/').length;
    if (aDepth !== bDepth) return aDepth - bDepth;
    const aIndex = /index\.html?$/i.test(a.path) ? 0 : 1;
    const bIndex = /index\.html?$/i.test(b.path) ? 0 : 1;
    return aIndex - bIndex || a.path.localeCompare(b.path);
  });

  const sharedResources: Array<{ path: string; mimeType: string; data: ArrayBuffer }> = [];
  for (const item of otherEntries) {
    const data = await item.entry.async('arraybuffer');
    sharedResources.push({
      path: normalizeResourcePath(item.path),
      mimeType: guessMimeType(item.path),
      data,
    });
  }

  const mainHtml = htmlEntries[0];
  const htmlContent = await mainHtml.entry.async('string');
  const { title, textContent } = extractHtmlMetadata(htmlContent, mainHtml.path.split('/').pop() || file.name);
  const { missingResources } = rewriteHtmlResources(htmlContent, sharedResources, () => 'data:,');

  return [
    {
      title,
      sourceFilename: mainHtml.path.split('/').pop() || file.name,
      htmlContent,
      textContent,
      resources: sharedResources,
      missingReferences: missingResources,
    },
  ];
}

export async function importFilesList(files: File[]): Promise<ImportedHtmlPackage[]> {
  if (files.length === 0) return [];

  const zipFiles = files.filter((f) => /\.zip$/i.test(f.name));
  const htmlFiles = files.filter((f) => /\.html?$/i.test(f.name));
  const assetFiles = files.filter((f) => !/\.zip$/i.test(f.name) && !/\.html?$/i.test(f.name));

  const packages: ImportedHtmlPackage[] = [];

  for (const zf of zipFiles) {
    const zipPkgs = await importZipArchive(zf);
    packages.push(...zipPkgs);
  }

  // Load any bundled resource assets uploaded alongside HTML files (e.g. *_files folder)
  const sharedResources: Array<{ path: string; mimeType: string; data: ArrayBuffer }> = [];
  for (const asset of assetFiles) {
    const relPath =
      (asset as File & { webkitRelativePath?: string }).webkitRelativePath || asset.name;
    sharedResources.push({
      path: normalizeResourcePath(relPath),
      mimeType: asset.type || guessMimeType(asset.name),
      data: await readBlobAsArrayBuffer(asset),
    });
  }

  for (const hf of htmlFiles) {
    const htmlContent = await readBlobAsText(hf);
    const { title, textContent } = extractHtmlMetadata(htmlContent, hf.name);
    const { missingResources } = rewriteHtmlResources(htmlContent, sharedResources, () => 'data:,');
    packages.push({
      title,
      sourceFilename: hf.name,
      htmlContent,
      textContent,
      resources: sharedResources,
      missingReferences: missingResources,
    });
  }

  if (packages.length === 0) {
    throw new Error('Please select at least one .html, .htm, or .zip file containing HTML.');
  }

  return packages;
}
