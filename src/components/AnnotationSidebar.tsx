import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FilePlus2,
  Redo2,
  Search,
  Undo2,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS } from '../shared/constants';
import type { Annotation, HighlightColor } from '../shared/types';
import { AnnotationCard } from './AnnotationCard';

export type SidebarTab =
  | 'all'
  | 'highlights'
  | 'notes'
  | 'doubts'
  | 'bookmarks'
  | 'revision'
  | 'doc_notes';

const TABS: Array<{ id: SidebarTab; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'highlights', label: 'Highlights' },
  { id: 'notes', label: 'Notes' },
  { id: 'doubts', label: 'Doubts' },
  { id: 'bookmarks', label: 'Bookmarks' },
  { id: 'revision', label: 'Revision' },
  { id: 'doc_notes', label: 'Doc Notes' },
];

interface AnnotationSidebarProps {
  title: string;
  annotations: Annotation[];
  selectedAnnotationId: string | null;
  colorLabels: Record<HighlightColor, string>;
  annotationsHidden: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleHidden: () => void;
  onClose?: () => void;
  onSelectAnnotation: (id: string) => void;
  onHoverAnnotation: (id: string | null) => void;
  onUpdateAnnotation: (id: string, patch: Partial<Annotation>) => Promise<void> | void;
  onDeleteAnnotation: (id: string) => Promise<void> | void;
  onCreateDocumentNote: (noteText: string) => Promise<void> | void;
  onReattachAnnotation?: (id: string) => void;
}

