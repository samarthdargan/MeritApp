import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  HelpCircle,
  Link2,
  RotateCcw,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HIGHLIGHT_COLOR_MAP } from '../shared/constants';
import type { Annotation, HighlightColor } from '../shared/types';
import { formatRelativeDate } from '../shared/url';
import { RichNoteEditor } from './RichNoteEditor';

interface AnnotationCardProps {
  annotation: Annotation;
  isSelected: boolean;
  colorLabels: Record<HighlightColor, string>;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  onUpdate: (id: string, patch: Partial<Annotation>) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onReattach?: (id: string) => void;
}

export const AnnotationCard: React.FC<AnnotationCardProps> = ({
  annotation,
  isSelected,
  colorLabels,
  onSelect,
  onHover,
  onUpdate,
  onDelete,
  onReattach,
}) => {
  const [noteDraft, setNoteDraft] = useState(annotation.note);
  const [isEditingNote, setIsEditingNote] = useState(isSelected && !annotation.note);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const saveTimerRef = useRef<number | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const colorCfg = HIGHLIGHT_COLOR_MAP[annotation.color] ?? HIGHLIGHT_COLOR_MAP.yellow;

  useEffect(() => {
    setNoteDraft(annotation.note);
  }, [annotation.note]);

  useEffect(() => {
    if (isSelected && cardRef.current) {
      cardRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isSelected]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleNoteChange = (next: string) => {
    setNoteDraft(next);
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      await onUpdate(annotation.id, { note: next });
      setSaveState('saved');
      window.setTimeout(() => setSaveState('idle'), 1600);
    }, 350);
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tagInput.trim().replace(/^#/, '');
    if (!cleaned) return;
    if (!annotation.tags.includes(cleaned)) {
      onUpdate(annotation.id, { tags: [...annotation.tags, cleaned] });
    }
    setTagInput('');
    setShowTagInput(false);
  };

  const handleRemoveTag = (tag: string) => {
    onUpdate(annotation.id, { tags: annotation.tags.filter((t) => t !== tag) });
  };

  return (
    <div
      ref={cardRef}
      data-margin-card-id={annotation.id}
      onMouseEnter={() => onHover(annotation.id)}
      onMouseLeave={() => onHover(null)}
      className={`group rounded-xl border bg-white transition-all ${
        isSelected
          ? 'border-[#0F766E] ring-2 ring-[#0F766E]/15 shadow-sm'
          : 'border-[#E6E1D9] hover:border-[#CFC8BC]'
      }`}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              title={colorLabels[c.id] || c.label}
              onClick={() =>
                onUpdate(annotation.id, {
                  color: c.id,
                  isDoubt: c.id === 'pink' ? true : annotation.isDoubt,
                })
              }
              className={`w-3.5 h-3.5 rounded-full transition-transform ${
                annotation.color === c.id
                  ? 'scale-110 ring-2 ring-offset-1 ring-[#1F2428]/50'
                  : 'opacity-55 hover:opacity-100'
              }`}
              style={{ backgroundColor: c.swatch }}
            />
          ))}
          <span className="ml-1 text-[11px] font-medium text-[#5F666D] truncate">
            {annotation.type === 'document_note'
              ? 'Document Note'
              : colorLabels[annotation.color] || colorCfg.label}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            title={annotation.isFavorite ? 'Remove favourite' : 'Favourite'}
            onClick={() => onUpdate(annotation.id, { isFavorite: !annotation.isFavorite })}
            className={`p-1 rounded hover:bg-[#F4F1EC] ${
              annotation.isFavorite ? 'text-amber-500' : 'text-[#8A9199] hover:text-[#1F2428]'
            }`}
          >
            <Star className="w-3.5 h-3.5" fill={annotation.isFavorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            title={annotation.needsRevision ? 'Unmark revision' : 'Mark for revision'}
            onClick={() => onUpdate(annotation.id, { needsRevision: !annotation.needsRevision })}
            className={`p-1 rounded hover:bg-[#F4F1EC] ${
              annotation.needsRevision ? 'text-[#0F766E]' : 'text-[#8A9199] hover:text-[#1F2428]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={annotation.isDoubt ? 'Resolve doubt' : 'Mark as doubt'}
            onClick={() => onUpdate(annotation.id, { isDoubt: !annotation.isDoubt })}
            className={`p-1 rounded hover:bg-[#F4F1EC] ${
              annotation.isDoubt ? 'text-pink-600' : 'text-[#8A9199] hover:text-[#1F2428]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Delete annotation"
            onClick={() => onDelete(annotation.id)}
            className="p-1 rounded hover:bg-red-50 text-[#8A9199] hover:text-red-600"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Unmatched warning */}
      {annotation.anchorStatus === 'unmatched' && (
        <div className="mx-3 mb-2 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-800">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Passage changed on page
          </span>
          {onReattach && (
            <button
              type="button"
              onClick={() => onReattach(annotation.id)}
              className="inline-flex items-center gap-1 font-medium text-[#0F766E] hover:underline shrink-0"
              title="Select replacement text on the page, then click Reattach"
            >
              <Link2 className="w-3 h-3" /> Reattach
            </button>
          )}
        </div>
      )}

      {/* Selected passage quote */}
      {annotation.exactText && (
        <button
          type="button"
          onClick={() => onSelect(annotation.id)}
          className="w-full text-left px-3 py-1.5 block group/quote"
          title="Jump to passage"
        >
          <div
            className="text-[12.5px] leading-relaxed text-[#1F2428] px-2.5 py-1.5 rounded-md border-l-[3px]"
            style={{
              backgroundColor: colorCfg.bg,
              borderLeftColor: colorCfg.border,
            }}
          >
            {annotation.type === 'bookmark' && (
              <Bookmark className="w-3 h-3 inline mr-1.5 text-[#0F766E]" />
            )}
            <span className="line-clamp-4">{annotation.exactText}</span>
          </div>
        </button>
      )}

      {/* Note area */}
      <div className="px-3 pt-1 pb-2">
        {isEditingNote || isSelected ? (
          <RichNoteEditor
            value={noteDraft}
            onChange={handleNoteChange}
            autoFocus={isSelected && !annotation.note}
            compact
          />
        ) : noteDraft.trim() ? (
          <div
            onClick={() => setIsEditingNote(true)}
            className="text-[13px] text-[#1F2428] bg-[#FAF8F5] hover:bg-[#F4F1EC] rounded-lg px-2.5 py-2 whitespace-pre-wrap cursor-text leading-relaxed"
          >
            {noteDraft}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsEditingNote(true)}
            className="text-[12px] text-[#5F666D] hover:text-[#0F766E] py-1"
          >
            + Add note…
          </button>
        )}
      </div>

      {/* Tags & metadata footer */}
      <div className="px-3 pb-2.5 pt-1 flex items-center justify-between gap-2 flex-wrap border-t border-[#F4F1EC]">
        <div className="flex items-center gap-1 flex-wrap">
          {annotation.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-[11px] bg-[#E6F4F1] text-[#0F766E] px-2 py-0.5 rounded-full"
            >
              #{tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className="hover:text-[#1F2428]"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}

          {showTagInput ? (
            <form onSubmit={handleAddTag} className="inline-flex items-center">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onBlur={() => setShowTagInput(false)}
                autoFocus
                placeholder="tag…"
                className="w-20 text-[11px] px-1.5 py-0.5 rounded border border-[#0F766E] bg-white focus:outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowTagInput(true)}
              className="inline-flex items-center gap-0.5 text-[11px] text-[#8A9199] hover:text-[#0F766E] px-1 py-0.5 rounded"
            >
              <Tag className="w-3 h-3" /> Tag
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#8A9199]">
          {saveState === 'saving' && <span className="text-[#0F766E]">Saving…</span>}
          {saveState === 'saved' && (
            <span className="inline-flex items-center gap-0.5 text-[#0F766E]">
              <Check className="w-3 h-3" /> Saved
            </span>
          )}
          <span title={`Created ${new Date(annotation.createdAt).toLocaleString()}`}>
            {formatRelativeDate(annotation.updatedAt)}
          </span>
        </div>
      </div>
    </div>
  );
};
