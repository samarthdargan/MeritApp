import Dexie, { type Table } from 'dexie';
import type {
  Annotation,
  DocumentResource,
  DocumentSnapshot,
  MarginDocument,
  Notebook,
} from '../shared/types';

export interface SettingRecord {
  key: string;
  value: unknown;
}

export class MarginDatabase extends Dexie {
  documents!: Table<MarginDocument, string>;
  documentSnapshots!: Table<DocumentSnapshot, string>;
  documentResources!: Table<DocumentResource, string>;
  annotations!: Table<Annotation, string>;
  notebooks!: Table<Notebook, string>;
  settings!: Table<SettingRecord, string>;

  constructor(name = 'MarginDB') {
    super(name);
    this.version(1).stores({
      documents:
        'id, normalizedUrl, type, status, domain, lastOpenedAt, updatedAt, deletedAt, *notebookIds, *tags',
      documentSnapshots: 'id, documentId, [documentId+version], capturedAt',
      documentResources: 'id, documentId, [documentId+path]',
      annotations:
        'id, documentId, type, color, anchorStatus, isFavorite, needsRevision, isDoubt, createdAt, updatedAt, deletedAt, *tags',
      notebooks: 'id, parentId, name, deletedAt',
      settings: 'key',
    });
  }
}

export const db = new MarginDatabase();
