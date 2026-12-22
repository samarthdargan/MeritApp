import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Download,
  ExternalLink,
  List,
  PanelRightClose,
  PanelRightOpen,
  Search,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { AnnotationSidebar } from '../components/AnnotationSidebar';
import { SelectionToolbar, type ToolbarPosition } from '../components/SelectionToolbar';
import { buildAnnotatedHtmlExport, triggerFileDownload } from '../core/exporter/annotatedHtmlExporter';
import { repository } from '../db/repository';
import { DEFAULT_PREFERENCES } from '../shared/constants';
import { getPreferences, updatePreferences } from '../shared/preferences';
import type {
  Annotation,
  AnnotationAnchor,
  AnnotationType,
  DocumentResource,
  DocumentSnapshot,
  HighlightColor,
  MarginDocument,
  MarginPreferences,
  TocHeading,
} from '../shared/types';
import type { ParentToSandboxMessage, SandboxToParentMessage } from './sandboxProtocol';

interface UndoEntry {
  kind: 'create' | 'delete';
  annotation: Annotation;
}

export const ReaderApp: React.FC = () => {
  const params = new URLSearchParams(window.location.search);
  const docId = params.get('docId') || '';
  const initialAnnotationId = params.get('annotationId');

  const [doc, setDoc] = useState<MarginDocument | null>(null);
  const [snapshot, setSnapshot] = useState<DocumentSnapshot | null>(null);
  const [resources, setResources] = useState<DocumentResource[]>([]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [prefs, setPrefs] = useState<MarginPreferences>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<'original' | 'clean'>('original');
  const [interactiveMode, setInteractiveMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(380);
  const [tocOpen, setTocOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [headings, setHeadings] = useState<TocHeading[]>([]);
  const [missingResources, setMissingResources] = useState<string[]>([]);
  const [readingProgress, setReadingProgress] = useState(0);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(
    initialAnnotationId,
  );
  const [annotationsHidden, setAnnotationsHidden] = useState(false);

  // Selection toolbar inside Reader
  const [toolbarPos, setToolbarPos] = useState<ToolbarPosition | null>(null);
  const [pendingAnchor, setPendingAnchor] = useState<AnnotationAnchor | null>(null);
  const [overlappingIds, setOverlappingIds] = useState<string[]>([]);
  const [copiedState, setCopiedState] = useState<'text' | 'url' | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const sandboxReadyRef = useRef(false);
  const resizingRef = useRef(false);
  const annotationsRef = useRef<Annotation[]>([]);
  annotationsRef.current = annotations;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 2600);
  }, []);

  const postToSandbox = useCallback((msg: ParentToSandboxMessage) => {
    iframeRef.current?.contentWindow?.postMessage(msg, '*');
  }, []);

  // Load document, snapshot, resources, annotations & preferences
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [loadedPrefs, loadedDoc] = await Promise.all([
          getPreferences(),
          docId ? repository.getDocument(docId) : Promise.resolve(undefined),
        ]);
        if (!active) return;
        setPrefs(loadedPrefs);
        setSidebarWidth(loadedPrefs.sidebarWidth);

        if (!loadedDoc) {
          setError('Document not found in Margin library.');
          setLoading(false);
          return;
        }

        const [snap, resList, anns] = await Promise.all([
          repository.getLatestSnapshot(loadedDoc.id),
          repository.getDocumentResources(loadedDoc.id),
          repository.getAnnotationsForDocument(loadedDoc.id),
        ]);
        if (!active) return;

        await repository.updateDocument(loadedDoc.id, { lastOpenedAt: Date.now() });
        document.title = `${loadedDoc.title} — Margin Reader`;

        setDoc(loadedDoc);
        setSnapshot(snap ?? null);
        setResources(resList);
        setAnnotations(anns);
        setInteractiveMode(loadedDoc.interactiveMode);
        setReadingProgress(loadedDoc.readingProgress);
        setLoading(false);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load document.');
        setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [docId]);

  const sendDocumentToSandbox = useCallback(() => {
    if (!sandboxReadyRef.current || !doc || !snapshot) return;
    postToSandbox({
      type: 'LOAD_DOCUMENT',
      html: snapshot.htmlContent,
      viewMode,
      interactiveMode,
      readingPrefs: prefs.readingPrefs,
      annotations: annotationsRef.current,
      resources: resources.map((r) => ({ path: r.path, mimeType: r.mimeType, data: r.data })),
      initialScrollY: doc.scrollPosition,
      annotationsHidden,
    });
  }, [doc, snapshot, viewMode, interactiveMode, prefs.readingPrefs, resources, annotationsHidden, postToSandbox]);

  useEffect(() => {
    sendDocumentToSandbox();
  }, [sendDocumentToSandbox]);

  // Listen for sandbox bridge messages
  useEffect(() => {
    const onMessage = async (event: MessageEvent<SandboxToParentMessage>) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      switch (msg.type) {
        case 'SANDBOX_READY': {
          sandboxReadyRef.current = true;
          sendDocumentToSandbox();
          break;
        }
        case 'DOCUMENT_LOADED': {
          setHeadings(msg.headings);
          setMissingResources(msg.missingResources);
          if (msg.unmatchedIds.length > 0) {
            setAnnotations((prev) =>
              prev.map((a) =>
                msg.unmatchedIds.includes(a.id) ? { ...a, anchorStatus: 'unmatched' } : a,
              ),
            );
          }
          if (initialAnnotationId) {
            window.setTimeout(() => {
              postToSandbox({ type: 'SCROLL_TO_ANNOTATION', id: initialAnnotationId });
            }, 250);
          }
          break;
        }
        case 'SELECTION_CHANGED': {
          if (!msg.hasSelection || !msg.anchor || !msg.rect || !iframeRef.current) {
            setToolbarPos(null);
            setPendingAnchor(null);
            setOverlappingIds([]);
            return;
          }
          const frameRect = iframeRef.current.getBoundingClientRect();
          const top = Math.max(60, frameRect.top + msg.rect.top - 48);
          const left = Math.min(
            frameRect.right - 180,
            Math.max(frameRect.left + 180, frameRect.left + msg.rect.left + msg.rect.width / 2),
          );
          setPendingAnchor(msg.anchor);
          setOverlappingIds(msg.overlappingIds);
          setCopiedState(null);
          setToolbarPos({ top, left });
          break;
        }
        case 'HIGHLIGHT_CLICKED': {
          setSidebarOpen(true);
          setSelectedAnnotationId(msg.annotationId);
          break;
        }
        case 'SCROLL_UPDATE': {
          setReadingProgress(msg.progress);
          if (doc) {
            repository
              .updateDocument(doc.id, {
                scrollPosition: msg.scrollY,
                readingProgress: msg.progress,
                status: msg.progress >= 95 ? 'completed' : doc.status === 'to_read' ? 'reading' : doc.status,
              })
              .catch(() => {});
          }
          break;
        }
        case 'RESOURCE_ERROR': {
          setMissingResources((prev) =>
            prev.includes(msg.src) ? prev : [...prev, msg.src],
          );
          break;
        }
        case 'REATTACH_RESULT': {
          if (!msg.anchor) {
            showToast('Select the replacement passage inside the document first, then click Reattach.');
            return;
          }
          const updated = await repository.updateAnnotation(msg.annotationId, {
            ...msg.anchor,
            anchorStatus: 'anchored',
          });
          if (updated) {
            setAnnotations((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
            postToSandbox({ type: 'RESTORE_ANNOTATIONS', annotations: [updated] });
            showToast('Annotation reattached');
          }
          break;
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [doc, initialAnnotationId, postToSandbox, sendDocumentToSandbox, showToast]);

  // Sidebar resize handler
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingRef.current) return;
      setSidebarWidth(Math.min(560, Math.max(300, window.innerWidth - e.clientX)));
    };
    const onUp = () => {
      if (resizingRef.current) {
        resizingRef.current = false;
        updatePreferences({ sidebarWidth }).catch(() => {});
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [sidebarWidth]);

  const handleCreateHighlight = async (
    color: HighlightColor,
    type: AnnotationType = 'highlight',
    options?: { openNote?: boolean; needsRevision?: boolean },
  ) => {
    if (!doc || !pendingAnchor) return;
    const ann = await repository.createAnnotation({
      documentId: doc.id,
      type,
      color,
      anchor: pendingAnchor,
      needsRevision: options?.needsRevision ?? false,
      isDoubt: color === 'pink',
    });
    const nextAnns = await repository.getAnnotationsForDocument(doc.id);
    setAnnotations(nextAnns);
    postToSandbox({ type: 'APPLY_SELECTION_ANNOTATION', annotation: ann });
    setUndoStack((prev) => [...prev.slice(-24), { kind: 'create', annotation: ann }]);
    setRedoStack([]);
    setToolbarPos(null);
    setPendingAnchor(null);

    if (options?.openNote) {
      setSidebarOpen(true);
      setSelectedAnnotationId(ann.id);
    } else {
      showToast(type === 'bookmark' ? 'Passage bookmarked' : 'Highlight saved');
    }
  };

  const handleUpdateAnnotation = async (id: string, patch: Partial<Annotation>) => {
    const updated = await repository.updateAnnotation(id, patch);
    if (!updated) return;
    setAnnotations((prev) => prev.map((a) => (a.id === id ? updated : a)));
    if (patch.color || patch.type) {
      postToSandbox({
        type: 'UPDATE_ANNOTATION_STYLE',
        id,
        color: updated.color,
        annotationType: updated.type,
      });
    }
  };

  const handleDeleteAnnotation = async (id: string, recordUndo = true) => {
    const target = annotations.find((a) => a.id === id);
    await repository.deleteAnnotation(id);
    setAnnotations((prev) => prev.filter((a) => a.id !== id));
    postToSandbox({ type: 'REMOVE_ANNOTATION', id });
    if (selectedAnnotationId === id) setSelectedAnnotationId(null);
    if (recordUndo && target) {
      setUndoStack((prev) => [...prev.slice(-24), { kind: 'delete', annotation: target }]);
      setRedoStack([]);
    }
    showToast('Annotation removed');
  };

  const handleUndo = async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last || !doc) return;
    setUndoStack((p) => p.slice(0, -1));
    setRedoStack((p) => [...p, last]);
    if (last.kind === 'create') {
      await handleDeleteAnnotation(last.annotation.id, false);
    } else {
      const restored = await repository.restoreAnnotation(last.annotation.id);
      if (restored) {
        const nextAnns = await repository.getAnnotationsForDocument(doc.id);
        setAnnotations(nextAnns);
        postToSandbox({ type: 'RESTORE_ANNOTATIONS', annotations: [restored] });
      }
    }
  };

  const handleRedo = async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last || !doc) return;
    setRedoStack((p) => p.slice(0, -1));
    setUndoStack((p) => [...p, last]);
    if (last.kind === 'create') {
      const restored = await repository.restoreAnnotation(last.annotation.id);
      if (restored) {
        const nextAnns = await repository.getAnnotationsForDocument(doc.id);
        setAnnotations(nextAnns);
        postToSandbox({ type: 'RESTORE_ANNOTATIONS', annotations: [restored] });
      }
    } else {
      await handleDeleteAnnotation(last.annotation.id, false);
    }
  };

  const handleCreateDocumentNote = async (noteText: string) => {
    if (!doc) return;
    const ann = await repository.createAnnotation({
      documentId: doc.id,
      type: 'document_note',
      color: 'yellow',
      note: noteText,
    });
    const nextAnns = await repository.getAnnotationsForDocument(doc.id);
    setAnnotations(nextAnns);
    setSelectedAnnotationId(ann.id);
    showToast('Document note saved');
  };

  const handleToggleInteractiveMode = async () => {
    if (!doc) return;
    const next = !interactiveMode;
    setInteractiveMode(next);
    await repository.updateDocument(doc.id, { interactiveMode: next });
    showToast(
      next
        ? 'Interactive Mode enabled (isolated sandbox — no access to Margin data)'
        : 'Safe Mode restored (document scripts disabled)',
    );
  };

  const handleExportAnnotatedHtml = () => {
    if (!doc || !snapshot) return;
    const html = buildAnnotatedHtmlExport({
      document: doc,
      htmlContent: snapshot.htmlContent,
      annotations,
      resources,
      colorLabels: prefs.colorLabels,
    });
    const safeName = doc.title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'margin-document';
    triggerFileDownload(`${safeName}-annotated.html`, html);
    showToast('Exported annotated HTML');
  };

  const updateReadingPref = async (patch: Partial<MarginPreferences['readingPrefs']>) => {
    const next = await updatePreferences({
      readingPrefs: { ...prefs.readingPrefs, ...patch },
    });
    setPrefs(next);
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#FAF8F5] text-[#5F666D] text-sm">
        Loading document…
      </div>
    );
  }

  if (error || !doc || !snapshot) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-[#FAF8F5] px-6 text-center">
        <BookOpen className="w-10 h-10 text-[#0F766E] mb-3" />
        <h1 className="text-lg font-semibold text-[#1F2428]">{error || 'Document unavailable'}</h1>
        <p className="text-sm text-[#5F666D] mt-1 max-w-md">
          This document does not have a saved local HTML snapshot yet. Open it from the Dashboard or save a webpage copy first.
        </p>
        <a
          href="dashboard.html"
          className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </a>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-[#FAF8F5] overflow-hidden">
      {/* Reading progress bar */}
      <div className="h-0.5 bg-[#E6E1D9] w-full shrink-0">
        <div
          className="h-full bg-[#0F766E] transition-all duration-200"
          style={{ width: `${readingProgress}%` }}
        />
      </div>

      {/* Top Reader Toolbar */}
      <header className="h-13 px-4 py-2 bg-white border-b border-[#E6E1D9] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <a
            href="dashboard.html"
            title="Back to Knowledge Dashboard"
            className="p-1.5 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D] hover:text-[#1F2428]"
          >
            <ArrowLeft className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            title="Table of contents"
            className={`p-1.5 rounded-lg hover:bg-[#F4F1EC] ${
              tocOpen ? 'bg-[#E6F4F1] text-[#0F766E]' : 'text-[#5F666D]'
            }`}
          >
            <List className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-[14px] font-semibold text-[#1F2428] truncate">{doc.title}</h1>
            <div className="flex items-center gap-2 text-[11px] text-[#5F666D]">
              <span>{doc.domain}</span>
              <span>·</span>
              <span>{doc.estimatedReadMinutes} min read</span>
              <span>·</span>
              <span>{readingProgress}%</span>
            </div>
          </div>
        </div>

        {/* Center View Mode & Sandbox Security Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-[#E6E1D9] p-0.5 bg-[#FAF8F5]">
            <button
              type="button"
              onClick={() => setViewMode('original')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'original'
                  ? 'bg-white text-[#1F2428] shadow-sm'
                  : 'text-[#5F666D] hover:text-[#1F2428]'
              }`}
            >
              Original View
            </button>
            <button
              type="button"
              onClick={() => setViewMode('clean')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                viewMode === 'clean'
                  ? 'bg-white text-[#1F2428] shadow-sm'
                  : 'text-[#5F666D] hover:text-[#1F2428]'
              }`}
            >
              Clean Reading
            </button>
          </div>

          {viewMode === 'original' && (
            <button
              type="button"
              onClick={handleToggleInteractiveMode}
              data-testid="toggle-interactive-mode"
              title={
                interactiveMode
                  ? 'Interactive Mode active: embedded educational widgets can run inside an isolated sandbox'
                  : 'Safe Mode active: untrusted scripts are disabled. Click to enable Interactive Mode for widgets.'
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                interactiveMode
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-[#E6F4F1] border-[#0F766E]/25 text-[#0F766E] hover:bg-[#D5ECE7]'
              }`}
            >
              {interactiveMode ? (
                <>
                  <Sparkles className="w-3.5 h-3.5" /> Interactive Mode
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5" /> Safe Mode
                </>
              )}
            </button>
          )}

          {viewMode === 'clean' && (
            <button
              type="button"
              onClick={() => setPrefsOpen((v) => !v)}
              title="Reading typography settings"
              className={`p-1.5 rounded-lg border border-[#E6E1D9] ${
                prefsOpen ? 'bg-[#E6F4F1] text-[#0F766E]' : 'bg-white text-[#5F666D] hover:text-[#1F2428]'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {doc.type === 'webpage' && (
            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open original webpage"
              className="p-1.5 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D] hover:text-[#1F2428]"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
          <a
            href="dashboard.html?search=1"
            title="Universal search (Dashboard)"
            className="p-1.5 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D] hover:text-[#1F2428]"
          >
            <Search className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={handleExportAnnotatedHtml}
            data-testid="export-html-btn"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#115E59]"
          >
            <Download className="w-3.5 h-3.5" /> Export HTML
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className="p-1.5 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D] hover:text-[#1F2428]"
          >
            {sidebarOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Clean Reading preferences strip */}
      {viewMode === 'clean' && prefsOpen && (
        <div className="px-4 py-2.5 bg-[#FAF8F5] border-b border-[#E6E1D9] flex items-center gap-6 flex-wrap text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[#5F666D]">Theme:</span>
            {(['light', 'sepia', 'dark'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => updateReadingPref({ theme: t })}
                className={`px-2 py-0.5 rounded capitalize border ${
                  prefs.readingPrefs.theme === t
                    ? 'border-[#0F766E] bg-[#E6F4F1] text-[#0F766E] font-medium'
                    : 'border-[#E6E1D9] bg-white text-[#5F666D]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2">
            <span className="text-[#5F666D]">Font {prefs.readingPrefs.fontSize}px</span>
            <input
              type="range"
              min={14}
              max={24}
              value={prefs.readingPrefs.fontSize}
              onChange={(e) => updateReadingPref({ fontSize: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-[#5F666D]">Width {prefs.readingPrefs.contentWidth}px</span>
            <input
              type="range"
              min={600}
              max={960}
              step={20}
              value={prefs.readingPrefs.contentWidth}
              onChange={(e) => updateReadingPref({ contentWidth: Number(e.target.value) })}
            />
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={prefs.readingPrefs.hideImages}
              onChange={(e) => updateReadingPref({ hideImages: e.target.checked })}
            />
            <span className="text-[#5F666D]">Hide images</span>
          </label>
        </div>
      )}

      {/* Missing Resources Diagnostic Banner */}
      {missingResources.length > 0 && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2 truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
            <span className="truncate">
              Some linked resources were not included in the imported file:{' '}
              <strong>{missingResources.slice(0, 3).join(', ')}</strong>
              {missingResources.length > 3 ? ` (+${missingResources.length - 3} more)` : ''}. Import as a ZIP or include the resource folder to render them.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMissingResources([])}
            className="text-amber-700 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Interactive Mode security notice */}
      {viewMode === 'original' && interactiveMode && (
        <div className="px-4 py-1 bg-[#FAF8F5] border-b border-[#E6E1D9] flex items-center gap-2 text-[11px] text-[#5F666D]">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span>
            Interactive Mode runs embedded widgets in an isolated opaque-origin sandbox with no access to Chrome extension APIs or your Margin library.
          </span>
        </div>
      )}

      {/* Main Content Area: Optional TOC + Sandboxed Document Frame + Resizable Sidebar */}
      <div className="flex-1 flex min-h-0 relative">
        {tocOpen && (
          <aside className="w-64 border-r border-[#E6E1D9] bg-white overflow-y-auto p-3 shrink-0">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#5F666D] mb-2">
              Contents
            </div>
            {headings.length === 0 ? (
              <p className="text-xs text-[#8A9199]">No headings detected in this document.</p>
            ) : (
              <nav className="space-y-1">
                {headings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => postToSandbox({ type: 'SCROLL_TO_HEADING', headingId: h.id })}
                    style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
                    className="w-full text-left py-1 pr-2 rounded text-[12.5px] text-[#1F2428] hover:bg-[#E6F4F1] hover:text-[#0F766E] truncate block"
                  >
                    {h.text}
                  </button>
                ))}
              </nav>
            )}
          </aside>
        )}

        {/* Sandboxed Document Viewport */}
        <div className="flex-1 min-w-0 h-full bg-white relative">
          <iframe
            ref={iframeRef}
            src="sandbox-viewer.html"
            title={doc.title}
            className="w-full h-full border-0 block"
          />
        </div>

        {/* Right Annotation Sidebar */}
        {sidebarOpen && (
          <div
            style={{ width: `${sidebarWidth}px` }}
            className="flex shrink-0 border-l border-[#E6E1D9] bg-[#FAF8F5] h-full"
          >
            <div
              onMouseDown={(e) => {
                e.preventDefault();
                resizingRef.current = true;
              }}
              className="w-1.5 cursor-ew-resize hover:bg-[#0F766E]/30 transition-colors shrink-0"
            />
            <div className="flex-1 min-w-0 h-full">
              <AnnotationSidebar
                title={doc.title}
                annotations={annotations}
                selectedAnnotationId={selectedAnnotationId}
                colorLabels={prefs.colorLabels}
                annotationsHidden={annotationsHidden}
                canUndo={undoStack.length > 0}
                canRedo={redoStack.length > 0}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onToggleHidden={() => {
                  const next = !annotationsHidden;
                  setAnnotationsHidden(next);
                  postToSandbox({ type: 'SET_ANNOTATIONS_HIDDEN', hidden: next });
                }}
                onClose={() => setSidebarOpen(false)}
                onSelectAnnotation={(id) => {
                  setSelectedAnnotationId(id);
                  postToSandbox({ type: 'SCROLL_TO_ANNOTATION', id });
                }}
                onHoverAnnotation={(id) => postToSandbox({ type: 'EMPHASIZE_ANNOTATION', id })}
                onUpdateAnnotation={handleUpdateAnnotation}
                onDeleteAnnotation={(id) => handleDeleteAnnotation(id, true)}
                onCreateDocumentNote={handleCreateDocumentNote}
                onReattachAnnotation={(id) =>
                  postToSandbox({ type: 'REQUEST_REATTACH_SELECTION', annotationId: id })
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* Floating Selection Toolbar */}
      {toolbarPos && pendingAnchor && (
        <SelectionToolbar
          position={toolbarPos}
          colorLabels={prefs.colorLabels}
          hasOverlappingHighlight={overlappingIds.length > 0}
          copiedState={copiedState}
          onHighlight={handleCreateHighlight}
          onCopyText={async () => {
            await navigator.clipboard.writeText(pendingAnchor.exactText);
            setCopiedState('text');
            showToast('Copied text');
          }}
          onCopyWithUrl={async () => {
            await navigator.clipboard.writeText(`"${pendingAnchor.exactText}"\n— ${doc.title}`);
            setCopiedState('url');
            showToast('Copied with citation');
          }}
          onRemoveFormatting={async () => {
            for (const id of overlappingIds) {
              await handleDeleteAnnotation(id, true);
            }
            setToolbarPos(null);
            postToSandbox({ type: 'CLEAR_SELECTION' });
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg bg-[#1F2428] text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
