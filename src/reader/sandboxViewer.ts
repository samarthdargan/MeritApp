import {
  clearAllHighlightsFromDom,
  emphasizeHighlightInDom,
  ensureHighlightStyles,
  getAnnotationIdsFromElement,
  removeHighlightFromDom,
  renderHighlightRange,
  restoreAllHighlights,
  scrollToHighlightInDom,
  setHighlightsHiddenInDom,
  updateHighlightMetaInDom,
} from '../core/anchoring/highlighter';
import { captureAnchorFromRange, isIgnoredNode } from '../core/anchoring/textStream';
import {
  extractCleanReadingHtml,
  rewriteHtmlResources,
  sanitizeHtmlForSafeMode,
} from '../core/importer/htmlImporter';
import type { ReadingPreferences, TocHeading } from '../shared/types';
import type { ParentToSandboxMessage, SandboxToParentMessage } from './sandboxProtocol';

let activeBlobUrls: string[] = [];
let activeRange: Range | null = null;
let scrollDebounce: number | null = null;
let listenersBound = false;

function postToParent(msg: SandboxToParentMessage): void {
  window.parent.postMessage(msg, '*');
}

function revokeOldBlobs(): void {
  for (const url of activeBlobUrls) {
    URL.revokeObjectURL(url);
  }
  activeBlobUrls = [];
}

function buildCleanReadingCss(prefs: ReadingPreferences): string {
  const palette =
    prefs.theme === 'dark'
      ? { bg: '#16191D', fg: '#E6E2DC', muted: '#9DA5AE', border: '#2D333B', codeBg: '#22272E' }
      : prefs.theme === 'sepia'
        ? { bg: '#F4ECD8', fg: '#3B2F23', muted: '#6E5C49', border: '#DFD2B8', codeBg: '#EBE1C8' }
        : { bg: '#FAF8F5', fg: '#1F2428', muted: '#5F666D', border: '#E6E1D9', codeBg: '#F1EDE6' };

  return `
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: ${palette.bg};
      color: ${palette.fg};
    }
    body {
      padding: 40px 28px 96px;
      font-family: Georgia, Charter, Cambria, 'Times New Roman', serif;
      font-size: ${prefs.fontSize}px;
      line-height: ${prefs.lineHeight};
      -webkit-font-smoothing: antialiased;
    }
    #margin-clean-main {
      max-width: ${prefs.contentWidth}px;
      margin: 0 auto;
    }
    h1, h2, h3, h4 {
      font-family: Inter, system-ui, -apple-system, sans-serif;
      line-height: 1.3;
      margin-top: 1.6em;
      margin-bottom: 0.6em;
    }
    a { color: #0F766E; }
    p { margin: 0.9em 0; }
    img {
      max-width: 100%;
      height: auto;
      border-radius: 6px;
      ${prefs.hideImages ? 'display: none !important;' : ''}
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.2em 0;
      font-size: 0.9em;
    }
    th, td {
      border: 1px solid ${palette.border};
      padding: 8px 10px;
      text-align: left;
    }
    pre, code {
      font-family: 'JetBrains Mono', Consolas, monospace;
      background: ${palette.codeBg};
      border-radius: 5px;
    }
    code { padding: 2px 5px; font-size: 0.88em; }
    pre { padding: 14px; overflow-x: auto; }
    blockquote {
      margin: 1.2em 0;
      padding: 6px 16px;
      border-left: 3px solid #0F766E;
      color: ${palette.muted};
    }
  `;
}

function extractLiveHeadings(doc: Document): TocHeading[] {
  const headings: TocHeading[] = [];
  doc.querySelectorAll('h1, h2, h3, h4').forEach((el, idx) => {
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (!el.id) {
      el.id = `margin-h-${idx + 1}`;
    }
    headings.push({
      id: el.id,
      text,
      level: Number(el.tagName.slice(1)),
    });
  });
  return headings;
}

function clearPreviousDocumentHead(): void {
  document.querySelectorAll('[data-margin-doc-node="true"]').forEach((el) => el.remove());
}

