import { db, type MarginDatabase } from './database';
import type {
  Annotation,
  AnnotationAnchor,
  AnnotationType,
  DocumentResource,
  DocumentSnapshot,
  DocumentStatus,
  DocumentWithCounts,
  HighlightColor,
  MarginDocument,
  Notebook,
} from '../shared/types';
import { estimateReadingTime, extractDomain, normalizeUrl } from '../shared/url';

export interface UpsertWebpageInput {
  url: string;
  title: string;
  favicon?: string | null;
  htmlContent?: string;
  textContent?: string;
  saveSnapshot?: boolean;
}

export interface CreateHtmlDocumentInput {
  title: string;
  sourceFilename: string;
  htmlContent: string;
  textContent: string;
  resources?: Array<{ path: string; mimeType: string; data: ArrayBuffer }>;
  notebookIds?: string[];
  tags?: string[];
}

export interface CreateAnnotationInput {
  documentId: string;
  type: AnnotationType;
  color: HighlightColor;
  anchor?: Partial<AnnotationAnchor>;
  note?: string;
  tags?: string[];
  isFavorite?: boolean;
  needsRevision?: boolean;
  isDoubt?: boolean;
}

export interface UpdateAnnotationInput {
  color?: HighlightColor;
  type?: AnnotationType;
  note?: string;
  tags?: string[];
  isFavorite?: boolean;
  needsRevision?: boolean;
  isDoubt?: boolean;
  anchorStatus?: Annotation['anchorStatus'];
  exactText?: string;
  prefix?: string;
  suffix?: string;
  startOffset?: number;
  endOffset?: number;
  domPath?: string;
  paragraphId?: string;
  fingerprint?: string;
}

export class MarginRepository {
  constructor(private readonly database: MarginDatabase = db) {}

  async getDocument(id: string): Promise<MarginDocument | undefined> {
    return this.database.documents.get(id);
  }

  async findWebpageByUrl(rawUrl: string): Promise<MarginDocument | undefined> {
    const normalized = normalizeUrl(rawUrl);
    const matches = await this.database.documents
      .where('normalizedUrl')
      .equals(normalized)
      .toArray();
    return matches.find((d) => d.deletedAt === null);
  }

