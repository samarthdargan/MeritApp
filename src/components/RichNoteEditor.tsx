import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Code,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Pencil,
} from 'lucide-react';

interface RichNoteEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  compact?: boolean;
}

function renderMarkdownLite(md: string): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const lines = md.split('\n');
  const htmlParts: string[] = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];

  const formatInline = (line: string) =>
    escape(line)
      .replace(/`([^`]+)`/g, '<code style="background:#F4F1EC;padding:1px 4px;border-radius:3px;font-family:monospace;font-size:12px;">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>')
      .replace(/__([^_]+)__/g, '<u>$1</u>')
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#0F766E;text-decoration:underline;">$1</a>',
      );

  for (const rawLine of lines) {
    if (rawLine.trim().startsWith('```')) {
      if (inCodeBlock) {
        htmlParts.push(
          `<pre style="background:#F4F1EC;padding:8px 10px;border-radius:6px;overflow-x:auto;font-family:monospace;font-size:12px;margin:6px 0;"><code>${escape(codeLines.join('\n'))}</code></pre>`,
        );
        codeLines = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    if (/^###\s+/.test(rawLine)) {
      htmlParts.push(`<h4 style="font-weight:600;font-size:13px;margin:6px 0 2px;">${formatInline(rawLine.replace(/^###\s+/, ''))}</h4>`);
    } else if (/^##\s+/.test(rawLine)) {
      htmlParts.push(`<h3 style="font-weight:600;font-size:14px;margin:6px 0 2px;">${formatInline(rawLine.replace(/^##\s+/, ''))}</h3>`);
    } else if (/^- \[x\]\s+/i.test(rawLine)) {
      htmlParts.push(`<div style="display:flex;gap:6px;align-items:baseline;margin:2px 0;"><span>☑</span><span style="text-decoration:line-through;color:#5F666D;">${formatInline(rawLine.replace(/^- \[x\]\s+/i, ''))}</span></div>`);
    } else if (/^- \[ \]\s+/.test(rawLine)) {
      htmlParts.push(`<div style="display:flex;gap:6px;align-items:baseline;margin:2px 0;"><span>☐</span><span>${formatInline(rawLine.replace(/^- \[ \]\s+/, ''))}</span></div>`);
    } else if (/^[-*]\s+/.test(rawLine)) {
      htmlParts.push(`<div style="padding-left:12px;margin:2px 0;">• ${formatInline(rawLine.replace(/^[-*]\s+/, ''))}</div>`);
    } else if (/^\d+\.\s+/.test(rawLine)) {
      htmlParts.push(`<div style="padding-left:12px;margin:2px 0;">${formatInline(rawLine)}</div>`);
    } else if (rawLine.trim() === '') {
      htmlParts.push('<div style="height:6px;"></div>');
    } else {
      htmlParts.push(`<p style="margin:2px 0;">${formatInline(rawLine)}</p>`);
    }
  }

  return htmlParts.join('');
}

export const RichNoteEditor: React.FC<RichNoteEditorProps> = ({
  value,
  onChange,
  placeholder = 'Write your note… (supports Markdown)',
  autoFocus = false,
  compact = false,
}) => {
  const [preview, setPreview] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (autoFocus && textareaRef.current && !preview) {
      textareaRef.current.focus();
    }
  }, [autoFocus, preview]);

  const wrapSelection = (before: string, after = '', fallback = 'text') => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  };

  const prefixLine = (prefix: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  };

  return (
    <div className="rounded-lg border border-[#E6E1D9] bg-[#FAF8F5] overflow-hidden">
      <div className="flex items-center justify-between gap-1 px-2 py-1 border-b border-[#E6E1D9] bg-[#F4F1EC]/70">
        <div className="flex items-center gap-0.5 flex-wrap">
          <button
            type="button"
            title="Bold"
            onClick={() => wrapSelection('**', '**', 'bold')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Italic"
            onClick={() => wrapSelection('*', '*', 'italic')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Heading"
            onClick={() => prefixLine('## ')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Heading2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Bullet list"
            onClick={() => prefixLine('- ')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <List className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Numbered list"
            onClick={() => prefixLine('1. ')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <ListOrdered className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Checklist"
            onClick={() => prefixLine('- [ ] ')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <ListChecks className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Inline code"
            onClick={() => wrapSelection('`', '`', 'code')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Link"
            onClick={() => wrapSelection('[', '](https://)', 'link text')}
            className="p-1 rounded hover:bg-[#E6E1D9]/70 text-[#5F666D] hover:text-[#1F2428]"
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setPreview((p) => !p)}
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-[#0F766E] hover:bg-[#E6F4F1]"
          title={preview ? 'Edit Markdown' : 'Preview Markdown'}
        >
          {preview ? (
            <>
              <Pencil className="w-3 h-3" /> Edit
            </>
          ) : (
            <>
              <Eye className="w-3 h-3" /> Preview
            </>
          )}
        </button>
      </div>

      {preview ? (
        <div
          className="p-2.5 text-[13px] text-[#1F2428] leading-relaxed min-h-[72px]"
          dangerouslySetInnerHTML={{
            __html: value.trim()
              ? renderMarkdownLite(value)
              : '<span style="color:#5F666D;font-style:italic;">Nothing to preview yet.</span>',
          }}
        />
      ) : (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={compact ? 3 : 4}
          className="w-full p-2.5 bg-white text-[13px] text-[#1F2428] placeholder-[#8A9199] focus:outline-none resize-y leading-relaxed"
        />
      )}
    </div>
  );
};
