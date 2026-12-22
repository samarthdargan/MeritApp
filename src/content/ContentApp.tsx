import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, GripVertical, Highlighter, X } from 'lucide-react';
import { AnnotationSidebar } from '../components/AnnotationSidebar';
import { SelectionToolbar, type ToolbarPosition } from '../components/SelectionToolbar';
import {
  clearAllHighlightsFromDom,
  emphasizeHighlightInDom,
  getAnnotationIdsFromElement,
  removeHighlightFromDom,
  renderHighlightRange,
  restoreAllHighlights,
  scrollToHighlightInDom,
  setHighlightsHiddenInDom,
  updateHighlightMetaInDom,
} from '../core/anchoring/highlighter';
import { captureAnchorFromRange, isIgnoredNode } from '../core/anchoring/textStream';
import { extractCleanReadingHtml } from '../core/importer/htmlImporter';
import { DEFAULT_PREFERENCES } from '../shared/constants';
import {
  sendToBackground,
  type ContentScriptCommand,
  type PageStateData,
} from '../shared/messaging';
import {
  getPreferences,
  isDomainDisabled,
  onPreferencesChanged,
  updatePreferences,
} from '../shared/preferences';
import type {
  Annotation,
  AnnotationType,
  HighlightColor,
  MarginDocument,
  MarginPreferences,
} from '../shared/types';
import { extractDomain } from '../shared/url';

interface UndoEntry {
  kind: 'create' | 'delete';
  annotation: Annotation;
}

function isEditableElement(node: Node | null): boolean {
  if (!node) return false;
  const el = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

function getFaviconUrl(): string | null {
  const link =
    document.querySelector<HTMLLinkElement>('link[rel="icon"]') ||
    document.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]');
  if (link?.href) return link.href;
  try {
    return `${window.location.origin}/favicon.ico`;
  } catch {
    return null;
  }
}

