import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bookmark,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  Folder,
  FolderPlus,
  Globe,
  HelpCircle,
  Highlighter,
  Home,
  LayoutGrid,
  List as ListIcon,
  Pencil,
  RotateCcw,
  Search,
  Settings,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { SearchModal } from '../components/SearchModal';
import { buildAnnotatedHtmlExport, triggerFileDownload } from '../core/exporter/annotatedHtmlExporter';
import { importFilesList } from '../core/importer/htmlImporter';
import type { SearchResultItem } from '../core/search/searchEngine';
import { repository } from '../db/repository';
import { DEFAULT_PREFERENCES, HIGHLIGHT_COLORS, HIGHLIGHT_COLOR_MAP, STATUS_LABELS } from '../shared/constants';
import { getPreferences, updatePreferences } from '../shared/preferences';
import type {
  Annotation,
  DocumentStatus,
  DocumentWithCounts,
  HighlightColor,
  MarginPreferences,
  Notebook,
} from '../shared/types';
import { formatRelativeDate } from '../shared/url';

type NavSection =
  | 'home'
  | 'documents'
  | 'recent'
  | 'highlights'
  | 'notes'
  | 'bookmarks'
  | 'revision'
  | 'doubts'
  | 'notebooks'
  | 'trash'
  | 'settings';

