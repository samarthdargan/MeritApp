import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, FileText, Highlighter, Search, StickyNote, X } from 'lucide-react';
import {
  MarginSearchEngine,
  type SearchFilters,
  type SearchResultItem,
} from '../core/search/searchEngine';
import { HIGHLIGHT_COLORS, HIGHLIGHT_COLOR_MAP } from '../shared/constants';
import type { Annotation, HighlightColor, MarginDocument } from '../shared/types';
import { formatRelativeDate } from '../shared/url';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  documents: Array<{ doc: MarginDocument; textContent?: string }>;
  annotations: Annotation[];
  onOpenResult: (item: SearchResultItem) => void;
}

const KIND_FILTERS: Array<{ id: NonNullable<SearchFilters['kind']>; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'document', label: 'Documents' },
  { id: 'highlight', label: 'Highlights' },
  { id: 'note', label: 'Notes' },
  { id: 'bookmark', label: 'Bookmarks' },
  { id: 'doubt', label: 'Doubts' },
  { id: 'revision', label: 'Revision' },
];

export const SearchModal: React.FC<SearchModalProps> = ({
  open,
  onClose,
  documents,
  annotations,
  onOpenResult,
}) => {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<NonNullable<SearchFilters['kind']>>('all');
  const [color, setColor] = useState<HighlightColor | 'all'>('all');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const engine = useMemo(() => {
    const e = new MarginSearchEngine();
    e.rebuild(documents, annotations);
    return e;
  }, [documents, annotations]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    if (!open) return [];
    return engine.search(query, { kind, color }, 35);
  }, [open, engine, query, kind, color]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1F2428]/45 backdrop-blur-[1px] flex items-start justify-center pt-16 px-4"
      onClick={onClose}
    >
      <div
        data-testid="universal-search-modal"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-[#E6E1D9] overflow-hidden flex flex-col max-h-[76vh]"
      >
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E6E1D9]">
          <Search className="w-4 h-4 text-[#0F766E] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents, highlights, personal notes, tags…"
            className="flex-1 text-sm text-[#1F2428] placeholder-[#8A9199] focus:outline-none"
          />
          <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-[#F4F1EC] text-[#5F666D] border border-[#E6E1D9]">
            ESC
          </kbd>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-[#F4F1EC] text-[#5F666D]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filters */}
        <div className="px-4 py-2 bg-[#FAF8F5] border-b border-[#E6E1D9] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1 flex-wrap">
            {KIND_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setKind(f.id)}
                className={`px-2 py-0.5 rounded-md text-xs font-medium transition-colors ${
                  kind === f.id
                    ? 'bg-[#0F766E] text-white'
                    : 'text-[#5F666D] hover:bg-[#E6E1D9]/60'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setColor('all')}
              className={`text-[11px] px-1.5 py-0.5 rounded border ${
                color === 'all'
                  ? 'border-[#0F766E] text-[#0F766E] bg-[#E6F4F1]'
                  : 'border-[#E6E1D9] text-[#5F666D] bg-white'
              }`}
            >
              Any colour
            </button>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                title={c.label}
                onClick={() => setColor(color === c.id ? 'all' : c.id)}
                className={`w-3.5 h-3.5 rounded-full ${
                  color === c.id ? 'ring-2 ring-offset-1 ring-[#0F766E]' : 'opacity-70 hover:opacity-100'
                }`}
                style={{ backgroundColor: c.swatch }}
              />
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto divide-y divide-[#F4F1EC]">
          {results.length === 0 ? (
            <div className="py-12 px-6 text-center text-sm text-[#5F666D]">
              {query.trim()
                ? `No matches found for "${query}".`
                : 'No documents or annotations indexed yet.'}
            </div>
          ) : (
            results.map((item) => {
              const colorCfg = item.color ? HIGHLIGHT_COLOR_MAP[item.color] : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onOpenResult(item);
                    onClose();
                  }}
                  className="w-full text-left px-4 py-3 hover:bg-[#FAF8F5] transition-colors flex items-start gap-3"
                >
                  <div className="mt-0.5 shrink-0">
                    {item.kind === 'document' ? (
                      item.documentType === 'html' ? (
                        <BookOpen className="w-4 h-4 text-[#0F766E]" />
                      ) : (
                        <FileText className="w-4 h-4 text-[#5F666D]" />
                      )
                    ) : item.annotationType === 'document_note' ? (
                      <StickyNote className="w-4 h-4 text-[#0F766E]" />
                    ) : (
                      <Highlighter
                        className="w-4 h-4"
                        style={{ color: colorCfg?.border ?? '#0F766E' }}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#1F2428] truncate">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-[#8A9199] shrink-0">
                        {formatRelativeDate(item.updatedAt)}
                      </span>
                    </div>
                    {item.snippet && (
                      <p className="text-[12.5px] text-[#5F666D] mt-0.5 line-clamp-2 leading-relaxed">
                        {item.snippet}
                      </p>
                    )}
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-[#8A9199]">
                      <span>{item.domain}</span>
                      {colorCfg && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded-full text-[#1F2428]"
                          style={{ backgroundColor: colorCfg.bg }}
                        >
                          {colorCfg.label}
                        </span>
                      )}
                      {item.tags.slice(0, 3).map((t) => (
                        <span key={t} className="text-[#0F766E]">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
