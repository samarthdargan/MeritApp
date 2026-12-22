import MiniSearch from 'minisearch';
import type { Annotation, HighlightColor, MarginDocument } from '../../shared/types';

export type SearchResultKind = 'document' | 'annotation';

export interface SearchDocumentInput {
  doc: MarginDocument;
  textContent?: string;
}

export interface SearchFilters {
  kind?: 'all' | 'document' | 'highlight' | 'note' | 'bookmark' | 'doubt' | 'revision';
  color?: HighlightColor | 'all';
  notebookId?: string | 'all';
  tag?: string | 'all';
}

export interface SearchResultItem {
  id: string;
  kind: SearchResultKind;
  documentId: string;
  annotationId?: string;
  title: string;
  snippet: string;
  domain: string;
  documentType: MarginDocument['type'];
  url: string;
  color?: HighlightColor;
  annotationType?: Annotation['type'];
  tags: string[];
  updatedAt: number;
  score: number;
}

interface IndexedEntry {
  id: string;
  kind: SearchResultKind;
  documentId: string;
  annotationId?: string;
  title: string;
  body: string;
  note: string;
  tagsText: string;
  domain: string;
  documentType: MarginDocument['type'];
  url: string;
  color?: HighlightColor;
  annotationType?: Annotation['type'];
  notebookIds: string[];
  tags: string[];
  isDoubt: boolean;
  needsRevision: boolean;
  updatedAt: number;
}

function buildSnippet(text: string, query: string, maxLen = 180): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const q = query.trim().toLowerCase().split(/\s+/)[0] || '';
  const idx = q ? clean.toLowerCase().indexOf(q) : -1;
  if (idx === -1) return clean.slice(0, maxLen) + '…';
  const start = Math.max(0, idx - 55);
  const end = Math.min(clean.length, start + maxLen);
  return (start > 0 ? '…' : '') + clean.slice(start, end) + (end < clean.length ? '…' : '');
}

export class MarginSearchEngine {
  private miniSearch: MiniSearch<IndexedEntry>;
  private entries = new Map<string, IndexedEntry>();

  constructor() {
    this.miniSearch = new MiniSearch<IndexedEntry>({
      fields: ['title', 'body', 'note', 'tagsText', 'domain'],
      storeFields: ['id'],
      searchOptions: {
        boost: { title: 3, note: 2.5, tagsText: 2.2, body: 1.4, domain: 1 },
        fuzzy: 0.2,
        prefix: true,
      },
    });
  }

  rebuild(
    documents: SearchDocumentInput[],
    annotations: Annotation[],
  ): void {
    this.miniSearch.removeAll();
    this.entries.clear();

    const docMap = new Map<string, MarginDocument>();
    const toAdd: IndexedEntry[] = [];

    for (const { doc, textContent } of documents) {
      if (doc.deletedAt !== null) continue;
      docMap.set(doc.id, doc);
      const entry: IndexedEntry = {
        id: `doc:${doc.id}`,
        kind: 'document',
        documentId: doc.id,
        title: doc.title,
        body: (textContent || '').slice(0, 120_000),
        note: '',
        tagsText: doc.tags.join(' '),
        domain: doc.domain,
        documentType: doc.type,
        url: doc.url,
        notebookIds: doc.notebookIds,
        tags: doc.tags,
        isDoubt: false,
        needsRevision: doc.status === 'needs_revision',
        updatedAt: doc.updatedAt,
      };
      this.entries.set(entry.id, entry);
      toAdd.push(entry);
    }

    for (const ann of annotations) {
      if (ann.deletedAt !== null) continue;
      const doc = docMap.get(ann.documentId);
      if (!doc) continue;
      const entry: IndexedEntry = {
        id: `ann:${ann.id}`,
        kind: 'annotation',
        documentId: doc.id,
        annotationId: ann.id,
        title: doc.title,
        body: ann.exactText,
        note: ann.note,
        tagsText: [...ann.tags, ...doc.tags].join(' '),
        domain: doc.domain,
        documentType: doc.type,
        url: doc.url,
        color: ann.color,
        annotationType: ann.type,
        notebookIds: doc.notebookIds,
        tags: ann.tags,
        isDoubt: ann.isDoubt || ann.color === 'pink',
        needsRevision: ann.needsRevision,
        updatedAt: ann.updatedAt,
      };
      this.entries.set(entry.id, entry);
      toAdd.push(entry);
    }

    if (toAdd.length > 0) {
      this.miniSearch.addAll(toAdd);
    }
  }

  search(query: string, filters: SearchFilters = {}, limit = 40): SearchResultItem[] {
    const trimmed = query.trim();
    const rawMatches: Array<{ entry: IndexedEntry; score: number }> = [];

    if (!trimmed) {
      for (const entry of this.entries.values()) {
        rawMatches.push({ entry, score: entry.updatedAt });
      }
      rawMatches.sort((a, b) => b.score - a.score);
    } else {
      const results = this.miniSearch.search(trimmed);
      for (const r of results) {
        const entry = this.entries.get(r.id);
        if (entry) {
          rawMatches.push({ entry, score: r.score });
        }
      }
    }

    const filtered: SearchResultItem[] = [];
    for (const { entry, score } of rawMatches) {
      if (filters.kind && filters.kind !== 'all') {
        if (filters.kind === 'document' && entry.kind !== 'document') continue;
        if (
          filters.kind === 'highlight' &&
          (entry.kind !== 'annotation' ||
            (entry.annotationType !== 'highlight' &&
              entry.annotationType !== 'underline' &&
              entry.annotationType !== 'strikethrough'))
        ) {
          continue;
        }
        if (
          filters.kind === 'note' &&
          (entry.kind !== 'annotation' ||
            (entry.annotationType !== 'document_note' && !entry.note.trim()))
        ) {
          continue;
        }
        if (
          filters.kind === 'bookmark' &&
          (entry.kind !== 'annotation' || entry.annotationType !== 'bookmark')
        ) {
          continue;
        }
        if (filters.kind === 'doubt' && !entry.isDoubt) continue;
        if (filters.kind === 'revision' && !entry.needsRevision) continue;
      }

      if (filters.color && filters.color !== 'all' && entry.color !== filters.color) {
        continue;
      }
      if (
        filters.notebookId &&
        filters.notebookId !== 'all' &&
        !entry.notebookIds.includes(filters.notebookId)
      ) {
        continue;
      }
      if (
        filters.tag &&
        filters.tag !== 'all' &&
        !entry.tags.some((t) => t.toLowerCase() === filters.tag!.toLowerCase())
      ) {
        continue;
      }

      const sourceText =
        entry.kind === 'annotation'
          ? [entry.note, entry.body].filter(Boolean).join(' — ')
          : entry.body;

      filtered.push({
        id: entry.id,
        kind: entry.kind,
        documentId: entry.documentId,
        annotationId: entry.annotationId,
        title: entry.title,
        snippet: buildSnippet(sourceText, trimmed),
        domain: entry.domain,
        documentType: entry.documentType,
        url: entry.url,
        color: entry.color,
        annotationType: entry.annotationType,
        tags: entry.tags,
        updatedAt: entry.updatedAt,
        score,
      });

      if (filtered.length >= limit) break;
    }

    return filtered;
  }
}
