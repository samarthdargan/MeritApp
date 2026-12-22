import { HIGHLIGHT_COLOR_MAP } from '../../shared/constants';
import type { Annotation, AnnotationType, HighlightColor } from '../../shared/types';
import { buildTextIndex, isIgnoredNode } from './textStream';
import { restoreAnchor } from './restorer';

export interface HighlightVisualMeta {
  id: string;
  color: HighlightColor;
  type: AnnotationType;
}

const STYLE_ELEMENT_ID = 'margin-highlight-styles';
const registryMap = new WeakMap<Document, Map<string, HighlightVisualMeta>>();

function getRegistry(doc: Document): Map<string, HighlightVisualMeta> {
  let reg = registryMap.get(doc);
  if (!reg) {
    reg = new Map();
    registryMap.set(doc, reg);
  }
  return reg;
}

export function ensureHighlightStyles(doc: Document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ELEMENT_ID;
  style.textContent = `
    .margin-hl {
      border-radius: 2px;
      cursor: pointer;
      transition: background-color 140ms ease, box-shadow 140ms ease, outline 140ms ease;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
    }
    .margin-hl:hover {
      filter: brightness(0.96);
    }
    .margin-hl-emphasis {
      box-shadow: 0 0 0 2px #0F766E !important;
      border-radius: 3px;
    }
    @keyframes marginPulse {
      0% { box-shadow: 0 0 0 0 rgba(15, 118, 110, 0.55); }
      60% { box-shadow: 0 0 0 6px rgba(15, 118, 110, 0); }
      100% { box-shadow: 0 0 0 0 rgba(15, 118, 110, 0); }
    }
    .margin-hl-pulse {
      animation: marginPulse 1.1s ease-out 2;
      box-shadow: 0 0 0 2px #0F766E;
    }
    html.margin-annotations-hidden .margin-hl {
      background-color: transparent !important;
      text-decoration: none !important;
      border-bottom: none !important;
      box-shadow: none !important;
    }
  `;
  (doc.head || doc.documentElement).appendChild(style);
}

function applyVisualStyleToSpan(span: HTMLElement, doc: Document): void {
  const reg = getRegistry(doc);
  const ids = (span.getAttribute('data-margin-ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  span.style.backgroundColor = '';
  span.style.borderBottom = '';
  span.style.textDecoration = '';

  const metas = ids
    .map((id) => reg.get(id))
    .filter((m): m is HighlightVisualMeta => Boolean(m));

  if (metas.length === 0) return;

  // Apply background from latest highlight/bookmark, and compose underline/strikethrough cleanly
  let bgColor = '';
  let borderBottom = '';
  let hasStrikethrough = false;
  let hasUnderline = false;

  for (const meta of metas) {
    const cfg = HIGHLIGHT_COLOR_MAP[meta.color] ?? HIGHLIGHT_COLOR_MAP.yellow;
    if (meta.type === 'highlight' || meta.type === 'bookmark') {
      bgColor = cfg.bg;
    }
    if (meta.type === 'underline') {
      hasUnderline = true;
      borderBottom = `2px solid ${cfg.border}`;
    }
    if (meta.type === 'strikethrough') {
      hasStrikethrough = true;
    }
  }

  if (bgColor) {
    span.style.backgroundColor = bgColor;
  }
  if (hasUnderline && borderBottom) {
    span.style.borderBottom = borderBottom;
  }
  if (hasStrikethrough) {
    span.style.textDecoration = 'line-through';
  }
  if (metas.length > 1) {
    span.setAttribute('data-margin-overlap', String(metas.length));
  } else {
    span.removeAttribute('data-margin-overlap');
  }
}

function collectIntersectingTextNodes(root: Node, range: Range): Text[] {
  const doc = root.nodeType === Node.DOCUMENT_NODE ? (root as Document) : root.ownerDocument!;
  const ancestor = range.commonAncestorContainer;
  if (ancestor.nodeType === Node.TEXT_NODE) {
    return isIgnoredNode(ancestor) ? [] : [ancestor as Text];
  }

  const walker = doc.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
      if (isIgnoredNode(node)) return NodeFilter.FILTER_REJECT;
      try {
        if (range.intersectsNode(node)) {
          return NodeFilter.FILTER_ACCEPT;
        }
      } catch {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_REJECT;
    },
  });

  const nodes: Text[] = [];
  let curr = walker.nextNode();
  while (curr) {
    nodes.push(curr as Text);
    curr = walker.nextNode();
  }
  return nodes;
}

