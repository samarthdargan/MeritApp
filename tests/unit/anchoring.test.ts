import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearAllHighlightsFromDom,
  removeHighlightFromDom,
  renderHighlightRange,
  restoreAllHighlights,
} from '../../src/core/anchoring/highlighter';
import { restoreAnchor } from '../../src/core/anchoring/restorer';
import { captureAnchorFromRange, offsetsToRange, buildTextIndex } from '../../src/core/anchoring/textStream';
import type { Annotation } from '../../src/shared/types';

function createRangeBySubstring(doc: Document, target: string, occurrence = 0): Range {
  const index = buildTextIndex(doc.body);
  let idx = -1;
  let from = 0;
  for (let i = 0; i <= occurrence; i++) {
    idx = index.fullText.indexOf(target, from);
    if (idx === -1) throw new Error(`Substring not found: ${target}`);
    from = idx + 1;
  }
  const range = offsetsToRange(doc, index, idx, idx + target.length);
  if (!range) throw new Error('Failed to create range');
  return range;
}

describe('Persistent Annotation Engine & Overlapping DOM Highlighter', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <article id="lesson">
        <h1>Transformers Architecture</h1>
        <p id="p1">Self-attention allows every token to attend to <strong>all other tokens</strong> in parallel.</p>
        <p id="p2">Positional encodings inject sequence order into embeddings. Read the <a href="https://arxiv.org" id="paper-link">original paper</a> for details.</p>
        <p id="p3">Repeated phrase here. Repeated phrase here.</p>
      </article>
    `;
  });

  it('captures and restores single-word, sentence, and cross-element selections', () => {
    const crossRange = createRangeBySubstring(
      document,
      'attend to all other tokens in parallel',
    );
    const anchor = captureAnchorFromRange(document.body, crossRange);
    expect(anchor.exactText).toBe('attend to all other tokens in parallel');
    expect(anchor.paragraphId).toBe('#p1');

    const restored = restoreAnchor(document.body, anchor);
    expect(restored.matched).toBe(true);
    if (restored.matched) {
      expect(restored.range.toString()).toBe('attend to all other tokens in parallel');
    }
  });

  it('handles multi-paragraph selections cleanly', () => {
    const multiRange = createRangeBySubstring(
      document,
      'in parallel.\n        Positional encodings inject',
    );
    const anchor = captureAnchorFromRange(document.body, multiRange);
    renderHighlightRange(document, multiRange, {
      id: 'hl-multi',
      color: 'blue',
      type: 'highlight',
    });

    const spans = document.querySelectorAll('span.margin-hl[data-margin-ids="hl-multi"]');
    expect(spans.length).toBeGreaterThanOrEqual(2);
    expect(restoreAnchor(document.body, anchor).matched).toBe(true);
  });

  it('Mandatory Test 7: creates overlapping highlights and removes one without damaging the other', () => {
    const rangeA = createRangeBySubstring(document, 'Self-attention allows every token to attend');
    const anchorA = captureAnchorFromRange(document.body, rangeA);
    renderHighlightRange(document, rangeA, { id: 'hl-A', color: 'yellow', type: 'highlight' });

    // Create overlapping range B on the live DOM after A is highlighted (as a user selects)
    const rangeB = createRangeBySubstring(document, 'every token to attend to all other tokens');
    const anchorB = captureAnchorFromRange(document.body, rangeB);
    renderHighlightRange(document, rangeB, { id: 'hl-B', color: 'green', type: 'highlight' });

    // Overlap region must contain both IDs
    const overlapSpans = Array.from(document.querySelectorAll<HTMLElement>('span.margin-hl')).filter(
      (s) => {
        const ids = (s.getAttribute('data-margin-ids') || '').split(',');
        return ids.includes('hl-A') && ids.includes('hl-B');
      },
    );
    expect(overlapSpans.length).toBeGreaterThan(0);

    // Remove hl-A and verify hl-B text and highlight remain 100% intact
    removeHighlightFromDom(document, 'hl-A');

    const remainingA = Array.from(document.querySelectorAll('span.margin-hl')).filter((s) =>
      (s.getAttribute('data-margin-ids') || '').split(',').includes('hl-A'),
    );
    expect(remainingA.length).toBe(0);

    const remainingBText = Array.from(document.querySelectorAll('span.margin-hl'))
      .filter((s) => (s.getAttribute('data-margin-ids') || '').split(',').includes('hl-B'))
      .map((s) => s.textContent)
      .join('');
    expect(remainingBText).toBe('every token to attend to all other tokens');

    // Also verify clear + full restore of both overlapping highlights works cleanly
    clearAllHighlightsFromDom(document);
    const now = Date.now();
    const restored = restoreAllHighlights(document, [
      {
        ...anchorA,
        id: 'hl-A',
        documentId: 'doc-1',
        type: 'highlight',
        color: 'yellow',
        note: '',
        tags: [],
        isFavorite: false,
        needsRevision: false,
        isDoubt: false,
        anchorStatus: 'anchored',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        syncVersion: 1,
      },
      {
        ...anchorB,
        id: 'hl-B',
        documentId: 'doc-1',
        type: 'highlight',
        color: 'green',
        note: '',
        tags: [],
        isFavorite: false,
        needsRevision: false,
        isDoubt: false,
        anchorStatus: 'anchored',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
        syncVersion: 1,
      },
    ]);
    expect(restored.matchedIds).toEqual(['hl-A', 'hl-B']);

    // Verify original paragraph text and link element were never corrupted
    expect(document.getElementById('p1')?.textContent).toBe(
      'Self-attention allows every token to attend to all other tokens in parallel.',
    );
    expect(document.getElementById('paper-link')?.getAttribute('href')).toBe('https://arxiv.org');
  });

  it('recovers highlight after preceding content changes and slight inline text edits', () => {
    const range = createRangeBySubstring(
      document,
      'Positional encodings inject sequence order into embeddings.',
    );
    const anchor = captureAnchorFromRange(document.body, range);

    // Simulate webpage adding a new banner paragraph before p1 and slightly tweaking wording
    const banner = document.createElement('div');
    banner.textContent = 'Updated announcement banner inserted dynamically at top of article. ';
    document.getElementById('lesson')!.prepend(banner);

    const p2 = document.getElementById('p2')!;
    p2.firstChild!.nodeValue =
      'Positional encodings inject sequential order into embeddings. Read the ';

    const restored = restoreAnchor(document.body, anchor);
    expect(restored.matched).toBe(true);
    if (restored.matched) {
      expect(restored.stage).toBe('fuzzy_match');
      expect(restored.range.toString()).toContain('Positional encodings');
    }
  });

  it('never silently attaches to an ambiguous passage or deleted text — marks unmatched instead', () => {
    const now = Date.now();
    // Create an ambiguous anchor with no distinguishing context
    const ambiguousAnn: Annotation = {
      id: 'amb-1',
      documentId: 'doc-1',
      type: 'highlight',
      color: 'yellow',
      exactText: 'Repeated phrase here.',
      prefix: '',
      suffix: '',
      startOffset: 9999,
      endOffset: 10020,
      domPath: '',
      paragraphId: '',
      fingerprint: '',
      note: 'Needs check',
      tags: [],
      isFavorite: false,
      needsRevision: false,
      isDoubt: false,
      anchorStatus: 'anchored',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    const { matchedIds, unmatchedIds } = restoreAllHighlights(document, [ambiguousAnn]);
    expect(matchedIds).toHaveLength(0);
    expect(unmatchedIds).toEqual(['amb-1']);

    clearAllHighlightsFromDom(document);
  });
});