export const AnnotationSidebar: React.FC<AnnotationSidebarProps> = ({
  title,
  annotations,
  selectedAnnotationId,
  colorLabels,
  annotationsHidden,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onToggleHidden,
  onClose,
  onSelectAnnotation,
  onHoverAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
  onCreateDocumentNote,
  onReattachAnnotation,
}) => {
  const [activeTab, setActiveTab] = useState<SidebarTab>('all');
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showDocNoteComposer, setShowDocNoteComposer] = useState(false);
  const [docNoteDraft, setDocNoteDraft] = useState('');

  const unmatchedCount = useMemo(
    () => annotations.filter((a) => a.anchorStatus === 'unmatched').length,
    [annotations],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return annotations.filter((ann) => {
      if (activeTab === 'highlights') {
        if (ann.type !== 'highlight' && ann.type !== 'underline' && ann.type !== 'strikethrough') {
          return false;
        }
      } else if (activeTab === 'notes') {
        if (ann.type !== 'document_note' && !ann.note.trim()) return false;
      } else if (activeTab === 'doubts') {
        if (!ann.isDoubt && ann.color !== 'pink') return false;
      } else if (activeTab === 'bookmarks') {
        if (ann.type !== 'bookmark') return false;
      } else if (activeTab === 'revision') {
        if (!ann.needsRevision) return false;
      } else if (activeTab === 'doc_notes') {
        if (ann.type !== 'document_note') return false;
      }

      if (colorFilter !== 'all' && ann.color !== colorFilter) return false;

      if (q) {
        const hay = `${ann.exactText} ${ann.note} ${ann.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [annotations, activeTab, colorFilter, searchQuery]);

  const handleSaveDocNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docNoteDraft.trim()) return;
    await onCreateDocumentNote(docNoteDraft.trim());
    setDocNoteDraft('');
    setShowDocNoteComposer(false);
  };

  return (
    <div className="flex flex-col h-full bg-[#FAF8F5] text-[#1F2428] select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-[#E6E1D9] bg-white">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-block w-2 h-2 rounded-full bg-[#0F766E]" />
            <span className="font-semibold text-[14px] tracking-tight text-[#1F2428]">Margin</span>
            <span className="text-[11px] px-1.5 py-0.5 rounded-full bg-[#E6F4F1] text-[#0F766E] font-medium">
              {annotations.length}
            </span>
          </div>
          <p className="text-[11.5px] text-[#5F666D] truncate mt-0.5" title={title}>
            {title}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo annotation"
            className="p-1.5 rounded-lg hover:bg-[#F4F1EC] disabled:opacity-35 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo annotation"
            className="p-1.5 rounded-lg hover:bg-[#F4F1EC] disabled:opacity-35 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleHidden}
            title={annotationsHidden ? 'Show highlights on page' : 'Hide highlights on page'}
            className={`p-1.5 rounded-lg hover:bg-[#F4F1EC] ${
              annotationsHidden ? 'text-[#0F766E] bg-[#E6F4F1]' : 'text-[#5F666D] hover:text-[#1F2428]'
            }`}
          >
            {annotationsHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowDocNoteComposer((s) => !s)}
            title="Add general document note"
            className="p-1.5 rounded-lg hover:bg-[#E6F4F1] text-[#0F766E]"
          >
            <FilePlus2 className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title="Close sidebar (Esc)"
              className="p-1.5 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D] hover:text-[#1F2428]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 px-2.5 py-2 border-b border-[#E6E1D9] overflow-x-auto bg-white/70">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-2.5 py-1 rounded-md text-[11.5px] font-medium whitespace-nowrap transition-colors ${
              activeTab === tab.id
                ? 'bg-[#0F766E] text-white'
                : 'text-[#5F666D] hover:bg-[#F4F1EC] hover:text-[#1F2428]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & colour filter */}
      <div className="px-3 py-2 border-b border-[#E6E1D9] space-y-2 bg-[#FAF8F5]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8A9199] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter notes, highlights, tags…"
            className="w-full pl-8 pr-2.5 py-1.5 text-[12px] rounded-lg border border-[#E6E1D9] bg-white text-[#1F2428] placeholder-[#8A9199] focus:outline-none focus:border-[#0F766E]"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setColorFilter('all')}
              className={`text-[11px] px-2 py-0.5 rounded-full border ${
                colorFilter === 'all'
                  ? 'border-[#0F766E] bg-[#E6F4F1] text-[#0F766E] font-medium'
                  : 'border-[#E6E1D9] bg-white text-[#5F666D]'
              }`}
            >
              All
            </button>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={colorLabels[c.id] || c.label}
                onClick={() => setColorFilter(colorFilter === c.id ? 'all' : c.id)}
                className={`w-4 h-4 rounded-full transition-transform ${
                  colorFilter === c.id ? 'scale-110 ring-2 ring-offset-1 ring-[#0F766E]' : 'opacity-75 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.swatch }}
              />
            ))}
          </div>

          {unmatchedCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 font-medium">
              <AlertTriangle className="w-3 h-3" /> {unmatchedCount} unmatched
            </span>
          )}
        </div>
      </div>

      {/* Document note composer */}
      {showDocNoteComposer && (
        <form onSubmit={handleSaveDocNote} className="p-3 border-b border-[#E6E1D9] bg-white space-y-2">
          <div className="text-[12px] font-medium text-[#1F2428]">New Document Note</div>
          <textarea
            value={docNoteDraft}
            onChange={(e) => setDocNoteDraft(e.target.value)}
            rows={3}
            autoFocus
            placeholder="Capture a high-level summary, key takeaway, or question about this document…"
            className="w-full p-2 text-[12.5px] rounded-lg border border-[#E6E1D9] focus:outline-none focus:border-[#0F766E]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowDocNoteComposer(false)}
              className="px-2.5 py-1 text-[12px] rounded-md text-[#5F666D] hover:bg-[#F4F1EC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3 py-1 text-[12px] rounded-md bg-[#0F766E] text-white font-medium hover:bg-[#115E59]"
            >
              Save Note
            </button>
          </div>
        </form>
      )}

      {/* Annotations list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 select-text">
        {filtered.length === 0 ? (
          <div className="text-center py-10 px-4">
            <p className="text-[13px] font-medium text-[#1F2428]">
              {annotations.length === 0
                ? 'No annotations on this page yet'
                : 'No matching annotations'}
            </p>
            <p className="text-[12px] text-[#5F666D] mt-1 leading-relaxed">
              {annotations.length === 0
                ? 'Select any text on the page to highlight, underline, or add a side note.'
                : 'Try clearing your search filter or switching tabs.'}
            </p>
          </div>
        ) : (
          filtered.map((ann) => (
            <AnnotationCard
              key={ann.id}
              annotation={ann}
              isSelected={ann.id === selectedAnnotationId}
              colorLabels={colorLabels}
              onSelect={onSelectAnnotation}
              onHover={onHoverAnnotation}
              onUpdate={onUpdateAnnotation}
              onDelete={onDeleteAnnotation}
              onReattach={onReattachAnnotation}
            />
          ))
        )}
      </div>
    </div>
  );
};