function wrapTextSlice(
  doc: Document,
  textNode: Text,
  sliceStart: number,
  sliceEnd: number,
  annotationId: string,
): HTMLElement | null {
  const len = textNode.nodeValue?.length ?? 0;
  if (sliceStart >= sliceEnd || sliceStart < 0 || sliceEnd > len) return null;

  let target = textNode;
  if (sliceEnd < len) {
    target.splitText(sliceEnd);
  }
  if (sliceStart > 0) {
    target = target.splitText(sliceStart);
  }

  // If the text slice is inside an existing .margin-hl span, split the span cleanly so overlapping IDs stack!
  const parent = target.parentNode;
  if (parent && parent.nodeType === Node.ELEMENT_NODE) {
    const parentEl = parent as HTMLElement;
    if (parentEl.classList.contains('margin-hl')) {
      const existingIds = (parentEl.getAttribute('data-margin-ids') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      // Split parentEl into up to 3 sibling spans if target has siblings inside parentEl
      const beforeNodes: ChildNode[] = [];
      const afterNodes: ChildNode[] = [];
      let seenTarget = false;
      for (const child of Array.from(parentEl.childNodes)) {
        if (child === target) {
          seenTarget = true;
        } else if (!seenTarget) {
          beforeNodes.push(child);
        } else {
          afterNodes.push(child);
        }
      }

      const grandParent = parentEl.parentNode;
      if (!grandParent) return null;

      if (beforeNodes.length > 0) {
        const beforeSpan = doc.createElement('span');
        beforeSpan.className = 'margin-hl';
        beforeSpan.setAttribute('data-margin-ids', existingIds.join(','));
        for (const n of beforeNodes) beforeSpan.appendChild(n);
        applyVisualStyleToSpan(beforeSpan, doc);
        grandParent.insertBefore(beforeSpan, parentEl);
      }

      if (afterNodes.length > 0) {
        const afterSpan = doc.createElement('span');
        afterSpan.className = 'margin-hl';
        afterSpan.setAttribute('data-margin-ids', existingIds.join(','));
        for (const n of afterNodes) afterSpan.appendChild(n);
        applyVisualStyleToSpan(afterSpan, doc);
        grandParent.insertBefore(afterSpan, parentEl.nextSibling);
      }

      if (!existingIds.includes(annotationId)) {
        existingIds.push(annotationId);
      }
      parentEl.setAttribute('data-margin-ids', existingIds.join(','));
      applyVisualStyleToSpan(parentEl, doc);
      return parentEl;
    }
  }

  const span = doc.createElement('span');
  span.className = 'margin-hl';
  span.setAttribute('data-margin-ids', annotationId);
  target.parentNode?.insertBefore(span, target);
  span.appendChild(target);
  applyVisualStyleToSpan(span, doc);
  return span;
}

export function renderHighlightRange(
  doc: Document,
  range: Range,
  meta: HighlightVisualMeta,
): HTMLElement[] {
  ensureHighlightStyles(doc);
  const reg = getRegistry(doc);
  reg.set(meta.id, meta);

  const textNodes = collectIntersectingTextNodes(doc.body || doc.documentElement, range);
  if (textNodes.length === 0) return [];

  // Pre-compute exact slice offsets BEFORE mutating any DOM nodes
  const slices = textNodes.map((node) => {
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : (node.nodeValue?.length ?? 0);
    return { node, start, end };
  });

  const createdSpans: HTMLElement[] = [];
  // Wrap in reverse order so earlier node offsets remain unaffected if multiple slices share a parent
  for (let i = slices.length - 1; i >= 0; i--) {
    const { node, start, end } = slices[i];
    if (end > start) {
      const span = wrapTextSlice(doc, node, start, end, meta.id);
      if (span) createdSpans.unshift(span);
    }
  }
  return createdSpans;
}

export function removeHighlightFromDom(doc: Document, annotationId: string): void {
  const reg = getRegistry(doc);
  reg.delete(annotationId);

  const spans = Array.from(doc.querySelectorAll<HTMLElement>('span.margin-hl[data-margin-ids]'));
  const touchedParents = new Set<Node>();

  for (const span of spans) {
    const ids = (span.getAttribute('data-margin-ids') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!ids.includes(annotationId)) continue;

    const remaining = ids.filter((id) => id !== annotationId);
    if (remaining.length > 0) {
      span.setAttribute('data-margin-ids', remaining.join(','));
      applyVisualStyleToSpan(span, doc);
    } else {
      const parent = span.parentNode;
      if (parent) {
        while (span.firstChild) {
          parent.insertBefore(span.firstChild, span);
        }
        parent.removeChild(span);
        touchedParents.add(parent);
      }
    }
  }

  for (const parent of touchedParents) {
    parent.normalize();
  }
}

export function updateHighlightMetaInDom(doc: Document, meta: HighlightVisualMeta): void {
  const reg = getRegistry(doc);
  reg.set(meta.id, meta);

  const spans = Array.from(doc.querySelectorAll<HTMLElement>('span.margin-hl[data-margin-ids]'));
  for (const span of spans) {
    const ids = (span.getAttribute('data-margin-ids') || '')
      .split(',')
      .map((s) => s.trim());
    if (ids.includes(meta.id)) {
      applyVisualStyleToSpan(span, doc);
    }
  }
}

export function clearAllHighlightsFromDom(doc: Document): void {
  const reg = getRegistry(doc);
  const allIds = Array.from(reg.keys());
  for (const id of allIds) {
    removeHighlightFromDom(doc, id);
  }
  const leftover = Array.from(doc.querySelectorAll<HTMLElement>('span.margin-hl'));
  for (const span of leftover) {
    const parent = span.parentNode;
    if (parent) {
      while (span.firstChild) parent.insertBefore(span.firstChild, span);
      parent.removeChild(span);
      parent.normalize();
    }
  }
}

export function restoreAllHighlights(
  doc: Document,
  annotations: Annotation[],
): { matchedIds: string[]; unmatchedIds: string[] } {
  ensureHighlightStyles(doc);
  const root = doc.body || doc.documentElement;
  const matchedIds: string[] = [];
  const unmatchedIds: string[] = [];

  for (const ann of annotations) {
    if (ann.type === 'document_note' || !ann.exactText) continue;

    // Skip if already rendered in DOM
    const existing = doc.querySelector(
      `span.margin-hl[data-margin-ids="${ann.id}"], span.margin-hl[data-margin-ids*="${ann.id}"]`,
    );
    if (existing) {
      updateHighlightMetaInDom(doc, { id: ann.id, color: ann.color, type: ann.type });
      matchedIds.push(ann.id);
      continue;
    }

    const index = buildTextIndex(root);
    const result = restoreAnchor(root, ann, index);
    if (result.matched) {
      renderHighlightRange(doc, result.range, {
        id: ann.id,
        color: ann.color,
        type: ann.type,
      });
      matchedIds.push(ann.id);
    } else {
      unmatchedIds.push(ann.id);
    }
  }

  return { matchedIds, unmatchedIds };
}

export function emphasizeHighlightInDom(
  doc: Document,
  annotationId: string | null,
): void {
  doc.querySelectorAll('.margin-hl-emphasis').forEach((el) => {
    el.classList.remove('margin-hl-emphasis');
  });
  if (!annotationId) return;
  const spans = Array.from(doc.querySelectorAll<HTMLElement>('span.margin-hl[data-margin-ids]'));
  for (const span of spans) {
    const ids = (span.getAttribute('data-margin-ids') || '').split(',').map((s) => s.trim());
    if (ids.includes(annotationId)) {
      span.classList.add('margin-hl-emphasis');
    }
  }
}

export function scrollToHighlightInDom(doc: Document, annotationId: string): boolean {
  const spans = Array.from(doc.querySelectorAll<HTMLElement>('span.margin-hl[data-margin-ids]')).filter(
    (span) =>
      (span.getAttribute('data-margin-ids') || '')
        .split(',')
        .map((s) => s.trim())
        .includes(annotationId),
  );

  if (spans.length === 0) return false;
  spans[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
  for (const span of spans) {
    span.classList.remove('margin-hl-pulse');
    void span.offsetWidth;
    span.classList.add('margin-hl-pulse');
    setTimeout(() => span.classList.remove('margin-hl-pulse'), 2400);
  }
  return true;
}

export function setHighlightsHiddenInDom(doc: Document, hidden: boolean): void {
  doc.documentElement.classList.toggle('margin-annotations-hidden', hidden);
}

export function getAnnotationIdsFromElement(target: EventTarget | null): string[] {
  if (!target || !(target instanceof Element)) return [];
  const span = target.closest<HTMLElement>('span.margin-hl[data-margin-ids]');
  if (!span) return [];
  return (span.getAttribute('data-margin-ids') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}
