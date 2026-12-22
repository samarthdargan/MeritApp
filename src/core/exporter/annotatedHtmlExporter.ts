import { HIGHLIGHT_COLOR_MAP } from '../../shared/constants';
import type { Annotation, DocumentResource, MarginDocument } from '../../shared/types';
import { restoreAllHighlights } from '../anchoring/highlighter';
import { rewriteHtmlResources, sanitizeHtmlForSafeMode } from '../importer/htmlImporter';

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAnnotatedHtmlExport(params: {
  document: MarginDocument;
  htmlContent: string;
  annotations: Annotation[];
  resources?: DocumentResource[];
  colorLabels?: Record<string, string>;
}): string {
  const { document: marginDoc, htmlContent, annotations, resources = [], colorLabels = {} } = params;

  // 1. Inline any bundled local resources as data URLs so the exported file is 100% self-contained
  let workingHtml = sanitizeHtmlForSafeMode(htmlContent);
  if (resources.length > 0) {
    const rewritten = rewriteHtmlResources(workingHtml, resources, arrayBufferToDataUrl);
    workingHtml = rewritten.html;
  }

  // 2. Parse into a DOM and apply all anchored highlights cleanly
  const parser = new DOMParser();
  const doc = parser.parseFromString(workingHtml, 'text/html');
  restoreAllHighlights(doc, annotations);

  // Add annotation index badges to highlights that carry notes
  const noteById = new Map<string, { num: number; ann: Annotation }>();
  const activeAnnotations = annotations.filter((a) => a.deletedAt === null);
  activeAnnotations.forEach((ann, i) => {
    noteById.set(ann.id, { num: i + 1, ann });
  });

  doc.querySelectorAll<HTMLElement>('span.margin-hl[data-margin-ids]').forEach((span) => {
    const ids = (span.getAttribute('data-margin-ids') || '').split(',').map((s) => s.trim());
    const first = ids.map((id) => noteById.get(id)).find(Boolean);
    if (first && !span.getAttribute('title')) {
      const label = colorLabels[first.ann.color] || HIGHLIGHT_COLOR_MAP[first.ann.color]?.label || first.ann.color;
      span.setAttribute(
        'title',
        first.ann.note ? `[#${first.num} · ${label}] ${first.ann.note}` : `[#${first.num} · ${label}]`,
      );
      span.setAttribute('data-margin-ref', `margin-note-${first.num}`);
    }
  });

  // 3. Inject export styles & collapsible Margin Notes panel
  const exportStyle = doc.createElement('style');
  exportStyle.id = 'margin-export-styles';
  exportStyle.textContent = `
    body { padding-right: 360px !important; box-sizing: border-box; }
    #margin-export-panel {
      position: fixed;
      top: 0;
      right: 0;
      width: 340px;
      height: 100vh;
      overflow-y: auto;
      background: #FAF8F5;
      color: #1F2428;
      border-left: 1px solid #E6E1D9;
      font-family: Inter, system-ui, -apple-system, Segoe UI, sans-serif;
      font-size: 13px;
      line-height: 1.5;
      padding: 18px 16px 32px;
      box-sizing: border-box;
      z-index: 2147483000;
    }
    #margin-export-panel h2 {
      margin: 0 0 4px;
      font-size: 16px;
      color: #0F766E;
    }
    #margin-export-panel .margin-export-meta {
      font-size: 11px;
      color: #5F666D;
      margin-bottom: 14px;
      padding-bottom: 12px;
      border-bottom: 1px solid #E6E1D9;
    }
    #margin-export-panel .margin-export-card {
      background: #FFFFFF;
      border: 1px solid #E6E1D9;
      border-left: 4px solid #0F766E;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
      break-inside: avoid;
    }
    #margin-export-panel .margin-export-quote {
      font-size: 12.5px;
      color: #1F2428;
      margin: 0 0 6px;
      padding: 4px 8px;
      border-radius: 4px;
    }
    #margin-export-panel .margin-export-note {
      margin: 6px 0 0;
      white-space: pre-wrap;
      color: #1F2428;
    }
    #margin-export-panel .margin-export-tags {
      margin-top: 6px;
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    #margin-export-panel .margin-export-tag {
      font-size: 10.5px;
      background: #E6F4F1;
      color: #0F766E;
      padding: 1px 6px;
      border-radius: 999px;
    }
    #margin-export-panel .margin-export-footer {
      font-size: 10.5px;
      color: #5F666D;
      margin-top: 6px;
      display: flex;
      justify-content: space-between;
    }
    @media (max-width: 960px) {
      body { padding-right: 0 !important; }
      #margin-export-panel {
        position: static;
        width: auto;
        height: auto;
        border-left: none;
        border-top: 2px solid #0F766E;
        margin-top: 32px;
      }
    }
    @media print {
      body { padding-right: 0 !important; }
      #margin-export-panel {
        position: static;
        width: auto;
        height: auto;
        border: none;
        border-top: 2px solid #0F766E;
        page-break-before: always;
        background: #FFFFFF;
      }
    }
  `;
  (doc.head || doc.documentElement).appendChild(exportStyle);

  const panel = doc.createElement('aside');
  panel.id = 'margin-export-panel';
  panel.setAttribute('data-margin-ui', 'true');

  const cardsHtml =
    activeAnnotations.length === 0
      ? `<p style="color:#5F666D;">No annotations recorded for this document.</p>`
      : activeAnnotations
          .map((ann, idx) => {
            const cfg = HIGHLIGHT_COLOR_MAP[ann.color] ?? HIGHLIGHT_COLOR_MAP.yellow;
            const label = colorLabels[ann.color] || cfg.label;
            const dateStr = new Date(ann.createdAt).toLocaleDateString();
            const tagsHtml = ann.tags.length
              ? `<div class="margin-export-tags">${ann.tags
                  .map((t) => `<span class="margin-export-tag">#${escapeHtml(t)}</span>`)
                  .join('')}</div>`
              : '';
            const quoteHtml = ann.exactText
              ? `<blockquote class="margin-export-quote" style="background:${cfg.bg};">“${escapeHtml(ann.exactText)}”</blockquote>`
              : '';
            const noteHtml = ann.note.trim()
              ? `<div class="margin-export-note">${escapeHtml(ann.note)}</div>`
              : '';
            return `
              <div class="margin-export-card" id="margin-note-${idx + 1}" style="border-left-color:${cfg.border};">
                <div style="font-size:11px;font-weight:600;color:#5F666D;margin-bottom:4px;">
                  #${idx + 1} · ${escapeHtml(label)}${ann.type === 'document_note' ? ' · Document Note' : ''}${ann.needsRevision ? ' · Revision' : ''}${ann.isFavorite ? ' · ★' : ''}
                </div>
                ${quoteHtml}
                ${noteHtml}
                ${tagsHtml}
                <div class="margin-export-footer">
                  <span>${escapeHtml(ann.type.replace('_', ' '))}</span>
                  <span>${escapeHtml(dateStr)}</span>
                </div>
              </div>
            `;
          })
          .join('\n');

  panel.innerHTML = `
    <h2>Margin Annotations</h2>
    <div class="margin-export-meta">
      <div><strong>${escapeHtml(marginDoc.title)}</strong></div>
      <div>Source: ${escapeHtml(marginDoc.domain)} · ${activeAnnotations.length} annotation${activeAnnotations.length === 1 ? '' : 's'}</div>
      <div>Exported ${escapeHtml(new Date().toLocaleString())}</div>
    </div>
    ${cardsHtml}
  `;
  (doc.body || doc.documentElement).appendChild(panel);

  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export function triggerFileDownload(filename: string, content: string, mimeType = 'text/html;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