function mountDocumentHtml(
  html: string,
  viewMode: 'original' | 'clean',
  interactiveMode: boolean,
  readingPrefs: ReadingPreferences,
): void {
  clearPreviousDocumentHead();
  document.body.innerHTML = '';
  document.body.removeAttribute('style');
  document.body.removeAttribute('class');

  if (viewMode === 'clean') {
    const { cleanHtml } = extractCleanReadingHtml(html);
    const style = document.createElement('style');
    style.setAttribute('data-margin-doc-node', 'true');
    style.textContent = buildCleanReadingCss(readingPrefs);
    document.head.appendChild(style);

    const main = document.createElement('main');
    main.id = 'margin-clean-main';
    main.innerHTML = cleanHtml;
    document.body.appendChild(main);
    ensureHighlightStyles(document);
    return;
  }

  const effectiveHtml = interactiveMode ? html : sanitizeHtmlForSafeMode(html);
  const parser = new DOMParser();
  const parsed = parser.parseFromString(effectiveHtml, 'text/html');

  // Copy stylesheets & head metadata (skip scripts for controlled handling below)
  const scriptsToRun: HTMLScriptElement[] = [];

  for (const node of Array.from(parsed.head.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    if (el.tagName === 'SCRIPT') {
      if (interactiveMode) scriptsToRun.push(el as HTMLScriptElement);
      continue;
    }
    if (el.tagName === 'STYLE' || el.tagName === 'LINK') {
      const cloned = document.importNode(el, true) as HTMLElement;
      cloned.setAttribute('data-margin-doc-node', 'true');
      document.head.appendChild(cloned);
    }
  }

  // Copy body attributes (class, style, data-*)
  for (const attr of Array.from(parsed.body.attributes)) {
    if (!interactiveMode && attr.name.toLowerCase().startsWith('on')) continue;
    document.body.setAttribute(attr.name, attr.value);
  }

  // Import body children (extract scripts so they execute only when interactiveMode is explicitly enabled)
  for (const child of Array.from(parsed.body.childNodes)) {
    const imported = document.importNode(child, true);
    if (imported.nodeType === Node.ELEMENT_NODE) {
      const el = imported as HTMLElement;
      if (el.tagName === 'SCRIPT') {
        if (interactiveMode) scriptsToRun.push(el as HTMLScriptElement);
        continue;
      }
      el.querySelectorAll('script').forEach((s) => {
        if (interactiveMode) scriptsToRun.push(s as HTMLScriptElement);
        s.remove();
      });
    }
    document.body.appendChild(imported);
  }

  ensureHighlightStyles(document);

  // Execute embedded educational widget scripts ONLY in explicit Interactive Mode
  // (still isolated inside MV3's opaque `null` sandbox origin — zero access to chrome.* or MarginDB)
  if (interactiveMode && scriptsToRun.length > 0) {
    for (const oldScript of scriptsToRun) {
      const liveScript = document.createElement('script');
      liveScript.setAttribute('data-margin-doc-node', 'true');
      for (const attr of Array.from(oldScript.attributes)) {
        liveScript.setAttribute(attr.name, attr.value);
      }
      if (!oldScript.src) {
        liveScript.textContent = oldScript.textContent || '';
      }
      document.body.appendChild(liveScript);
    }
  }
}

function bindDocumentEventsOnce(): void {
  if (listenersBound) return;
  listenersBound = true;

  const emitSelection = () => {
    const sel = document.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      activeRange = null;
      postToParent({
        type: 'SELECTION_CHANGED',
        hasSelection: false,
        anchor: null,
        rect: null,
        overlappingIds: [],
      });
      return;
    }
    const text = sel.toString().trim();
    if (!text) {
      activeRange = null;
      postToParent({
        type: 'SELECTION_CHANGED',
        hasSelection: false,
        anchor: null,
        rect: null,
        overlappingIds: [],
      });
      return;
    }
    const range = sel.getRangeAt(0);
    if (isIgnoredNode(range.startContainer) || isIgnoredNode(range.endContainer)) {
      return;
    }
    const rect = range.getBoundingClientRect();
    const anchor = captureAnchorFromRange(document.body || document.documentElement, range);
    const startIds = getAnnotationIdsFromElement(
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement,
    );
    const endIds = getAnnotationIdsFromElement(
      range.endContainer.nodeType === Node.ELEMENT_NODE
        ? range.endContainer
        : range.endContainer.parentElement,
    );
    activeRange = range.cloneRange();
    postToParent({
      type: 'SELECTION_CHANGED',
      hasSelection: true,
      anchor,
      rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      overlappingIds: Array.from(new Set([...startIds, ...endIds])),
    });
  };

  document.addEventListener('mouseup', () => window.setTimeout(emitSelection, 10));
  document.addEventListener('keyup', (e) => {
    if (e.shiftKey || e.key.startsWith('Arrow')) {
      window.setTimeout(emitSelection, 10);
    }
  });

  document.addEventListener('click', (e) => {
    const sel = document.getSelection();
    if (sel && !sel.isCollapsed) return;
    const ids = getAnnotationIdsFromElement(e.target);
    if (ids.length > 0) {
      const chosenId = ids[ids.length - 1];
      postToParent({ type: 'HIGHLIGHT_CLICKED', annotationId: chosenId });
    } else {
      postToParent({
        type: 'SELECTION_CHANGED',
        hasSelection: false,
        anchor: null,
        rect: null,
        overlappingIds: [],
      });
    }
  });

  document.addEventListener(
    'error',
    (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'IMG' || target.tagName === 'LINK' || target.tagName === 'SCRIPT')) {
        const src = target.getAttribute('src') || target.getAttribute('href') || '';
        if (src) postToParent({ type: 'RESOURCE_ERROR', src });
      }
    },
    true,
  );

  window.addEventListener(
    'scroll',
    () => {
      if (scrollDebounce) window.clearTimeout(scrollDebounce);
      scrollDebounce = window.setTimeout(() => {
        const scrollY = window.scrollY;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const progress = Math.min(100, Math.round((scrollY / maxScroll) * 100));
        postToParent({ type: 'SCROLL_UPDATE', scrollY, progress });
      }, 200);
    },
    { passive: true },
  );
}

