import { shortHash } from '../../shared/url';

export interface TextNodeEntry {
  node: Text;
  start: number;
  end: number;
}

export interface DocumentTextIndex {
  entries: TextNodeEntry[];
  fullText: string;
}

const IGNORED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'SVG',
  'IFRAME',
  'OBJECT',
  'EMBED',
]);

const BLOCK_TAGS = new Set([
  'P',
  'LI',
  'BLOCKQUOTE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TD',
  'TH',
  'PRE',
  'FIGCAPTION',
  'DT',
  'DD',
  'ARTICLE',
  'SECTION',
  'DIV',
]);

export function isIgnoredNode(node: Node): boolean {
  let curr: Node | null = node;
  while (curr) {
    if (curr.nodeType === Node.ELEMENT_NODE) {
      const el = curr as Element;
      if (IGNORED_TAGS.has(el.tagName)) return true;
      if (el.id === 'margin-shadow-host' || el.getAttribute('data-margin-ui') === 'true') {
        return true;
      }
    }
    curr = curr.parentNode;
  }
  return false;
}

export function buildTextIndex(root: Node): DocumentTextIndex {
  const doc = root.nodeType === Node.DOCUMENT_NODE ? (root as Document) : root.ownerDocument!;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || node.nodeValue.length === 0) {
        return NodeFilter.FILTER_REJECT;
      }
      if (isIgnoredNode(node)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const entries: TextNodeEntry[] = [];
  const chunks: string[] = [];
  let offset = 0;

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const len = textNode.nodeValue?.length ?? 0;
    if (len > 0) {
      entries.push({ node: textNode, start: offset, end: offset + len });
      chunks.push(textNode.nodeValue!);
      offset += len;
    }
    current = walker.nextNode();
  }

  return { entries, fullText: chunks.join('') };
}

export function computeDomPath(root: Node, node: Node): string {
  const parts: string[] = [];
  let curr: Node | null = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;

  while (curr && curr !== root && curr.nodeType === Node.ELEMENT_NODE) {
    const el = curr as Element;
    // Skip Margin highlight wrappers so DOM paths remain identical before & after highlighting
    if (el.classList.contains('margin-hl')) {
      curr = curr.parentNode;
      continue;
    }
    if (el.id && !el.id.startsWith('margin-')) {
      parts.unshift(`#${el.id}`);
      break;
    }
    const tag = el.tagName.toLowerCase();
    let idx = 1;
    let sib = el.previousElementSibling;
    while (sib) {
      if (sib.tagName.toLowerCase() === tag && !sib.classList.contains('margin-hl')) {
        idx += 1;
      }
      sib = sib.previousElementSibling;
    }
    parts.unshift(`${tag}:nth-of-type(${idx})`);
    curr = curr.parentNode;
  }

  return parts.join('>');
}

export function findParagraphContext(
  root: Node,
  node: Node,
): { paragraphId: string; fingerprint: string } {
  let curr: Node | null = node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
  let blockEl: Element | null = null;

  while (curr && curr !== root && curr.nodeType === Node.ELEMENT_NODE) {
    const el = curr as Element;
    if (!el.classList.contains('margin-hl') && BLOCK_TAGS.has(el.tagName)) {
      blockEl = el;
      break;
    }
    curr = curr.parentNode;
  }

  if (!blockEl) {
    return { paragraphId: 'body', fingerprint: '' };
  }

  const normalizedBlockText = (blockEl.textContent || '').replace(/\s+/g, ' ').trim();
  const fingerprint = shortHash(normalizedBlockText.slice(0, 240));
  if (blockEl.id) {
    return { paragraphId: `#${blockEl.id}`, fingerprint };
  }

  const domPath = computeDomPath(root, blockEl);
  return { paragraphId: domPath, fingerprint };
}

function resolveBoundaryToOffset(
  index: DocumentTextIndex,
  container: Node,
  offset: number,
  isEnd: boolean,
): number {
  if (container.nodeType === Node.TEXT_NODE) {
    const found = index.entries.find((e) => e.node === container);
    if (found) {
      return found.start + Math.min(offset, found.end - found.start);
    }
  }

  // Element container: find first text node at/after child index (or last before if isEnd)
  const doc = container.ownerDocument ?? (container as Document);
  const boundaryRange = doc.createRange();
  try {
    boundaryRange.setStart(container, offset);
    boundaryRange.collapse(true);
  } catch {
    return isEnd ? index.fullText.length : 0;
  }

  for (const entry of index.entries) {
    const pos = boundaryRange.comparePoint(entry.node, 0);
    if (pos >= 0) {
      // entry starts at or after boundary
      return entry.start;
    }
    const endPos = boundaryRange.comparePoint(entry.node, entry.end - entry.start);
    if (endPos >= 0) {
      return entry.end;
    }
  }
  return index.fullText.length;
}

export function captureAnchorFromRange(root: Node, range: Range, contextLen = 64) {
  const index = buildTextIndex(root);
  const startOffset = resolveBoundaryToOffset(index, range.startContainer, range.startOffset, false);
  const endOffset = resolveBoundaryToOffset(index, range.endContainer, range.endOffset, true);

  const safeStart = Math.max(0, Math.min(startOffset, endOffset));
  const safeEnd = Math.max(safeStart, Math.max(startOffset, endOffset));
  const exactText = index.fullText.slice(safeStart, safeEnd);
  const prefix = index.fullText.slice(Math.max(0, safeStart - contextLen), safeStart);
  const suffix = index.fullText.slice(safeEnd, Math.min(index.fullText.length, safeEnd + contextLen));

  const domPath = computeDomPath(root, range.startContainer);
  const { paragraphId, fingerprint } = findParagraphContext(root, range.startContainer);

  return {
    exactText,
    prefix,
    suffix,
    startOffset: safeStart,
    endOffset: safeEnd,
    domPath,
    paragraphId,
    fingerprint,
  };
}

export function offsetsToRange(
  doc: Document,
  index: DocumentTextIndex,
  startOffset: number,
  endOffset: number,
): Range | null {
  if (startOffset < 0 || endOffset <= startOffset || startOffset >= index.fullText.length) {
    return null;
  }
  const clampedEnd = Math.min(endOffset, index.fullText.length);

  let startNode: Text | null = null;
  let startLocal = 0;
  let endNode: Text | null = null;
  let endLocal = 0;

  for (const entry of index.entries) {
    if (!startNode && entry.end > startOffset) {
      startNode = entry.node;
      startLocal = Math.max(0, startOffset - entry.start);
    }
    if (entry.start < clampedEnd && entry.end >= clampedEnd) {
      endNode = entry.node;
      endLocal = clampedEnd - entry.start;
      break;
    }
  }

  if (!startNode || !endNode) return null;

  const range = doc.createRange();
  range.setStart(startNode, startLocal);
  range.setEnd(endNode, endLocal);
  return range;
}
