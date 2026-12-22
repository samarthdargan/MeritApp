# Margin — Product Requirements Document (PRD)

**Product Name:** Margin  
**Tagline:** Read. Highlight. Remember.  
**Target Platform:** Google Chrome (Manifest V3)  
**Architecture Principle:** Local-first, offline-capable, zero mandatory login/API keys, sync-ready schema.

---

## 1. Product Vision

Margin is a personal study companion for the web and locally saved HTML documents. It enables students, researchers, and knowledge workers to highlight passages, write rich side notes, organise imported and web documents, revisit annotations reliably across sessions, search everything locally, and export self-contained annotated documents.

The reading content remains the primary visual focus, combining the calm warmth of Kindle, the structured clarity of Notion, the annotation reliability of Acrobat, and the low friction of Google Keep.

---

## 2. Core Components

1. **Chrome Extension (Manifest V3):** Popup, Background Service Worker, Content Script (Shadow DOM), configurable floating action button, per-site enable/disable controls.
2. **Annotation Sidebar:** Collapsible, resizable right-hand panel for browsing, creating, filtering, editing, and jumping to annotations and document-level notes.
3. **Full-Screen Knowledge Dashboard:** Dedicated extension tab (`dashboard.html`) acting as the local knowledge library with grid/list views, filtering, universal search (`Ctrl/Cmd + K`), Trash, and settings.
4. **HTML Document Reader:** Dedicated extension page (`reader.html`) with isolated sandboxed rendering (`sandbox-viewer.html`) for `.html`, `.htm`, resource folders, and `.zip` bundles in Original View (Safe or Interactive mode) and Clean Reading View.

All four components share a single local IndexedDB database (`MarginDB`) owned by the extension origin.

---

## 3. Phased Delivery Plan

### Phase 1 — Functional MVP (Current Build Target)
- **Extension Installation:** Manifest V3 unpacked build (`dist/`) + distributable `.zip`, custom icons, minimal permissions.
- **Extension Popup:** Annotation mode toggle, per-site disable toggle, save current webpage, open sidebar, open reading mode, import HTML document, open dashboard, live highlight & note counts for current page, recently accessed documents, quick settings.
- **Floating Margin Button:** Configurable, draggable, minimisable/hideable button on eligible webpages.
- **Text Selection & Highlighting:** Shadow DOM floating selection toolbar with Highlight (6 customisable colours with semantic labels), Underline, Strikethrough, Add Note/Comment, Copy text, Copy with source URL, Bookmark, Mark for Revision, and Remove formatting. Supports single words, sentences, multi-paragraph and cross-element selections, overlapping highlights, colour changes, hide/show all toggle, and undo/redo.
- **Persistent Annotation Engine:** Multi-stage restoration using normalised URL, `TextQuoteSelector` (exact + prefix/suffix), `TextPositionSelector`, DOM path/paragraph fingerprint, and fuzzy fallback. Unmatched annotations are preserved and surfaced in an Unmatched section with manual reattach.
- **Annotation Sidebar:** Collapsible/resizable right sidebar in Shadow DOM (on webpages) and Reader, displaying annotations in document order, tabs (All, Highlights, Notes, Doubts, Bookmarks, Revision, Document Notes), colour/tag/search filtering, auto-saving notes with Markdown preview and formatting helpers, click-to-scroll, hover emphasis, click-highlight-to-focus, and document-level notes.
- **HTML Import & Reader:** Drag-and-drop and file picker for `.html`, `.htm`, multiple files, resource folders, and `.zip` archives. Durable IndexedDB storage of HTML snapshots and binary resources. Isolated sandbox rendering (Safe Mode default with untrusted scripts blocked; explicit Interactive Mode opt-in for educational widgets). Original View and Clean Reading View with reading progress and Table of Contents.
- **Basic Knowledge Dashboard:** Full-screen library with Home overview stats, All Documents, Recently Opened, Highlights, All Notes, Bookmarks, Revision, Doubts, Notebooks (basic organisation), Trash (reversible delete), Settings, grid/list views, rename/delete/open actions.
- **Local Full-Text Search:** Instant `Ctrl/Cmd + K` search across document titles, content, highlights, notes, and tags using MiniSearch, jumping straight to the matching passage.
- **Annotated HTML Export:** Self-contained HTML export preserving original content, inline highlights, side notes panel, metadata, and print-friendly styling.

### Phase 2 — Complete Annotation System (Planned)
- Vector drawing layer (freehand pen, highlighter pen, pencil, shapes, arrows, text box, eraser, pointer/stylus support, anchored vector persistence).
- Free-floating draggable/resizable sticky notes and paragraph-margin `+` triggers with optional textbook-style connector layout.
- Full reading preference controls (Light/Dark/Sepia, font size, line height, content width, focus mode, hide images) across all webpages.

### Phase 3 — Knowledge Management (Planned)
- Deeply nested notebook trees with drag-and-drop multi-document moves, icons, saved searches, and multi-collection membership.
- Multi-version offline webpage snapshots with diff-aware annotation migration.
- Dedicated Study & Revision Mode with flashcards and explainable spaced repetition (Difficult / Good / Easy).
- Annotated PDF, Notes-only PDF, Markdown, CSV, and full JSON Backup & Restore with merge/replace preview.

### Phase 4 — Intelligent Learning (Planned)
- Optional BYO-model/local-LLM AI module (explicit opt-in, clear AI badge, review before saving).
- Transcript Enrichment engine (TXT, Markdown, SRT, VTT matched against classroom HTML with evidence-backed coloured insight cards).

### Phase 5 — Production Polish (Planned)
- Large-document virtualisation, WCAG AA accessibility audit, cross-site compatibility matrix, security hardening, and store packaging.

---

## 4. Visual & UX Principles

- **Palette:** Warm off-white (`#FAF8F5`) surfaces, deep charcoal (`#1F2428`) primary text, muted teal (`#0F766E`) accents, soft pastel highlight palette (Yellow, Green, Blue, Pink, Orange, Purple).
- **Typography:** Inter for UI chrome; Georgia / Charter / Newsreader serif stack for Clean Reading View.
- **Non-interference:** Webpage content, links, forms, and site scripts must continue working seamlessly when Margin is active.