bindDocumentEventsOnce();

window.addEventListener('message', (event: MessageEvent<ParentToSandboxMessage>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

  switch (msg.type) {
    case 'LOAD_DOCUMENT': {
      revokeOldBlobs();
      activeRange = null;

      const urlFactory = (data: ArrayBuffer, mimeType: string) => {
        const blob = new Blob([data], { type: mimeType });
        const url = URL.createObjectURL(blob);
        activeBlobUrls.push(url);
        return url;
      };

      const { html: resolvedHtml, missingResources } = rewriteHtmlResources(
        msg.html,
        msg.resources,
        urlFactory,
      );

      mountDocumentHtml(resolvedHtml, msg.viewMode, msg.interactiveMode, msg.readingPrefs);
      clearAllHighlightsFromDom(document);
      const { unmatchedIds } = restoreAllHighlights(document, msg.annotations);
      setHighlightsHiddenInDom(document, msg.annotationsHidden);

      const headings = extractLiveHeadings(document);

      if (msg.initialScrollY > 0) {
        window.scrollTo({ top: msg.initialScrollY, behavior: 'auto' });
      }

      postToParent({
        type: 'DOCUMENT_LOADED',
        headings,
        missingResources,
        unmatchedIds,
      });
      break;
    }

    case 'APPLY_SELECTION_ANNOTATION': {
      if (activeRange) {
        renderHighlightRange(document, activeRange, {
          id: msg.annotation.id,
          color: msg.annotation.color,
          type: msg.annotation.type,
        });
        activeRange = null;
        document.getSelection()?.removeAllRanges();
      } else {
        restoreAllHighlights(document, [msg.annotation]);
      }
      break;
    }

    case 'UPDATE_ANNOTATION_STYLE': {
      updateHighlightMetaInDom(document, {
        id: msg.id,
        color: msg.color,
        type: msg.annotationType,
      });
      break;
    }

    case 'REMOVE_ANNOTATION': {
      removeHighlightFromDom(document, msg.id);
      break;
    }

    case 'RESTORE_ANNOTATIONS': {
      restoreAllHighlights(document, msg.annotations);
      break;
    }

    case 'EMPHASIZE_ANNOTATION': {
      emphasizeHighlightInDom(document, msg.id);
      break;
    }

    case 'SCROLL_TO_ANNOTATION': {
      scrollToHighlightInDom(document, msg.id);
      break;
    }

    case 'SCROLL_TO_HEADING': {
      const target = document.getElementById(msg.headingId);
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      break;
    }

    case 'SET_ANNOTATIONS_HIDDEN': {
      setHighlightsHiddenInDom(document, msg.hidden);
      break;
    }

    case 'CLEAR_SELECTION': {
      activeRange = null;
      document.getSelection()?.removeAllRanges();
      break;
    }

    case 'REQUEST_REATTACH_SELECTION': {
      if (activeRange) {
        const anchor = captureAnchorFromRange(document.body || document.documentElement, activeRange);
        postToParent({ type: 'REATTACH_RESULT', annotationId: msg.annotationId, anchor });
        activeRange = null;
        document.getSelection()?.removeAllRanges();
      } else {
        postToParent({ type: 'REATTACH_RESULT', annotationId: msg.annotationId, anchor: null });
      }
      break;
    }
  }
});

postToParent({ type: 'SANDBOX_READY' });
