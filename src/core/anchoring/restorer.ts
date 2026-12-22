import type { AnnotationAnchor } from '../../shared/types';
import {
  buildTextIndex,
  computeDomPath,
  findParagraphContext,
  offsetsToRange,
  type DocumentTextIndex,
} from './textStream';

export type RestoreStage =
  | 'exact_offset'
  | 'exact_context'
  | 'structural_disambiguation'
  | 'normalized_whitespace'
  | 'fuzzy_match';

export type RestoreResult =
  | {
      matched: true;
      range: Range;
      startOffset: number;
      endOffset: number;
      confidence: number;
      stage: RestoreStage;
    }
  | {
      matched: false;
      reason: 'empty' | 'ambiguous' | 'not_found';
    };

function commonSuffixRatio(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const maxLen = Math.min(a.length, b.length);
  let matched = 0;
  for (let i = 1; i <= maxLen; i++) {
    if (a[a.length - i] === b[b.length - i]) {
      matched += 1;
    } else {
      break;
    }
  }
  return matched / Math.max(1, Math.min(a.length, 48));
}

function commonPrefixRatio(a: string, b: string): number {
  if (!a && !b) return 1;
  if (!a || !b) return 0;
  const maxLen = Math.min(a.length, b.length);
  let matched = 0;
  for (let i = 0; i < maxLen; i++) {
    if (a[i] === b[i]) {
      matched += 1;
    } else {
      break;
    }
  }
  return matched / Math.max(1, Math.min(a.length, 48));
}

function contextScore(
  fullText: string,
  start: number,
  end: number,
  prefix: string,
  suffix: string,
): number {
  const actualPrefix = fullText.slice(Math.max(0, start - prefix.length), start);
  const actualSuffix = fullText.slice(end, Math.min(fullText.length, end + suffix.length));
  const pScore = prefix ? commonSuffixRatio(prefix, actualPrefix) : 0.5;
  const sScore = suffix ? commonPrefixRatio(suffix, actualSuffix) : 0.5;
  return (pScore + sScore) / 2;
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  if (!needle) return [];
  const positions: number[] = [];
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    positions.push(idx);
    idx = haystack.indexOf(needle, idx + 1);
  }
  return positions;
}

function normalizeWithMap(raw: string): { normalized: string; indexMap: number[] } {
  const chars: string[] = [];
  const indexMap: number[] = [];
  let inSpace = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (/\s/.test(ch)) {
      if (!inSpace && chars.length > 0) {
        chars.push(' ');
        indexMap.push(i);
      }
      inSpace = true;
    } else {
      chars.push(ch);
      indexMap.push(i);
      inSpace = false;
    }
  }
  if (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    indexMap.pop();
  }
  return { normalized: chars.join(''), indexMap };
}

function diceSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let matches = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      bigrams.set(bg, count - 1);
      matches += 1;
    }
  }
  return (2 * matches) / (a.length - 1 + (b.length - 1));
}

function scoreStructuralCandidate(
  root: Node,
  doc: Document,
  index: DocumentTextIndex,
  start: number,
  end: number,
  anchor: AnnotationAnchor,
): { total: number; structuralMatched: boolean } {
  const ctx = contextScore(index.fullText, start, end, anchor.prefix, anchor.suffix);
  let structBonus = 0;
  let structuralMatched = false;

  const range = offsetsToRange(doc, index, start, end);
  if (range) {
    const domPath = computeDomPath(root, range.startContainer);
    const para = findParagraphContext(root, range.startContainer);
    if (anchor.fingerprint && para.fingerprint === anchor.fingerprint) {
      structBonus += 0.35;
      structuralMatched = true;
    }
    if (anchor.paragraphId && para.paragraphId === anchor.paragraphId) {
      structBonus += 0.2;
      structuralMatched = true;
    }
    if (anchor.domPath && domPath === anchor.domPath) {
      structBonus += 0.2;
      structuralMatched = true;
    }
  }

  const maxLen = Math.max(1, index.fullText.length);
  const proximity = 1 - Math.min(1, Math.abs(start - anchor.startOffset) / maxLen);
  const total = ctx * 0.65 + structBonus + proximity * 0.08;
  return { total, structuralMatched };
}

