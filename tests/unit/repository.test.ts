import { beforeEach, describe, expect, it } from 'vitest';
import { MarginDatabase } from '../../src/db/database';
import { MarginRepository } from '../../src/db/repository';

describe('MarginRepository (Dexie / IndexedDB)', () => {
  let testDb: MarginDatabase;
  let repo: MarginRepository;

  beforeEach(async () => {
    testDb = new MarginDatabase(`MarginTestDB_${crypto.randomUUID()}`);
    repo = new MarginRepository(testDb);
  });

  it('upserts webpages by normalized URL and preserves annotations', async () => {
    const doc1 = await repo.upsertWebpage({
      url: 'https://example.com/article?utm_source=hn#top',
      title: 'Attention Is All You Need',
      textContent: 'Transformer models rely entirely on attention mechanisms.',
    });

    const doc2 = await repo.upsertWebpage({
      url: 'https://example.com/article/',
      title: 'Attention Is All You Need (Updated)',
    });

    expect(doc2.id).toBe(doc1.id);
    expect(doc2.title).toBe('Attention Is All You Need (Updated)');

    const ann = await repo.createAnnotation({
      documentId: doc1.id,
      type: 'highlight',
      color: 'yellow',
      anchor: {
        exactText: 'attention mechanisms',
        prefix: 'rely entirely on ',
        suffix: '.',
        startOffset: 34,
        endOffset: 54,
        domPath: 'p:nth-of-type(1)',
        paragraphId: '#intro',
        fingerprint: 'abc123',
      },
      note: 'Core architecture idea',
      tags: ['transformers'],
    });

    const loaded = await repo.getAnnotationsForDocument(doc1.id);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(ann.id);
    expect(loaded[0].note).toBe('Core architecture idea');

    const stats = await repo.getStats();
    expect(stats.totalDocuments).toBe(1);
    expect(stats.totalHighlights).toBe(1);
    expect(stats.totalNotes).toBe(1);
  });

  it('stores durable HTML documents with binary resources and supports Trash restore', async () => {
    const cssBytes = new TextEncoder().encode('body { color: #222; }').buffer;
    const doc = await repo.createHtmlDocument({
      title: 'Session 1 Notes',
      sourceFilename: 'session1.html',
      htmlContent: '<html><body><h1>Session 1</h1><p>Neural networks.</p></body></html>',
      textContent: 'Session 1 Neural networks.',
      resources: [{ path: 'styles/main.css', mimeType: 'text/css', data: cssBytes }],
    });

    const snap = await repo.getLatestSnapshot(doc.id);
    expect(snap?.htmlContent).toContain('Neural networks');

    const resources = await repo.getDocumentResources(doc.id);
    expect(resources).toHaveLength(1);
    expect(resources[0].path).toBe('styles/main.css');

    // Soft delete to Trash, verify hidden from active list, then restore
    await repo.softDeleteDocument(doc.id);
    expect(await repo.listDocuments()).toHaveLength(0);
    expect(await repo.listDocuments({ onlyDeleted: true })).toHaveLength(1);

    await repo.restoreDocument(doc.id);
    expect(await repo.listDocuments()).toHaveLength(1);

    // Permanent delete removes snapshots and resources too
    await repo.permanentlyDeleteDocument(doc.id);
    expect(await repo.getLatestSnapshot(doc.id)).toBeUndefined();
    expect(await repo.getDocumentResources(doc.id)).toHaveLength(0);
  });
});
