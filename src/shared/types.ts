export type DocumentType = 'webpage' | 'html';

export type DocumentStatus =
  | 'to_read'
  | 'reading'
  | 'completed'
  | 'needs_revision'
  | 'archived';

export type AnnotationType =
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'document_note'
  | 'bookmark';

export type HighlightColor =
  | 'yellow'
  | 'green'
  | 'blue'
  | 'pink'
  | 'orange'
  | 'purple';

export type AnchorStatus = 'anchored' | 'unmatched' | 'document';

export interface MarginDocument {
  id: string;
  type: DocumentType;
  title: string;
  url: string;
  normalizedUrl: string;
  domain: string;
  favicon: string | null;
  notebookIds: string[];
  tags: string[];
  status: DocumentStatus;
  readingProgress: number; // 0-100
  scrollPosition: number;
  wordCount: number;
  estimatedReadMinutes: number;
  interactiveMode: boolean;
  sourceFilename: string | null;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number;
  deletedAt: number | null;
  syncVersion: number;
}

export interface DocumentSnapshot {
  id: string;
  documentId: string;
  version: number;
  htmlContent: string;
  textContent: string;
  capturedAt: number;
  byteSize: number;
}

export interface DocumentResource {
  id: string;
  documentId: string;
  path: string;
  mimeType: string;
  data: ArrayBuffer;
  byteSize: number;
}

export interface AnnotationAnchor {
  exactText: string;
  prefix: string;
  suffix: string;
  startOffset: number;
  endOffset: number;
  domPath: string;
  paragraphId: string;
  fingerprint: string;
}

export interface Annotation extends AnnotationAnchor {
  id: string;
  documentId: string;
  type: AnnotationType;
  color: HighlightColor;
  note: string;
  tags: string[];
  isFavorite: boolean;
  needsRevision: boolean;
  isDoubt: boolean;
  anchorStatus: AnchorStatus;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  syncVersion: number;
}

export interface Notebook {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  icon: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface HighlightColorConfig {
  id: HighlightColor;
  label: string;
  bg: string;
  border: string;
  swatch: string;
  darkBg: string;
}

export interface ReadingPreferences {
  theme: 'light' | 'sepia' | 'dark';
  fontSize: number; // px, 14-24
  lineHeight: number; // 1.4-2.1
  contentWidth: number; // px, 600-960
  hideImages: boolean;
}

export interface MarginPreferences {
  annotationModeEnabled: boolean;
  disabledDomains: string[];
  showFloatingButton: boolean;
  floatingButtonY: number; // percentage 10-90
  floatingButtonMinimized: boolean;
  sidebarWidth: number;
  colorLabels: Record<HighlightColor, string>;
  readingPrefs: ReadingPreferences;
}

export interface DocumentWithCounts extends MarginDocument {
  highlightCount: number;
  noteCount: number;
  bookmarkCount: number;
}

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}