export const DashboardApp: React.FC = () => {
  const initialParams = new URLSearchParams(window.location.search);
  const initialTab = (initialParams.get('tab') as NavSection | null) || 'home';

  const [section, setSection] = useState<NavSection>(initialTab);
  const [documents, setDocuments] = useState<DocumentWithCounts[]>([]);
  const [trashedDocs, setTrashedDocs] = useState<DocumentWithCounts[]>([]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [snapshotTexts, setSnapshotTexts] = useState<Map<string, string>>(new Map());
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [prefs, setPrefs] = useState<MarginPreferences>(DEFAULT_PREFERENCES);
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'recent' | 'created' | 'title'>('recent');
  const [statusFilter, setStatusFilter] = useState<DocumentStatus | 'all'>('all');
  const [searchOpen, setSearchOpen] = useState(initialParams.get('search') === '1');
  const [importModalOpen, setImportModalOpen] = useState(initialParams.get('import') === '1');
  const [isDragging, setIsDragging] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [newNotebookName, setNewNotebookName] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((p) => (p === msg ? null : p)), 2800);
  }, []);

  const refreshData = useCallback(async () => {
    const [activeDocs, deletedDocs, allAnns, allNotebooks, loadedPrefs] = await Promise.all([
      repository.listDocuments(),
      repository.listDocuments({ onlyDeleted: true }),
      repository.listAllAnnotations(),
      repository.listNotebooks(),
      getPreferences(),
    ]);

    const textMap = new Map<string, string>();
    await Promise.all(
      activeDocs.map(async (d) => {
        const snap = await repository.getLatestSnapshot(d.id);
        if (snap?.textContent) textMap.set(d.id, snap.textContent);
      }),
    );

    setDocuments(activeDocs);
    setTrashedDocs(deletedDocs);
    setAnnotations(allAnns);
    setSnapshotTexts(textMap);
    setNotebooks(allNotebooks);
    setPrefs(loadedPrefs);
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Global Ctrl/Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const docById = useMemo(() => {
    const m = new Map<string, DocumentWithCounts>();
    for (const d of documents) m.set(d.id, d);
    return m;
  }, [documents]);

  const stats = useMemo(() => {
    const totalHighlights = annotations.filter(
      (a) => a.type === 'highlight' || a.type === 'underline' || a.type === 'strikethrough',
    ).length;
    const totalNotes = annotations.filter(
      (a) => a.type === 'document_note' || a.note.trim().length > 0,
    ).length;
    const totalRevision = annotations.filter((a) => a.needsRevision).length;
    const totalDoubts = annotations.filter((a) => a.isDoubt || a.color === 'pink').length;
    return {
      totalDocuments: documents.length,
      totalHighlights,
      totalNotes,
      totalRevision,
      totalDoubts,
    };
  }, [documents, annotations]);

  const handleImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setImporting(true);
    setImportError(null);
    try {
      const pkgs = await importFilesList(files);
      let firstCreatedId: string | null = null;
      for (const pkg of pkgs) {
        const created = await repository.createHtmlDocument({
          title: pkg.title,
          sourceFilename: pkg.sourceFilename,
          htmlContent: pkg.htmlContent,
          textContent: pkg.textContent,
          resources: pkg.resources,
          notebookIds: selectedNotebookId ? [selectedNotebookId] : [],
        });
        if (!firstCreatedId) firstCreatedId = created.id;
      }
      await refreshData();
      setImportModalOpen(false);
      flash(`Imported ${pkgs.length} HTML document${pkgs.length === 1 ? '' : 's'}`);
      if (pkgs.length === 1 && firstCreatedId) {
        window.location.href = `reader.html?docId=${encodeURIComponent(firstCreatedId)}`;
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImporting(false);
    }
  };

  const openDocument = async (doc: DocumentWithCounts, annotationId?: string) => {
    const snap = await repository.getLatestSnapshot(doc.id);
    if (doc.type === 'html' || snap) {
      const q = new URLSearchParams({ docId: doc.id });
      if (annotationId) q.set('annotationId', annotationId);
      window.location.href = `reader.html?${q.toString()}`;
    } else {
      const targetUrl = annotationId
        ? `${doc.url}${doc.url.includes('?') ? '&' : '?'}margin_ann=${encodeURIComponent(annotationId)}`
        : doc.url;
      window.open(targetUrl, '_blank', 'noopener');
    }
  };

  const handleOpenSearchResult = async (item: SearchResultItem) => {
    const doc = docById.get(item.documentId);
    if (!doc) return;
    await openDocument(doc, item.annotationId);
  };

  const handleExportDocHtml = async (doc: DocumentWithCounts) => {
    const snap = await repository.getLatestSnapshot(doc.id);
    if (!snap) {
      flash('Save a copy of this webpage from the popup first to export annotated HTML.');
      return;
    }
    const [anns, resources] = await Promise.all([
      repository.getAnnotationsForDocument(doc.id),
      repository.getDocumentResources(doc.id),
    ]);
    const html = buildAnnotatedHtmlExport({
      document: doc,
      htmlContent: snap.htmlContent,
      annotations: anns,
      resources,
      colorLabels: prefs.colorLabels,
    });
    const safeName = doc.title.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'margin-doc';
    triggerFileDownload(`${safeName}-annotated.html`, html);
    flash('Exported annotated HTML');
  };

  const handleRenameSubmit = async (id: string) => {
    if (renameDraft.trim()) {
      await repository.updateDocument(id, { title: renameDraft.trim() });
      await refreshData();
      flash('Document renamed');
    }
    setRenamingId(null);
  };

  const handleCreateNotebook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNotebookName.trim()) return;
    await repository.createNotebook(newNotebookName.trim());
    setNewNotebookName('');
    await refreshData();
    flash('Notebook created');
  };

  const handleToggleDocNotebook = async (doc: DocumentWithCounts, notebookId: string) => {
    const nextIds = doc.notebookIds.includes(notebookId)
      ? doc.notebookIds.filter((id) => id !== notebookId)
      : [...doc.notebookIds, notebookId];
    await repository.updateDocument(doc.id, { notebookIds: nextIds });
    await refreshData();
  };

  const filteredDocuments = useMemo(() => {
    let list = [...documents];
    if (section === 'notebooks' && selectedNotebookId) {
      list = list.filter((d) => d.notebookIds.includes(selectedNotebookId));
    }
    if (statusFilter !== 'all') {
      list = list.filter((d) => d.status === statusFilter);
    }
    if (sortBy === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'created') {
      list.sort((a, b) => b.createdAt - a.createdAt);
    } else {
      list.sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
    }
    return list;
  }, [documents, section, selectedNotebookId, statusFilter, sortBy]);

  const filteredAnnotations = useMemo(() => {
    if (section === 'highlights') {
      return annotations.filter(
        (a) => a.type === 'highlight' || a.type === 'underline' || a.type === 'strikethrough',
      );
    }
    if (section === 'notes') {
      return annotations.filter((a) => a.type === 'document_note' || a.note.trim().length > 0);
    }
    if (section === 'bookmarks') {
      return annotations.filter((a) => a.type === 'bookmark');
    }
    if (section === 'revision') {
      return annotations.filter((a) => a.needsRevision);
    }
    if (section === 'doubts') {
      return annotations.filter((a) => a.isDoubt || a.color === 'pink');
    }
    return annotations;
  }, [annotations, section]);

  const searchDocumentsInput = useMemo(
    () => documents.map((doc) => ({ doc, textContent: snapshotTexts.get(doc.id) })),
    [documents, snapshotTexts],
  );

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'home', label: 'Home', icon: <Home className="w-4 h-4" /> },
    { id: 'documents', label: 'All Documents', icon: <FileText className="w-4 h-4" />, count: documents.length },
    { id: 'recent', label: 'Recently Opened', icon: <Clock className="w-4 h-4" /> },
    { id: 'highlights', label: 'Highlights', icon: <Highlighter className="w-4 h-4" />, count: stats.totalHighlights },
    { id: 'notes', label: 'All Notes', icon: <StickyNote className="w-4 h-4" />, count: stats.totalNotes },
    { id: 'bookmarks', label: 'Bookmarks', icon: <Bookmark className="w-4 h-4" /> },
    { id: 'revision', label: 'Revision', icon: <RotateCcw className="w-4 h-4" />, count: stats.totalRevision },
    { id: 'doubts', label: 'Doubts', icon: <HelpCircle className="w-4 h-4" />, count: stats.totalDoubts },
    { id: 'notebooks', label: 'Notebooks', icon: <Folder className="w-4 h-4" />, count: notebooks.length },
    { id: 'trash', label: 'Trash', icon: <Trash2 className="w-4 h-4" />, count: trashedDocs.length },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const renderDocumentCard = (doc: DocumentWithCounts) => (
    <div
      key={doc.id}
      data-testid="document-card"
      className={`rounded-xl bg-white border border-[#E6E1D9] hover:border-[#0F766E]/60 transition-all ${
        viewMode === 'list' ? 'px-4 py-3 flex items-center justify-between gap-4' : 'p-4 flex flex-col justify-between'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-lg bg-[#E6F4F1] text-[#0F766E] shrink-0">
              {doc.type === 'html' ? <BookOpen className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
            </span>
            {renamingId === doc.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRenameSubmit(doc.id);
                }}
                className="flex items-center gap-1 flex-1"
              >
                <input
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => handleRenameSubmit(doc.id)}
                  autoFocus
                  className="text-sm font-semibold px-2 py-0.5 border border-[#0F766E] rounded w-full focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                onClick={() => openDocument(doc)}
                className="text-left font-semibold text-[14px] text-[#1F2428] hover:text-[#0F766E] truncate"
              >
                {doc.title}
              </button>
            )}
          </div>
          <select
            value={doc.status}
            onChange={async (e) => {
              await repository.setDocumentStatus(doc.id, e.target.value as DocumentStatus);
              await refreshData();
            }}
            className="text-[11px] px-2 py-0.5 rounded-full bg-[#FAF8F5] border border-[#E6E1D9] text-[#5F666D] shrink-0"
          >
            {Object.entries(STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-2 flex items-center gap-2 text-[11.5px] text-[#5F666D] flex-wrap">
          <span>{doc.domain}</span>
          <span>·</span>
          <span>{doc.highlightCount} highlights</span>
          <span>·</span>
          <span>{doc.noteCount} notes</span>
          <span>·</span>
          <span>{formatRelativeDate(doc.lastOpenedAt)}</span>
        </div>

        {doc.readingProgress > 0 && (
          <div className="mt-2.5 h-1 rounded-full bg-[#F4F1EC] overflow-hidden">
            <div className="h-full bg-[#0F766E]" style={{ width: `${doc.readingProgress}%` }} />
          </div>
        )}
      </div>

      <div className={`flex items-center gap-1 ${viewMode === 'grid' ? 'mt-3 pt-2.5 border-t border-[#F4F1EC] justify-between' : 'shrink-0'}`}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => openDocument(doc)}
            className="px-2.5 py-1 rounded-md text-xs font-medium bg-[#E6F4F1] text-[#0F766E] hover:bg-[#D5ECE7]"
          >
            Open
          </button>
          {doc.type === 'webpage' && (
            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              title="Open original webpage"
              className="p-1.5 rounded-md text-[#5F666D] hover:bg-[#F4F1EC]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {notebooks.length > 0 && (
            <select
              aria-label="Assign notebook"
              value={doc.notebookIds[0] || ''}
              onChange={(e) => {
                if (e.target.value) handleToggleDocNotebook(doc, e.target.value);
              }}
              className="text-[11px] max-w-[110px] px-1.5 py-1 rounded border border-[#E6E1D9] bg-[#FAF8F5] text-[#5F666D]"
            >
              <option value="">+ Notebook</option>
              {notebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {doc.notebookIds.includes(nb.id) ? `✓ ${nb.name}` : nb.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            title="Export annotated HTML"
            onClick={() => handleExportDocHtml(doc)}
            className="p-1.5 rounded-md text-[#5F666D] hover:bg-[#F4F1EC] hover:text-[#0F766E]"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Rename"
            onClick={() => {
              setRenamingId(doc.id);
              setRenameDraft(doc.title);
            }}
            className="p-1.5 rounded-md text-[#5F666D] hover:bg-[#F4F1EC] hover:text-[#1F2428]"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Move to Trash"
            onClick={async () => {
              await repository.softDeleteDocument(doc.id);
              await refreshData();
              flash('Moved to Trash');
            }}
            className="p-1.5 rounded-md text-[#5F666D] hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="min-h-screen flex bg-[#FAF8F5] text-[#1F2428]"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        if (e.dataTransfer.files.length > 0) {
          handleImportFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Left Navigation Sidebar */}
      <aside className="w-60 bg-white border-r border-[#E6E1D9] flex flex-col shrink-0">
        <div className="px-4 py-4 border-b border-[#E6E1D9]">
          <div className="flex items-center gap-2.5">
            <img src="icons/icon32.png" alt="Margin" className="w-6 h-6 rounded" />
            <div>
              <div className="font-semibold text-[16px] leading-none">Margin</div>
              <div className="text-[11px] text-[#5F666D] mt-0.5">Read. Highlight. Remember.</div>
            </div>
          </div>
        </div>

        <div className="p-3 space-y-2 border-b border-[#E6E1D9]">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            data-testid="open-search-btn"
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E6E1D9] hover:border-[#0F766E] text-xs text-[#5F666D]"
          >
            <span className="inline-flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-[#0F766E]" /> Search library…
            </span>
            <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E6E1D9]">Ctrl K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            data-testid="open-import-btn"
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-medium"
          >
            <FileUp className="w-3.5 h-3.5" /> Import HTML / ZIP
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                if (item.id !== 'notebooks') setSelectedNotebookId(null);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] transition-colors ${
                section === item.id
                  ? 'bg-[#E6F4F1] text-[#0F766E] font-semibold'
                  : 'text-[#5F666D] hover:bg-[#FAF8F5] hover:text-[#1F2428]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-white/80 text-[#5F666D]">
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 overflow-y-auto p-8">
        <div className="max-w-5xl mx-auto">
          {/* HOME VIEW */}
          {section === 'home' && (
            <div className="space-y-8">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Knowledge Library</h1>
                <p className="text-sm text-[#5F666D] mt-1">
                  Your local study workspace — saved webpages, imported HTML documents, highlights, and notes.
                </p>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {[
                  { label: 'Documents', value: stats.totalDocuments, icon: <FileText className="w-4 h-4 text-[#0F766E]" /> },
                  { label: 'Highlights', value: stats.totalHighlights, icon: <Highlighter className="w-4 h-4 text-[#0F766E]" /> },
                  { label: 'Notes', value: stats.totalNotes, icon: <StickyNote className="w-4 h-4 text-[#0F766E]" /> },
                  { label: 'For Revision', value: stats.totalRevision, icon: <RotateCcw className="w-4 h-4 text-[#0F766E]" /> },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-white border border-[#E6E1D9] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#5F666D]">{s.label}</span>
                      {s.icon}
                    </div>
                    <div className="text-2xl font-bold mt-2">{s.value}</div>
                  </div>
                ))}
              </div>

              {/* Continue Reading */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-semibold">Continue Reading</h2>
                  {documents.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSection('documents')}
                      className="text-xs font-medium text-[#0F766E] hover:underline"
                    >
                      View all →
                    </button>
                  )}
                </div>
                {documents.length === 0 ? (
                  <div className="rounded-2xl border-2 border-dashed border-[#E6E1D9] bg-white p-10 text-center">
                    <BookOpen className="w-9 h-9 text-[#0F766E] mx-auto mb-3" />
                    <h3 className="text-base font-semibold">Your study library is ready</h3>
                    <p className="text-sm text-[#5F666D] mt-1 max-w-md mx-auto">
                      Highlight passages on any webpage with the Margin extension, or drop an HTML / ZIP course document here to start studying.
                    </p>
                    <button
                      type="button"
                      onClick={() => setImportModalOpen(true)}
                      className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F766E] text-white text-sm font-medium hover:bg-[#115E59]"
                    >
                      <FileUp className="w-4 h-4" /> Import HTML Document
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {documents.slice(0, 4).map(renderDocumentCard)}
                  </div>
                )}
              </section>

              {/* Recent Notes */}
              {annotations.length > 0 && (
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-base font-semibold">Recent Annotations</h2>
                    <button
                      type="button"
                      onClick={() => setSection('highlights')}
                      className="text-xs font-medium text-[#0F766E] hover:underline"
                    >
                      Browse all →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {annotations.slice(0, 5).map((ann) => {
                      const doc = docById.get(ann.documentId);
                      const cfg = HIGHLIGHT_COLOR_MAP[ann.color] ?? HIGHLIGHT_COLOR_MAP.yellow;
                      return (
                        <button
                          key={ann.id}
                          type="button"
                          onClick={() => doc && openDocument(doc, ann.id)}
                          className="w-full text-left rounded-xl bg-white border border-[#E6E1D9] hover:border-[#0F766E] p-3.5 transition-colors block"
                        >
                          <div className="flex items-center justify-between text-xs text-[#5F666D] mb-1.5">
                            <span className="font-medium text-[#1F2428] truncate">
                              {doc?.title || 'Document'}
                            </span>
                            <span>{formatRelativeDate(ann.updatedAt)}</span>
                          </div>
                          {ann.exactText && (
                            <p
                              className="text-xs px-2.5 py-1.5 rounded border-l-[3px] line-clamp-2"
                              style={{ backgroundColor: cfg.bg, borderLeftColor: cfg.border }}
                            >
                              {ann.exactText}
                            </p>
                          )}
                          {ann.note && (
                            <p className="text-[13px] text-[#1F2428] mt-1.5 line-clamp-2">{ann.note}</p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* DOCUMENTS & RECENTLY OPENED & NOTEBOOKS */}
          {(section === 'documents' || section === 'recent' || section === 'notebooks') && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight">
                    {section === 'recent'
                      ? 'Recently Opened'
                      : section === 'notebooks'
                        ? selectedNotebookId
                          ? notebooks.find((n) => n.id === selectedNotebookId)?.name || 'Notebook'
                          : 'Notebooks'
                        : 'All Documents'}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as DocumentStatus | 'all')}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E6E1D9] bg-white"
                  >
                    <option value="all">All Statuses</option>
                    {Object.entries(STATUS_LABELS).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'recent' | 'created' | 'title')}
                    className="text-xs px-2.5 py-1.5 rounded-lg border border-[#E6E1D9] bg-white"
                  >
                    <option value="recent">Last opened</option>
                    <option value="created">Date added</option>
                    <option value="title">Title A–Z</option>
                  </select>
                  <div className="inline-flex rounded-lg border border-[#E6E1D9] bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-[#E6F4F1] text-[#0F766E]' : 'text-[#5F666D]'}`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-[#E6F4F1] text-[#0F766E]' : 'text-[#5F666D]'}`}
                    >
                      <ListIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {section === 'notebooks' && (
                <div className="rounded-xl bg-white border border-[#E6E1D9] p-4 space-y-3">
                  <form onSubmit={handleCreateNotebook} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newNotebookName}
                      onChange={(e) => setNewNotebookName(e.target.value)}
                      placeholder="New notebook name (e.g. EAG V4, Transformers)…"
                      className="flex-1 text-sm px-3 py-1.5 rounded-lg border border-[#E6E1D9] focus:outline-none focus:border-[#0F766E]"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#115E59]"
                    >
                      <FolderPlus className="w-3.5 h-3.5" /> Create Notebook
                    </button>
                  </form>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setSelectedNotebookId(null)}
                      className={`px-3 py-1 rounded-full text-xs border ${
                        selectedNotebookId === null
                          ? 'border-[#0F766E] bg-[#E6F4F1] text-[#0F766E] font-medium'
                          : 'border-[#E6E1D9] bg-[#FAF8F5] text-[#5F666D]'
                      }`}
                    >
                      All Notebooks
                    </button>
                    {notebooks.map((nb) => (
                      <div
                        key={nb.id}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs border ${
                          selectedNotebookId === nb.id
                            ? 'border-[#0F766E] bg-[#E6F4F1] text-[#0F766E] font-medium'
                            : 'border-[#E6E1D9] bg-white text-[#1F2428]'
                        }`}
                      >
                        <button type="button" onClick={() => setSelectedNotebookId(nb.id)}>
                          {nb.name}
                        </button>
                        <button
                          type="button"
                          title="Delete notebook"
                          onClick={async () => {
                            await repository.deleteNotebook(nb.id);
                            if (selectedNotebookId === nb.id) setSelectedNotebookId(null);
                            await refreshData();
                          }}
                          className="text-[#8A9199] hover:text-red-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredDocuments.length === 0 ? (
                <div className="rounded-xl bg-white border border-[#E6E1D9] p-10 text-center text-sm text-[#5F666D]">
                  No documents match this view yet.
                </div>
              ) : (
                <div
                  className={
                    viewMode === 'grid'
                      ? 'grid grid-cols-1 md:grid-cols-2 gap-4'
                      : 'space-y-2.5'
                  }
                >
                  {filteredDocuments.map(renderDocumentCard)}
                </div>
              )}
            </div>
          )}

          {/* ANNOTATIONS VIEWS (Highlights, Notes, Bookmarks, Revision, Doubts) */}
          {(section === 'highlights' ||
            section === 'notes' ||
            section === 'bookmarks' ||
            section === 'revision' ||
            section === 'doubts') && (
            <div className="space-y-4">
              <h1 className="text-2xl font-bold tracking-tight capitalize">{section}</h1>
              {filteredAnnotations.length === 0 ? (
                <div className="rounded-xl bg-white border border-[#E6E1D9] p-10 text-center text-sm text-[#5F666D]">
                  No items in {section} yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredAnnotations.map((ann) => {
                    const doc = docById.get(ann.documentId);
                    const cfg = HIGHLIGHT_COLOR_MAP[ann.color] ?? HIGHLIGHT_COLOR_MAP.yellow;
                    return (
                      <div
                        key={ann.id}
                        className="rounded-xl bg-white border border-[#E6E1D9] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => doc && openDocument(doc, ann.id)}
                            className="text-sm font-semibold text-[#0F766E] hover:underline truncate"
                          >
                            {doc?.title || 'Document'}
                          </button>
                          <span className="text-xs text-[#8A9199]">
                            {formatRelativeDate(ann.updatedAt)}
                          </span>
                        </div>
                        {ann.exactText && (
                          <div
                            className="text-sm px-3 py-2 rounded-lg border-l-[3px]"
                            style={{ backgroundColor: cfg.bg, borderLeftColor: cfg.border }}
                          >
                            {ann.exactText}
                          </div>
                        )}
                        {ann.note && (
                          <p className="text-sm text-[#1F2428] whitespace-pre-wrap">{ann.note}</p>
                        )}
                        {ann.tags.length > 0 && (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {ann.tags.map((t) => (
                              <span
                                key={t}
                                className="text-xs px-2 py-0.5 rounded-full bg-[#E6F4F1] text-[#0F766E]"
                              >
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TRASH VIEW */}
          {section === 'trash' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">Trash</h1>
                <p className="text-sm text-[#5F666D] mt-1">
                  Deleted documents stay here until you restore or permanently remove them.
                </p>
              </div>
              {trashedDocs.length === 0 ? (
                <div className="rounded-xl bg-white border border-[#E6E1D9] p-10 text-center text-sm text-[#5F666D]">
                  Trash is empty.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {trashedDocs.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl bg-white border border-[#E6E1D9] px-4 py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-sm truncate">{doc.title}</div>
                        <div className="text-xs text-[#5F666D]">
                          {doc.domain} · Deleted {formatRelativeDate(doc.deletedAt || doc.updatedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await repository.restoreDocument(doc.id);
                            await refreshData();
                            flash('Document restored');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#E6F4F1] text-[#0F766E] hover:bg-[#D5ECE7]"
                        >
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await repository.permanentlyDeleteDocument(doc.id);
                            await refreshData();
                            flash('Permanently deleted');
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-50 text-red-700 hover:bg-red-100"
                        >
                          Delete Forever
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SETTINGS VIEW */}
          {section === 'settings' && (
            <div className="space-y-6 max-w-2xl">
              <h1 className="text-2xl font-bold tracking-tight">Settings</h1>

              <section className="rounded-xl bg-white border border-[#E6E1D9] p-5 space-y-4">
                <h2 className="text-sm font-semibold">Webpage Behaviour</h2>
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span>Enable annotation mode by default</span>
                  <input
                    type="checkbox"
                    checked={prefs.annotationModeEnabled}
                    onChange={async (e) => {
                      const next = await updatePreferences({
                        annotationModeEnabled: e.target.checked,
                      });
                      setPrefs(next);
                    }}
                  />
                </label>
                <label className="flex items-center justify-between text-sm cursor-pointer">
                  <span>Show floating Margin button on webpages</span>
                  <input
                    type="checkbox"
                    checked={prefs.showFloatingButton}
                    onChange={async (e) => {
                      const next = await updatePreferences({
                        showFloatingButton: e.target.checked,
                      });
                      setPrefs(next);
                    }}
                  />
                </label>
              </section>

              <section className="rounded-xl bg-white border border-[#E6E1D9] p-5 space-y-3">
                <h2 className="text-sm font-semibold">Highlight Colour Meanings</h2>
                <p className="text-xs text-[#5F666D]">
                  Customise what each highlight colour means in your study workflow.
                </p>
                <div className="space-y-2.5">
                  {HIGHLIGHT_COLORS.map((c) => (
                    <div key={c.id} className="flex items-center gap-3">
                      <span
                        className="w-5 h-5 rounded-full shrink-0 border border-black/10"
                        style={{ backgroundColor: c.swatch }}
                      />
                      <span className="w-16 text-xs font-medium capitalize text-[#5F666D]">
                        {c.id}
                      </span>
                      <input
                        type="text"
                        value={prefs.colorLabels[c.id]}
                        onChange={async (e) => {
                          const next = await updatePreferences({
                            colorLabels: {
                              ...prefs.colorLabels,
                              [c.id]: e.target.value,
                            } as Record<HighlightColor, string>,
                          });
                          setPrefs(next);
                        }}
                        className="flex-1 text-sm px-3 py-1.5 rounded-lg border border-[#E6E1D9] focus:outline-none focus:border-[#0F766E]"
                      />
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl bg-white border border-[#E6E1D9] p-5 space-y-3">
                <h2 className="text-sm font-semibold">Disabled Websites</h2>
                {prefs.disabledDomains.length === 0 ? (
                  <p className="text-xs text-[#8A9199]">
                    Margin is enabled on all eligible websites.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {prefs.disabledDomains.map((dom) => (
                      <span
                        key={dom}
                        className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-[#F4F1EC]"
                      >
                        {dom}
                        <button
                          type="button"
                          onClick={async () => {
                            const next = await updatePreferences({
                              disabledDomains: prefs.disabledDomains.filter((d) => d !== dom),
                            });
                            setPrefs(next);
                          }}
                          className="text-[#8A9199] hover:text-red-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </main>

      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 bg-[#0F766E]/15 backdrop-blur-[2px] border-4 border-dashed border-[#0F766E] flex items-center justify-center pointer-events-none">
          <div className="bg-white px-8 py-6 rounded-2xl shadow-xl text-center">
            <FileUp className="w-10 h-10 text-[#0F766E] mx-auto mb-2" />
            <div className="font-semibold text-base">Drop HTML, HTM, or ZIP files to import</div>
            <p className="text-xs text-[#5F666D] mt-1">Stored locally in your Margin library</p>
          </div>
        </div>
      )}

      {/* Import Modal */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1F2428]/45 flex items-center justify-center p-4"
          onClick={() => setImportModalOpen(false)}
        >
          <div
            data-testid="import-modal"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-[#E6E1D9] shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Import HTML Document</h2>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#5F666D] leading-relaxed">
              Supports standalone <code>.html</code>/<code>.htm</code> files, multiple files, browser-saved complete webpages with resource folders, and <code>.zip</code> bundles containing CSS, images, and interactive widgets.
            </p>

            <div className="rounded-xl border-2 border-dashed border-[#CFC8BC] bg-[#FAF8F5] p-6 text-center space-y-3">
              <FileUp className="w-8 h-8 text-[#0F766E] mx-auto" />
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-[#0F766E] text-white text-xs font-medium hover:bg-[#115E59]"
                >
                  {importing ? 'Importing…' : 'Choose HTML / ZIP Files'}
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => folderInputRef.current?.click()}
                  className="px-4 py-2 rounded-lg bg-white border border-[#E6E1D9] text-[#1F2428] text-xs font-medium hover:border-[#0F766E]"
                >
                  Import Folder with Assets
                </button>
              </div>
              <input
                ref={fileInputRef}
                data-testid="html-file-input"
                type="file"
                multiple
                accept=".html,.htm,.zip"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <input
                ref={folderInputRef}
                type="file"
                multiple
                // @ts-expect-error webkitdirectory is supported in Chromium
                webkitdirectory=""
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleImportFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>

            {importError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {importError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Universal Search Modal */}
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        documents={searchDocumentsInput}
        annotations={annotations}
        onOpenResult={handleOpenSearchResult}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2 rounded-lg bg-[#1F2428] text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
};
