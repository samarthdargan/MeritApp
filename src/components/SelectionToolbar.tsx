import React from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Eraser,
  Link,
  MessageSquarePlus,
  RotateCcw,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { HIGHLIGHT_COLORS } from '../shared/constants';
import type { AnnotationType, HighlightColor } from '../shared/types';

export interface ToolbarPosition {
  top: number;
  left: number;
}

interface SelectionToolbarProps {
  position: ToolbarPosition;
  colorLabels: Record<HighlightColor, string>;
  hasOverlappingHighlight?: boolean;
  copiedState?: 'text' | 'url' | null;
  onHighlight: (color: HighlightColor, type?: AnnotationType, options?: { openNote?: boolean; needsRevision?: boolean }) => void;
  onCopyText: () => void;
  onCopyWithUrl: () => void;
  onRemoveFormatting?: () => void;
}

export const SelectionToolbar: React.FC<SelectionToolbarProps> = ({
  position,
  colorLabels,
  hasOverlappingHighlight = false,
  copiedState = null,
  onHighlight,
  onCopyText,
  onCopyWithUrl,
  onRemoveFormatting,
}) => {
  return (
    <div
      data-margin-toolbar="true"
      onMouseDown={(e) => {
        // Keep browser text selection alive when clicking toolbar buttons
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateX(-50%)',
        zIndex: 2147483645,
      }}
      className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-[#1F2428] text-white shadow-xl border border-white/10 select-none"
    >
      {/* 6 Highlight colours */}
      <div className="flex items-center gap-1 pr-1.5 border-r border-white/15">
        {HIGHLIGHT_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            title={`Highlight: ${colorLabels[c.id] || c.label}`}
            onClick={() => onHighlight(c.id, 'highlight')}
            className="w-5 h-5 rounded-full transition-transform hover:scale-115 focus:outline-none ring-1 ring-black/20"
            style={{ backgroundColor: c.swatch }}
            aria-label={`Highlight ${c.id}`}
          />
        ))}
      </div>

      {/* Formatting & annotation actions */}
      <button
        type="button"
        title="Underline"
        onClick={() => onHighlight('blue', 'underline')}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Underline"
      >
        <Underline className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        title="Strikethrough"
        onClick={() => onHighlight('orange', 'strikethrough')}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Strikethrough"
      >
        <Strikethrough className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        title="Add comment / note (Alt+N)"
        onClick={() => onHighlight('yellow', 'highlight', { openNote: true })}
        className="p-1.5 rounded-lg hover:bg-[#0F766E] text-white/95 hover:text-white"
        aria-label="Add note"
      >
        <MessageSquarePlus className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        title="Bookmark passage (Alt+B)"
        onClick={() => onHighlight('purple', 'bookmark')}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Bookmark"
      >
        <Bookmark className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        title="Mark for revision"
        onClick={() => onHighlight('orange', 'highlight', { needsRevision: true })}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Mark for revision"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>

      <div className="w-px h-4 bg-white/15 mx-0.5" />

      <button
        type="button"
        title="Copy selected text"
        onClick={onCopyText}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Copy text"
      >
        {copiedState === 'text' ? (
          <Check className="w-3.5 h-3.5 text-emerald-400" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
      <button
        type="button"
        title="Copy with source URL"
        onClick={onCopyWithUrl}
        className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white"
        aria-label="Copy with source URL"
      >
        {copiedState === 'url' ? (
          <Check className="w-3.5 h-3.5 text-emerald-400" />
        ) : (
          <Link className="w-3.5 h-3.5" />
        )}
      </button>

      {hasOverlappingHighlight && onRemoveFormatting && (
        <>
          <div className="w-px h-4 bg-white/15 mx-0.5" />
          <button
            type="button"
            title="Remove highlight"
            onClick={onRemoveFormatting}
            className="p-1.5 rounded-lg hover:bg-red-500/30 text-red-300 hover:text-red-200"
            aria-label="Remove formatting"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
};