  async upsertWebpage(input: UpsertWebpageInput): Promise<MarginDocument> {
    const now = Date.now();
    const normalized = normalizeUrl(input.url);
    const existing = await this.findWebpageByUrl(input.url);
    const stats = estimateReadingTime(input.textContent || '');

    if (existing) {
      const updated: MarginDocument = {
        ...existing,
        title: input.title?.trim() || existing.title,
        favicon: input.favicon ?? existing.favicon,
        wordCount: stats.wordCount > 0 ? stats.wordCount : existing.wordCount,
        estimatedReadMinutes: stats.wordCount > 0 ? stats.minutes : existing.estimatedReadMinutes,
        lastOpenedAt: now,
        updatedAt: now,
        syncVersion: existing.syncVersion + 1,
      };
      await this.database.documents.put(updated);

      if (input.saveSnapshot && input.htmlContent) {
        await this.addSnapshot(existing.id, input.htmlContent, input.textContent || '');
      }
      return updated;
    }

    const doc: MarginDocument = {
      id: crypto.randomUUID(),
      type: 'webpage',
      title: input.title?.trim() || extractDomain(input.url) || 'Untitled Page',
      url: input.url,
      normalizedUrl: normalized,
      domain: extractDomain(input.url),
      favicon: input.favicon ?? null,
      notebookIds: [],
      tags: [],
      status: 'reading',
      readingProgress: 0,
      scrollPosition: 0,
      wordCount: stats.wordCount,
      estimatedReadMinutes: stats.minutes,
      interactiveMode: false,
      sourceFilename: null,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    await this.database.documents.add(doc);
    if (input.saveSnapshot && input.htmlContent) {
      await this.addSnapshot(doc.id, input.htmlContent, input.textContent || '');
    }
    return doc;
  }

  async createHtmlDocument(input: CreateHtmlDocumentInput): Promise<MarginDocument> {
    const now = Date.now();
    const id = crypto.randomUUID();
    const url = `margin-local://${id}/${encodeURIComponent(input.sourceFilename)}`;
    const stats = estimateReadingTime(input.textContent);

    const doc: MarginDocument = {
      id,
      type: 'html',
      title: input.title.trim() || input.sourceFilename.replace(/\.(html?|zip)$/i, ''),
      url,
      normalizedUrl: url,
      domain: 'Local HTML',
      favicon: null,
      notebookIds: input.notebookIds ?? [],
      tags: input.tags ?? [],
      status: 'to_read',
      readingProgress: 0,
      scrollPosition: 0,
      wordCount: stats.wordCount,
      estimatedReadMinutes: stats.minutes,
      interactiveMode: false,
      sourceFilename: input.sourceFilename,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    await this.database.transaction(
      'rw',
      this.database.documents,
      this.database.documentSnapshots,
      this.database.documentResources,
      async () => {
        await this.database.documents.add(doc);
        const snapshot: DocumentSnapshot = {
          id: crypto.randomUUID(),
          documentId: id,
          version: 1,
          htmlContent: input.htmlContent,
          textContent: input.textContent,
          capturedAt: now,
          byteSize: new TextEncoder().encode(input.htmlContent).byteLength,
        };
        await this.database.documentSnapshots.add(snapshot);

        if (input.resources && input.resources.length > 0) {
          const records: DocumentResource[] = input.resources.map((res) => ({
            id: crypto.randomUUID(),
            documentId: id,
            path: res.path,
            mimeType: res.mimeType,
            data: res.data,
            byteSize: res.data.byteLength,
          }));
          await this.database.documentResources.bulkAdd(records);
        }
      },
    );

    return doc;
  }

  async addSnapshot(
    documentId: string,
    htmlContent: string,
    textContent: string,
  ): Promise<DocumentSnapshot> {
    const existing = await this.database.documentSnapshots
      .where('documentId')
      .equals(documentId)
      .toArray();
    const maxVersion = existing.reduce((max, s) => Math.max(max, s.version), 0);
    const snapshot: DocumentSnapshot = {
      id: crypto.randomUUID(),
      documentId,
      version: maxVersion + 1,
      htmlContent,
      textContent,
      capturedAt: Date.now(),
      byteSize: new TextEncoder().encode(htmlContent).byteLength,
    };
    await this.database.documentSnapshots.add(snapshot);
    return snapshot;
  }

  async getLatestSnapshot(documentId: string): Promise<DocumentSnapshot | undefined> {
    const all = await this.database.documentSnapshots
      .where('documentId')
      .equals(documentId)
      .toArray();
    if (all.length === 0) return undefined;
    all.sort((a, b) => b.version - a.version);
    return all[0];
  }

  async getDocumentResources(documentId: string): Promise<DocumentResource[]> {
    return this.database.documentResources.where('documentId').equals(documentId).toArray();
  }

  async updateDocument(
    id: string,
    patch: Partial<
      Pick<
        MarginDocument,
        | 'title'
        | 'notebookIds'
        | 'tags'
        | 'status'
        | 'readingProgress'
        | 'scrollPosition'
        | 'interactiveMode'
        | 'lastOpenedAt'
      >
    >,
  ): Promise<MarginDocument | undefined> {
    const existing = await this.database.documents.get(id);
    if (!existing) return undefined;
    const updated: MarginDocument = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    };
    await this.database.documents.put(updated);
    return updated;
  }

  async softDeleteDocument(id: string): Promise<void> {
    const existing = await this.database.documents.get(id);
    if (!existing) return;
    await this.database.documents.put({
      ...existing,
      deletedAt: Date.now(),
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    });
  }

  async restoreDocument(id: string): Promise<void> {
    const existing = await this.database.documents.get(id);
    if (!existing) return;
    await this.database.documents.put({
      ...existing,
      deletedAt: null,
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    });
  }

  async permanentlyDeleteDocument(id: string): Promise<void> {
    await this.database.transaction(
      'rw',
      this.database.documents,
      this.database.documentSnapshots,
      this.database.documentResources,
      this.database.annotations,
      async () => {
        await this.database.documents.delete(id);
        await this.database.documentSnapshots.where('documentId').equals(id).delete();
        await this.database.documentResources.where('documentId').equals(id).delete();
        await this.database.annotations.where('documentId').equals(id).delete();
      },
    );
  }

  async listDocuments(options?: { includeDeleted?: boolean; onlyDeleted?: boolean }): Promise<DocumentWithCounts[]> {
    const allDocs = await this.database.documents.toArray();
    const filteredDocs = allDocs.filter((d) => {
      if (options?.onlyDeleted) return d.deletedAt !== null;
      if (options?.includeDeleted) return true;
      return d.deletedAt === null;
    });

    const allAnns = await this.database.annotations.toArray();
    const activeAnns = allAnns.filter((a) => a.deletedAt === null);

    const countsByDoc = new Map<string, { hl: number; note: number; bm: number }>();
    for (const ann of activeAnns) {
      const c = countsByDoc.get(ann.documentId) ?? { hl: 0, note: 0, bm: 0 };
      if (ann.type === 'highlight' || ann.type === 'underline' || ann.type === 'strikethrough') {
        c.hl += 1;
      }
      if (ann.type === 'document_note' || ann.note.trim().length > 0) {
        c.note += 1;
      }
      if (ann.type === 'bookmark') {
        c.bm += 1;
      }
      countsByDoc.set(ann.documentId, c);
    }

    return filteredDocs
      .map((doc) => {
        const c = countsByDoc.get(doc.id) ?? { hl: 0, note: 0, bm: 0 };
        return {
          ...doc,
          highlightCount: c.hl,
          noteCount: c.note,
          bookmarkCount: c.bm,
        };
      })
      .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }

  async createAnnotation(input: CreateAnnotationInput): Promise<Annotation> {
    const now = Date.now();
    const isDocNote = input.type === 'document_note';
    const ann: Annotation = {
      id: crypto.randomUUID(),
      documentId: input.documentId,
      type: input.type,
      color: input.color,
      exactText: input.anchor?.exactText ?? '',
      prefix: input.anchor?.prefix ?? '',
      suffix: input.anchor?.suffix ?? '',
      startOffset: isDocNote ? -1 : (input.anchor?.startOffset ?? 0),
      endOffset: isDocNote ? -1 : (input.anchor?.endOffset ?? 0),
      domPath: input.anchor?.domPath ?? '',
      paragraphId: input.anchor?.paragraphId ?? '',
      fingerprint: input.anchor?.fingerprint ?? '',
      note: input.note ?? '',
      tags: input.tags ?? [],
      isFavorite: input.isFavorite ?? false,
      needsRevision: input.needsRevision ?? false,
      isDoubt: input.isDoubt ?? input.color === 'pink',
      anchorStatus: isDocNote ? 'document' : 'anchored',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    await this.database.annotations.add(ann);
    const doc = await this.database.documents.get(input.documentId);
    if (doc) {
      await this.database.documents.put({
        ...doc,
        updatedAt: now,
        lastOpenedAt: now,
        syncVersion: doc.syncVersion + 1,
      });
    }
    return ann;
  }

  async updateAnnotation(id: string, patch: UpdateAnnotationInput): Promise<Annotation | undefined> {
    const existing = await this.database.annotations.get(id);
    if (!existing) return undefined;
    const updated: Annotation = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    };
    await this.database.annotations.put(updated);
    return updated;
  }

  async deleteAnnotation(id: string, permanent = false): Promise<void> {
    if (permanent) {
      await this.database.annotations.delete(id);
      return;
    }
    const existing = await this.database.annotations.get(id);
    if (!existing) return;
    await this.database.annotations.put({
      ...existing,
      deletedAt: Date.now(),
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    });
  }

  async restoreAnnotation(id: string): Promise<Annotation | undefined> {
    const existing = await this.database.annotations.get(id);
    if (!existing) return undefined;
    const restored: Annotation = {
      ...existing,
      deletedAt: null,
      updatedAt: Date.now(),
      syncVersion: existing.syncVersion + 1,
    };
    await this.database.annotations.put(restored);
    return restored;
  }

  async getAnnotationsForDocument(documentId: string): Promise<Annotation[]> {
    const all = await this.database.annotations
      .where('documentId')
      .equals(documentId)
      .toArray();
    return all
      .filter((a) => a.deletedAt === null)
      .sort((a, b) => {
        if (a.type === 'document_note' && b.type !== 'document_note') return 1;
        if (b.type === 'document_note' && a.type !== 'document_note') return -1;
        if (a.startOffset !== b.startOffset) return a.startOffset - b.startOffset;
        return a.createdAt - b.createdAt;
      });
  }

  async listAllAnnotations(): Promise<Annotation[]> {
    const docs = await this.database.documents.toArray();
    const activeDocIds = new Set(docs.filter((d) => d.deletedAt === null).map((d) => d.id));
    const all = await this.database.annotations.toArray();
    return all
      .filter((a) => a.deletedAt === null && activeDocIds.has(a.documentId))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async listNotebooks(): Promise<Notebook[]> {
    const all = await this.database.notebooks.toArray();
    return all.filter((n) => n.deletedAt === null).sort((a, b) => a.name.localeCompare(b.name));
  }

  async createNotebook(
    name: string,
    parentId: string | null = null,
    color = '#0F766E',
  ): Promise<Notebook> {
    const now = Date.now();
    const nb: Notebook = {
      id: crypto.randomUUID(),
      name: name.trim(),
      parentId,
      color,
      icon: 'folder',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    await this.database.notebooks.add(nb);
    return nb;
  }

  async renameNotebook(id: string, name: string): Promise<void> {
    const nb = await this.database.notebooks.get(id);
    if (!nb) return;
    await this.database.notebooks.put({ ...nb, name: name.trim(), updatedAt: Date.now() });
  }

  async deleteNotebook(id: string): Promise<void> {
    const nb = await this.database.notebooks.get(id);
    if (!nb) return;
    await this.database.notebooks.put({ ...nb, deletedAt: Date.now(), updatedAt: Date.now() });
  }

  async getStats(): Promise<{
    totalDocuments: number;
    totalHighlights: number;
    totalNotes: number;
    totalRevision: number;
    totalDoubts: number;
    totalBookmarks: number;
  }> {
    const docs = (await this.database.documents.toArray()).filter((d) => d.deletedAt === null);
    const activeDocIds = new Set(docs.map((d) => d.id));
    const anns = (await this.database.annotations.toArray()).filter(
      (a) => a.deletedAt === null && activeDocIds.has(a.documentId),
    );
    return {
      totalDocuments: docs.length,
      totalHighlights: anns.filter(
        (a) => a.type === 'highlight' || a.type === 'underline' || a.type === 'strikethrough',
      ).length,
      totalNotes: anns.filter((a) => a.type === 'document_note' || a.note.trim().length > 0).length,
      totalRevision: anns.filter((a) => a.needsRevision).length,
      totalDoubts: anns.filter((a) => a.isDoubt || a.color === 'pink').length,
      totalBookmarks: anns.filter((a) => a.type === 'bookmark').length,
    };
  }

  async setDocumentStatus(id: string, status: DocumentStatus): Promise<void> {
    await this.updateDocument(id, { status });
  }
}

export const repository = new MarginRepository(db);
