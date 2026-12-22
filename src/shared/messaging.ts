import type {
  Annotation,
  AnnotationAnchor,
  AnnotationType,
  HighlightColor,
  MarginDocument,
} from './types';

export type BackgroundRequest =
  | { type: 'GET_PAGE_STATE'; url: string }
  | {
      type: 'UPSERT_WEBPAGE';
      payload: {
        url: string;
        title: string;
        favicon?: string | null;
        htmlContent?: string;
        textContent?: string;
        saveSnapshot?: boolean;
      };
    }
  | {
      type: 'CREATE_ANNOTATION';
      payload: {
        url: string;
        title: string;
        favicon?: string | null;
        textContent?: string;
        annotationType: AnnotationType;
        color: HighlightColor;
        anchor?: Partial<AnnotationAnchor>;
        note?: string;
        tags?: string[];
        needsRevision?: boolean;
        isDoubt?: boolean;
      };
    }
  | {
      type: 'UPDATE_ANNOTATION';
      id: string;
      patch: Partial<Annotation>;
    }
  | { type: 'DELETE_ANNOTATION'; id: string }
  | { type: 'RESTORE_ANNOTATION'; id: string }
  | { type: 'UPDATE_SCROLL'; documentId: string; scrollPosition: number; readingProgress: number }
  | { type: 'OPEN_DASHBOARD'; query?: string }
  | { type: 'OPEN_READER'; documentId: string; annotationId?: string };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

export type ContentScriptCommand =
  | { type: 'TOGGLE_SIDEBAR'; open?: boolean }
  | { type: 'TOGGLE_READING_MODE' }
  | { type: 'SAVE_CURRENT_PAGE' }
  | { type: 'SCROLL_TO_ANNOTATION'; annotationId: string }
  | { type: 'REFRESH_PAGE_DATA' }
  | { type: 'GET_LIVE_PAGE_INFO' };

export interface PageStateData {
  document: MarginDocument | null;
  annotations: Annotation[];
}

export async function sendToBackground<T = unknown>(
  message: BackgroundRequest,
): Promise<T> {
  const response = (await chrome.runtime.sendMessage(message)) as BackgroundResponse<T> | undefined;
  if (!response) {
    throw new Error('No response from Margin background service worker.');
  }
  if (!response.ok) {
    throw new Error(response.error || 'Margin background request failed.');
  }
  return response.data;
}