export function restoreAnchor(
  root: Node,
  anchor: AnnotationAnchor,
  existingIndex?: DocumentTextIndex,
): RestoreResult {
  if (!anchor.exactText || anchor.exactText.trim().length === 0) {
    return { matched: false, reason: 'empty' };
  }

  const doc = root.nodeType === Node.DOCUMENT_NODE ? (root as Document) : root.ownerDocument!;
  const index = existingIndex ?? buildTextIndex(root);
  const { fullText } = index;

  // Stage 1: Exact offset + exact text verification
  if (
    anchor.startOffset >= 0 &&
    anchor.endOffset > anchor.startOffset &&
    anchor.endOffset <= fullText.length &&
    fullText.slice(anchor.startOffset, anchor.endOffset) === anchor.exactText
  ) {
    const ctx = contextScore(
      fullText,
      anchor.startOffset,
      anchor.endOffset,
      anchor.prefix,
      anchor.suffix,
    );
    if (ctx >= 0.5 || (!anchor.prefix && !anchor.suffix)) {
      const range = offsetsToRange(doc, index, anchor.startOffset, anchor.endOffset);
      if (range) {
        return {
          matched: true,
          range,
          startOffset: anchor.startOffset,
          endOffset: anchor.endOffset,
          confidence: 1,
          stage: 'exact_offset',
        };
      }
    }
  }

  // Stage 2 & 3: Exact text occurrences + context & structural disambiguation
  const exactPositions = findAllOccurrences(fullText, anchor.exactText);
  if (exactPositions.length === 1) {
    const start = exactPositions[0];
    const end = start + anchor.exactText.length;
    const range = offsetsToRange(doc, index, start, end);
    if (range) {
      return {
        matched: true,
        range,
        startOffset: start,
        endOffset: end,
        confidence: 0.96,
        stage: 'exact_context',
      };
    }
  } else if (exactPositions.length > 1) {
    const scored = exactPositions.map((start) => {
      const end = start + anchor.exactText.length;
      const ctx = contextScore(fullText, start, end, anchor.prefix, anchor.suffix);
      const { total, structuralMatched } = scoreStructuralCandidate(
        root,
        doc,
        index,
        start,
        end,
        anchor,
      );
      return { start, end, ctx, total, structuralMatched };
    });

    scored.sort((a, b) => b.total - a.total);
    const best = scored[0];
    const second = scored[1];

    // Require clear separation so we never silently attach to an ambiguous repeated passage
    const clearWinner =
      best.total - second.total >= 0.12 && (best.ctx >= 0.35 || best.structuralMatched);

    if (clearWinner) {
      const range = offsetsToRange(doc, index, best.start, best.end);
      if (range) {
        return {
          matched: true,
          range,
          startOffset: best.start,
          endOffset: best.end,
          confidence: Math.min(0.95, best.total),
          stage: best.structuralMatched ? 'structural_disambiguation' : 'exact_context',
        };
      }
    }
    return { matched: false, reason: 'ambiguous' };
  }

  // Stage 4A: Whitespace-normalized exact match
  const normDoc = normalizeWithMap(fullText);
  const normExact = anchor.exactText.replace(/\s+/g, ' ').trim();
  if (normExact.length > 0) {
    const normPositions = findAllOccurrences(normDoc.normalized, normExact);
    if (normPositions.length === 1) {
      const rawStart = normDoc.indexMap[normPositions[0]];
      const rawEnd = normDoc.indexMap[normPositions[0] + normExact.length - 1] + 1;
      const range = offsetsToRange(doc, index, rawStart, rawEnd);
      if (range) {
        return {
          matched: true,
          range,
          startOffset: rawStart,
          endOffset: rawEnd,
          confidence: 0.88,
          stage: 'normalized_whitespace',
        };
      }
    } else if (normPositions.length > 1) {
      const scored = normPositions.map((pos) => {
        const rawStart = normDoc.indexMap[pos];
        const rawEnd = normDoc.indexMap[pos + normExact.length - 1] + 1;
        const ctx = contextScore(fullText, rawStart, rawEnd, anchor.prefix, anchor.suffix);
        return { rawStart, rawEnd, ctx };
      });
      scored.sort((a, b) => b.ctx - a.ctx);
      if (scored[0].ctx - scored[1].ctx >= 0.15 && scored[0].ctx >= 0.4) {
        const range = offsetsToRange(doc, index, scored[0].rawStart, scored[0].rawEnd);
        if (range) {
          return {
            matched: true,
            range,
            startOffset: scored[0].rawStart,
            endOffset: scored[0].rawEnd,
            confidence: 0.85,
            stage: 'normalized_whitespace',
          };
        }
      }
      return { matched: false, reason: 'ambiguous' };
    }
  }

  // Stage 4B: Bounded fuzzy match for slight text edits (requires >= 10 chars to avoid false positives)
  if (normExact.length >= 10 && normDoc.normalized.length >= normExact.length) {
    const targetLower = normExact.toLowerCase();
    const docLower = normDoc.normalized.toLowerCase();
    const winLen = targetLower.length;
    const step = Math.max(1, Math.floor(winLen / 10));

    let bestSim = 0;
    let secondSim = 0;
    let bestPos = -1;

    for (let pos = 0; pos <= docLower.length - winLen; pos += step) {
      const windowStr = docLower.slice(pos, pos + winLen);
      const sim = diceSimilarity(targetLower, windowStr);
      if (sim > bestSim) {
        if (bestPos !== -1 && Math.abs(pos - bestPos) > winLen) {
          secondSim = bestSim;
        }
        bestSim = sim;
        bestPos = pos;
      } else if (sim > secondSim && Math.abs(pos - bestPos) > winLen) {
        secondSim = sim;
      }
    }

    if (bestPos !== -1 && bestSim >= 0.82 && bestSim - secondSim >= 0.08) {
      // Refine around bestPos by +/- step
      let refinedPos = bestPos;
      let refinedSim = bestSim;
      const refineStart = Math.max(0, bestPos - step);
      const refineEnd = Math.min(docLower.length - winLen, bestPos + step);
      for (let p = refineStart; p <= refineEnd; p++) {
        const sim = diceSimilarity(targetLower, docLower.slice(p, p + winLen));
        if (sim > refinedSim) {
          refinedSim = sim;
          refinedPos = p;
        }
      }

      const rawStart = normDoc.indexMap[refinedPos];
      const rawEnd = normDoc.indexMap[refinedPos + winLen - 1] + 1;
      const range = offsetsToRange(doc, index, rawStart, rawEnd);
      if (range) {
        return {
          matched: true,
          range,
          startOffset: rawStart,
          endOffset: rawEnd,
          confidence: refinedSim,
          stage: 'fuzzy_match',
        };
      }
    }
  }

  return { matched: false, reason: 'not_found' };
}
