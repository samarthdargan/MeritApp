import type {
  Annotation,
  AnnotationAnchor,
  HighlightColor,
  ReadingPreferences,
  TocHeading,
} from '../shared/types';

export interface SerializedResource {
  path: string;
  mimeType: string;
  data: ArrayBuffer;
}

export type ParentToSandboxMessage =
  | {
      type: 'LOAD_DOCUMENT';
      html: string;
      viewMode: 'original' | 'clean';
      interactiveMode: boolean;
      readingPrefs: ReadingPreferences;
      annotations: Annotation[];
      resources: SerializedResource[];
      initialScrollY: number;
      annotationsHidden: boolean;
    }
  | { type: 'APPLY_SELECTION_ANNOTATION'; annotation: Annotation }
  | { type: 'UPDATE_ANNOTATION_STYLE'; id: string; color: HighlightColor; annotationType: Annotation['type'] }
  | { type: 'REMOVE_ANNOTATION'; id: string }
  | { type: 'RESTORE_ANNOTATIONS'; annotations: Annotation[] }
  | { type: 'EMPHASIZE_ANNOTATION'; id: string | null }
  | { type: 'SCROLL_TO_ANNOTATION'; id: string }
  | { type: 'SCROLL_TO_HEADING'; headingId: string }
  | { type: 'SET_ANNOTATIONS_HIDDEN'; hidden: boolean }
  | { type: 'CLEAR_SELECTION' }
  | { type: 'REQUEST_REATTACH_SELECTION'; annotationId: string };

export type SandboxToParentMessage =
  | { type: 'SANDBOX_READY' }
  | {
      type: 'DOCUMENT_LOADED';
      headings: TocHeading[];
      missingResources: string[];
      unmatchedIds: string[];
    }
  | {
      type: 'SELECTION_CHANGED';
      hasSelection: boolean;
      anchor: AnnotationAnchor | null;
      rect: { top: number; left: number; width: number; height: number } | null;
      overlappingIds: string[];
    }
  | { type: 'HIGHLIGHT_CLICKED'; annotationId: string }
  | { type: 'SCROLL_UPDATE'; scrollY: number; progress: number }
  | { type: 'RESOURCE_ERROR'; src: string }
  | { type: 'REATTACH_RESULT'; annotationId: string; anchor: AnnotationAnchor | null };