export const ContentApp: React.FC = () => {
  const [prefs, setPrefs] = useState<MarginPreferences>(DEFAULT_PREFERENCES);
  const [currentDoc, setCurrentDoc] = useState<MarginDocument | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_PREFERENCES.sidebarWidth);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [annotationsHidden, setAnnotationsHidden] = useState(false);

  // Selection toolbar state
  const [toolbarPos, setToolbarPos] = useState<ToolbarPosition | null>(null);
  const [overlappingIds, setOverlappingIds] = useState<string[]>([]);
  const [copiedState, setCopiedState] = useState<'text' | 'url' | null>(null);
  const activeRangeRef = useRef<Range | null>(null);

  // Undo / redo stacks
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);

  // Toast & reading mode overlay
  const [toast, setToast] = useState<string | null>(null);
  const [readingMode, setReadingMode] = useState(false);
  const [readingHtml, setReadingHtml] = useState('');

  // Floating button vertical drag
  const [fabY, setFabY] = useState(DEFAULT_PREFERENCES.floatingButtonY);
  const draggingFabRef = useRef(false);
  const resizingSidebarRef = useRef(false);
  const currentUrlRef = useRef(window.location.href);
  const annotationsRef = useRef<Annotation[]>([]);
  annotationsRef.current = annotations;

  const domain = extractDomain(window.location.href);
  const enabledOnSite = prefs.annotationModeEnabled && !isDomainDisabled(prefs, domain);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2400);
  }, []);

  const loadPageState = useCallback(async () => {
    try {
      const state = await sendToBackground<PageStateData>({
        type: 'GET_PAGE_STATE',
        url: window.location.href,
      });
      setCurrentDoc(state.document);
      setAnnotations(state.annotations);

      clearAllHighlightsFromDom(document);
      if (state.annotations.length > 0) {
        const { unmatchedIds } = restoreAllHighlights(document, state.annotations);
        if (unmatchedIds.length > 0) {
          setAnnotations((prev) =>
            prev.map((a) =>
              unmatchedIds.includes(a.id) ? { ...a, anchorStatus: 'unmatched' } : a,
            ),
          );
          for (const id of unmatchedIds) {
            sendToBackground({
              type: 'UPDATE_ANNOTATION',
              id,
              patch: { anchorStatus: 'unmatched' },
            }).catch(() => {});
          }
        }
      }

      // Check URL query param or hash hint for jump-to-annotation
      const urlParams = new URLSearchParams(window.location.search);
      const jumpId = urlParams.get('margin_ann');
      if (jumpId) {
        setSidebarOpen(true);
        setSelectedAnnotationId(jumpId);
        window.setTimeout(() => scrollToHighlightInDom(document, jumpId), 300);
      }
    } catch {
      // Service worker might be restarting; ignore silently
    }
  }, []);

  // Load preferences & initial page annotations
  useEffect(() => {
    getPreferences().then((p) => {
      setPrefs(p);
      setSidebarWidth(p.sidebarWidth);
      setFabY(p.floatingButtonY);
    });
    const unsub = onPreferencesChanged((p) => {
      setPrefs(p);
      setSidebarWidth(p.sidebarWidth);
      setFabY(p.floatingButtonY);
    });
    loadPageState();
    return unsub;
  }, [loadPageState]);

  // Watch for dynamic content mutations (SPAs / lazy-loaded articles) to re-anchor pending highlights
  useEffect(() => {
    let timer: number | null = null;
    const observer = new MutationObserver(() => {
      if (annotationsRef.current.length === 0) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        restoreAllHighlights(document, annotationsRef.current);
      }, 650);
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }

    const checkUrlChange = () => {
      if (window.location.href !== currentUrlRef.current) {
        currentUrlRef.current = window.location.href;
        setToolbarPos(null);
        loadPageState();
      }
    };
    window.addEventListener('popstate', checkUrlChange);
    window.addEventListener('hashchange', checkUrlChange);
    const interval = window.setInterval(checkUrlChange, 1200);

    return () => {
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('popstate', checkUrlChange);
      window.removeEventListener('hashchange', checkUrlChange);
      window.clearInterval(interval);
    };
  }, [loadPageState]);

  // Sync hidden state to DOM
  useEffect(() => {
    setHighlightsHiddenInDom(document, annotationsHidden);
  }, [annotationsHidden]);

  // Save scroll progress periodically when document exists
  useEffect(() => {
    if (!currentDoc) return;
    let scrollTimer: number | null = null;
    const onScroll = () => {
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        const scrollTop = window.scrollY;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const progress = Math.min(100, Math.round((scrollTop / maxScroll) * 100));
        sendToBackground({
          type: 'UPDATE_SCROLL',
          documentId: currentDoc.id,
          scrollPosition: scrollTop,
          readingProgress: progress,
        }).catch(() => {});
      }, 1000);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (scrollTimer) window.clearTimeout(scrollTimer);
    };
  }, [currentDoc]);

  const createAnnotationFromRange = useCallback(
    async (
      range: Range,
      color: HighlightColor,
      type: AnnotationType = 'highlight',
      options?: { openNote?: boolean; needsRevision?: boolean },
    ) => {
      const anchor = captureAnchorFromRange(document.body, range);
      if (!anchor.exactText.trim()) return;

      const bodyText = (document.body?.innerText || '').slice(0, 200_000);
      const res = await sendToBackground<{
        document: MarginDocument;
        annotation: Annotation;
        annotations: Annotation[];
      }>({
        type: 'CREATE_ANNOTATION',
        payload: {
          url: window.location.href,
          title: document.title || window.location.hostname,
          favicon: getFaviconUrl(),
          textContent: bodyText,
          annotationType: type,
          color,
          anchor,
          needsRevision: options?.needsRevision ?? false,
          isDoubt: color === 'pink',
        },
      });

      renderHighlightRange(document, range, {
        id: res.annotation.id,
        color: res.annotation.color,
        type: res.annotation.type,
      });

      setCurrentDoc(res.document);
      setAnnotations(res.annotations);
      setUndoStack((prev) => [...prev.slice(-24), { kind: 'create', annotation: res.annotation }]);
      setRedoStack([]);
      setToolbarPos(null);
      activeRangeRef.current = null;
      window.getSelection()?.removeAllRanges();

      if (options?.openNote) {
        setSidebarOpen(true);
        setSelectedAnnotationId(res.annotation.id);
      } else {
        showToast(type === 'bookmark' ? 'Passage bookmarked' : 'Highlight saved');
      }
    },
    [showToast],
  );

  const handleUpdateAnnotation = useCallback(async (id: string, patch: Partial<Annotation>) => {
    setAnnotations((prev) =>
      prev.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: Date.now() } : a)),
    );
    const existing = annotationsRef.current.find((a) => a.id === id);
    if (existing && (patch.color || patch.type)) {
      updateHighlightMetaInDom(document, {
        id,
        color: patch.color ?? existing.color,
        type: patch.type ?? existing.type,
      });
    }
    await sendToBackground({ type: 'UPDATE_ANNOTATION', id, patch });
  }, []);

  const handleDeleteAnnotation = useCallback(
    async (id: string, recordUndo = true) => {
      const target = annotationsRef.current.find((a) => a.id === id);
      removeHighlightFromDom(document, id);
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
      if (selectedAnnotationId === id) setSelectedAnnotationId(null);
      await sendToBackground({ type: 'DELETE_ANNOTATION', id });
      if (recordUndo && target) {
        setUndoStack((prev) => [...prev.slice(-24), { kind: 'delete', annotation: target }]);
        setRedoStack([]);
      }
      showToast('Annotation removed');
    },
    [selectedAnnotationId, showToast],
  );

  const handleUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);

    if (last.kind === 'create') {
      await handleDeleteAnnotation(last.annotation.id, false);
      showToast('Undid highlight');
    } else {
      const res = await sendToBackground<{ annotation: Annotation | null }>({
        type: 'RESTORE_ANNOTATION',
        id: last.annotation.id,
      });
      if (res.annotation) {
        setAnnotations((prev) => [...prev, res.annotation!].sort((a, b) => a.startOffset - b.startOffset));
        restoreAllHighlights(document, [res.annotation]);
        showToast('Restored annotation');
      }
    }
  }, [undoStack, handleDeleteAnnotation, showToast]);

  const handleRedo = useCallback(async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, last]);

    if (last.kind === 'create') {
      const res = await sendToBackground<{ annotation: Annotation | null }>({
        type: 'RESTORE_ANNOTATION',
        id: last.annotation.id,
      });
      if (res.annotation) {
        setAnnotations((prev) => [...prev, res.annotation!].sort((a, b) => a.startOffset - b.startOffset));
        restoreAllHighlights(document, [res.annotation]);
        showToast('Redid highlight');
      }
    } else {
      await handleDeleteAnnotation(last.annotation.id, false);
      showToast('Redid delete');
    }
  }, [redoStack, handleDeleteAnnotation, showToast]);

  const handleCreateDocumentNote = useCallback(
    async (noteText: string) => {
      const bodyText = (document.body?.innerText || '').slice(0, 200_000);
      const res = await sendToBackground<{
        document: MarginDocument;
        annotation: Annotation;
        annotations: Annotation[];
      }>({
        type: 'CREATE_ANNOTATION',
        payload: {
          url: window.location.href,
          title: document.title || window.location.hostname,
          favicon: getFaviconUrl(),
          textContent: bodyText,
          annotationType: 'document_note',
          color: 'yellow',
          note: noteText,
        },
      });
      setCurrentDoc(res.document);
      setAnnotations(res.annotations);
      setSelectedAnnotationId(res.annotation.id);
      showToast('Document note saved');
    },
    [showToast],
  );

  const handleReattachAnnotation = useCallback(
    async (id: string) => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        showToast('Select the updated passage on the page first, then click Reattach.');
        return;
      }
      const range = sel.getRangeAt(0);
      const anchor = captureAnchorFromRange(document.body, range);
      if (!anchor.exactText.trim()) return;

      const existing = annotationsRef.current.find((a) => a.id === id);
      if (!existing) return;

      renderHighlightRange(document, range, {
        id,
        color: existing.color,
        type: existing.type,
      });

      await handleUpdateAnnotation(id, {
        ...anchor,
        anchorStatus: 'anchored',
      });
      sel.removeAllRanges();
      showToast('Annotation reattached');
    },
    [handleUpdateAnnotation, showToast],
  );

  // Selection detection & click-on-highlight handler on host document
  useEffect(() => {
    const updateSelectionToolbar = () => {
      if (!enabledOnSite) {
        setToolbarPos(null);
        return;
      }
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setToolbarPos(null);
        activeRangeRef.current = null;
        return;
      }
      const text = sel.toString().trim();
      if (!text) {
        setToolbarPos(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (
        isIgnoredNode(range.startContainer) ||
        isIgnoredNode(range.endContainer) ||
        isEditableElement(range.startContainer)
      ) {
        setToolbarPos(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setToolbarPos(null);
        return;
      }

      const top = Math.max(12, rect.top - 48);
      const left = Math.min(window.innerWidth - 190, Math.max(190, rect.left + rect.width / 2));

      // Check if selection overlaps an existing highlight
      const startIds = getAnnotationIdsFromElement(
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement,
      );
      const endIds = getAnnotationIdsFromElement(
        range.endContainer.nodeType === Node.ELEMENT_NODE
          ? range.endContainer
          : range.endContainer.parentElement,
      );
      const uniqueIds = Array.from(new Set([...startIds, ...endIds]));

      activeRangeRef.current = range.cloneRange();
      setOverlappingIds(uniqueIds);
      setCopiedState(null);
      setToolbarPos({ top, left });
    };

    const onMouseUp = (e: MouseEvent) => {
      // Ignore clicks inside our shadow host
      if ((e.target as HTMLElement)?.id === 'margin-shadow-host') return;
      window.setTimeout(updateSelectionToolbar, 10);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.shiftKey || e.key.startsWith('Arrow')) {
        window.setTimeout(updateSelectionToolbar, 10);
      }
    };

    const onDocClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.id === 'margin-shadow-host') return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;

      const ids = getAnnotationIdsFromElement(e.target);
      if (ids.length > 0) {
        const chosenId = ids[ids.length - 1];
        setSidebarOpen(true);
        setSelectedAnnotationId(chosenId);
        emphasizeHighlightInDom(document, chosenId);
        window.setTimeout(() => emphasizeHighlightInDom(document, null), 1200);
      } else {
        setToolbarPos(null);
      }
    };

    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('click', onDocClick);
    return () => {
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('click', onDocClick);
    };
  }, [enabledOnSite]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolbarPos(null);
        if (readingMode) setReadingMode(false);
        return;
      }
      if (isEditableElement(document.activeElement)) return;

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === 's') {
          e.preventDefault();
          setSidebarOpen((v) => !v);
        } else if (k === 'r') {
          e.preventDefault();
          setReadingMode((prev) => {
            if (!prev) {
              const { cleanHtml } = extractCleanReadingHtml(document.documentElement.outerHTML);
              setReadingHtml(cleanHtml);
            }
            return !prev;
          });
        } else if ((k === 'h' || k === 'n' || k === 'b') && activeRangeRef.current && enabledOnSite) {
          e.preventDefault();
          if (k === 'h') createAnnotationFromRange(activeRangeRef.current, 'yellow', 'highlight');
          if (k === 'n')
            createAnnotationFromRange(activeRangeRef.current, 'yellow', 'highlight', {
              openNote: true,
            });
          if (k === 'b') createAnnotationFromRange(activeRangeRef.current, 'purple', 'bookmark');
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.altKey) {
        if (e.shiftKey && redoStack.length > 0) {
          e.preventDefault();
          handleRedo();
        } else if (!e.shiftKey && undoStack.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    enabledOnSite,
    readingMode,
    undoStack.length,
    redoStack.length,
    createAnnotationFromRange,
    handleUndo,
    handleRedo,
  ]);

  // Commands from Extension Popup / Background
  useEffect(() => {
    const listener = (
      msg: ContentScriptCommand,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (res: unknown) => void,
    ) => {
      if (!msg || typeof msg !== 'object') return false;
      if (msg.type === 'TOGGLE_SIDEBAR') {
        setSidebarOpen((prev) => (typeof msg.open === 'boolean' ? msg.open : !prev));
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'TOGGLE_READING_MODE') {
        setReadingMode((prev) => {
          if (!prev) {
            const { cleanHtml } = extractCleanReadingHtml(document.documentElement.outerHTML);
            setReadingHtml(cleanHtml);
          }
          return !prev;
        });
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'SAVE_CURRENT_PAGE') {
        const clone = document.documentElement.cloneNode(true) as HTMLElement;
        clone.querySelector('#margin-shadow-host')?.remove();
        clone.querySelector('#margin-highlight-styles')?.remove();
        sendToBackground<PageStateData>({
          type: 'UPSERT_WEBPAGE',
          payload: {
            url: window.location.href,
            title: document.title || window.location.hostname,
            favicon: getFaviconUrl(),
            htmlContent: '<!doctype html>\n' + clone.outerHTML,
            textContent: (document.body?.innerText || '').slice(0, 300_000),
            saveSnapshot: true,
          },
        })
          .then((data) => {
            setCurrentDoc(data.document);
            setAnnotations(data.annotations);
            showToast('Webpage saved to Margin library');
            sendResponse({ ok: true, document: data.document });
          })
          .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
      }
      if (msg.type === 'SCROLL_TO_ANNOTATION') {
        setSidebarOpen(true);
        setSelectedAnnotationId(msg.annotationId);
        scrollToHighlightInDom(document, msg.annotationId);
        sendResponse({ ok: true });
        return false;
      }
      if (msg.type === 'REFRESH_PAGE_DATA') {
        loadPageState().then(() => sendResponse({ ok: true }));
        return true;
      }
      if (msg.type === 'GET_LIVE_PAGE_INFO') {
        sendResponse({
          ok: true,
          title: document.title,
          url: window.location.href,
          highlightCount: annotationsRef.current.filter(
            (a) => a.type === 'highlight' || a.type === 'underline' || a.type === 'strikethrough',
          ).length,
          noteCount: annotationsRef.current.filter(
            (a) => a.type === 'document_note' || a.note.trim().length > 0,
          ).length,
        });
        return false;
      }
      return false;
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [loadPageState, showToast]);

  // Sidebar resize & floating button vertical drag listeners
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (resizingSidebarRef.current) {
        const nextWidth = Math.min(560, Math.max(300, window.innerWidth - e.clientX));
        setSidebarWidth(nextWidth);
      } else if (draggingFabRef.current) {
        const pct = Math.min(88, Math.max(10, (e.clientY / window.innerHeight) * 100));
        setFabY(pct);
      }
    };
    const onMouseUp = () => {
      if (resizingSidebarRef.current) {
        resizingSidebarRef.current = false;
        updatePreferences({ sidebarWidth }).catch(() => {});
      }
      if (draggingFabRef.current) {
        draggingFabRef.current = false;
        updatePreferences({ floatingButtonY: Math.round(fabY) }).catch(() => {});
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [sidebarWidth, fabY]);

  const handleCopyText = async () => {
    const text = activeRangeRef.current?.toString() || '';
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedState('text');
    showToast('Copied text');
  };

  const handleCopyWithUrl = async () => {
    const text = activeRangeRef.current?.toString() || '';
    if (!text) return;
    await navigator.clipboard.writeText(`"${text}"\n— ${document.title}\n${window.location.href}`);
    setCopiedState('url');
    showToast('Copied with source URL');
  };

  const handleRemoveFormatting = async () => {
    for (const id of overlappingIds) {
      await handleDeleteAnnotation(id, true);
    }
    setToolbarPos(null);
    window.getSelection()?.removeAllRanges();
  };

  if (!enabledOnSite && !sidebarOpen && !readingMode) {
    return null;
  }

  return (
    <div data-margin-ui="true">
      {/* Contextual Selection Toolbar */}
      {enabledOnSite && toolbarPos && (
        <SelectionToolbar
          position={toolbarPos}
          colorLabels={prefs.colorLabels}
          hasOverlappingHighlight={overlappingIds.length > 0}
          copiedState={copiedState}
          onHighlight={(color, type = 'highlight', opts) => {
            if (activeRangeRef.current) {
              createAnnotationFromRange(activeRangeRef.current, color, type, opts);
            }
          }}
          onCopyText={handleCopyText}
          onCopyWithUrl={handleCopyWithUrl}
          onRemoveFormatting={handleRemoveFormatting}
        />
      )}

      {/* Configurable Floating Margin Button */}
      {enabledOnSite && prefs.showFloatingButton && !sidebarOpen && (
        <div
          style={{
            position: 'fixed',
            right: 0,
            top: `${fabY}%`,
            transform: 'translateY(-50%)',
            zIndex: 2147483640,
          }}
          className="flex items-center shadow-lg rounded-l-xl bg-white border border-r-0 border-[#E6E1D9] overflow-hidden"
        >
          {prefs.floatingButtonMinimized ? (
            <button
              type="button"
              onClick={() => updatePreferences({ floatingButtonMinimized: false })}
              title="Expand Margin button"
              className="px-1.5 py-3 text-[#0F766E] hover:bg-[#E6F4F1]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          ) : (
            <>
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  draggingFabRef.current = true;
                }}
                title="Drag to reposition"
                className="px-1 py-2.5 cursor-ns-resize text-[#8A9199] hover:text-[#1F2428] bg-[#FAF8F5]"
              >
                <GripVertical className="w-3 h-3" />
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                title="Open Margin Sidebar (Alt+S)"
                className="flex items-center gap-1.5 px-2.5 py-2 text-[12px] font-medium text-[#1F2428] hover:bg-[#E6F4F1] hover:text-[#0F766E] transition-colors"
              >
                <Highlighter className="w-3.5 h-3.5 text-[#0F766E]" />
                {annotations.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#0F766E] text-white text-[10.5px] font-semibold">
                    {annotations.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => updatePreferences({ floatingButtonMinimized: true })}
                title="Minimise Margin button"
                className="px-1 py-2.5 text-[#8A9199] hover:text-[#1F2428] hover:bg-[#F4F1EC]"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      )}

      {/* Collapsible & Resizable Right-Hand Annotation Sidebar */}
      {sidebarOpen && (
        <aside
          data-margin-sidebar="true"
          style={{
            position: 'fixed',
            top: 0,
            right: 0,
            width: `${sidebarWidth}px`,
            height: '100vh',
            zIndex: 2147483644,
          }}
          className="flex shadow-2xl border-l border-[#E6E1D9] bg-[#FAF8F5]"
        >
          {/* Resize handle */}
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              resizingSidebarRef.current = true;
            }}
            title="Drag to resize sidebar"
            className="w-1.5 cursor-ew-resize hover:bg-[#0F766E]/30 transition-colors shrink-0"
          />
          <div className="flex-1 min-w-0 h-full">
            <AnnotationSidebar
              title={document.title || window.location.hostname}
              annotations={annotations}
              selectedAnnotationId={selectedAnnotationId}
              colorLabels={prefs.colorLabels}
              annotationsHidden={annotationsHidden}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onToggleHidden={() => setAnnotationsHidden((v) => !v)}
              onClose={() => setSidebarOpen(false)}
              onSelectAnnotation={(id) => {
                setSelectedAnnotationId(id);
                scrollToHighlightInDom(document, id);
              }}
              onHoverAnnotation={(id) => emphasizeHighlightInDom(document, id)}
              onUpdateAnnotation={handleUpdateAnnotation}
              onDeleteAnnotation={(id) => handleDeleteAnnotation(id, true)}
              onCreateDocumentNote={handleCreateDocumentNote}
              onReattachAnnotation={handleReattachAnnotation}
            />
          </div>
        </aside>
      )}

      {/* Clean Reading Mode Overlay for Webpages */}
      {readingMode && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 2147483642 }}
          className="bg-[#FAF8F5] text-[#1F2428] overflow-y-auto"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-3 bg-white/95 backdrop-blur border-b border-[#E6E1D9]">
            <div className="flex items-center gap-2 text-[#0F766E] font-semibold text-sm">
              <BookOpen className="w-4 h-4" />
              <span>Margin Reading Mode</span>
            </div>
            <button
              type="button"
              onClick={() => setReadingMode(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#F4F1EC] hover:bg-[#E6E1D9] text-[#1F2428]"
            >
              <X className="w-3.5 h-3.5" /> Exit Reading Mode
            </button>
          </div>
          <article className="max-w-[740px] mx-auto px-6 py-10">
            <h1 className="text-3xl font-bold tracking-tight text-[#1F2428] mb-2">
              {document.title}
            </h1>
            <p className="text-xs text-[#5F666D] mb-8">{window.location.href}</p>
            <div
              className="margin-reading-prose text-[18px] leading-[1.78] text-[#1F2428]"
              dangerouslySetInnerHTML={{ __html: readingHtml }}
            />
          </article>
        </div>
      )}

      {/* Subtle Toast Notification */}
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 2147483646,
          }}
          className="px-3.5 py-2 rounded-lg bg-[#1F2428] text-white text-[12.5px] font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
};
