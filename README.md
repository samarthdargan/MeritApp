# Margin — Your Personal Study Companion for the Web

**Read. Highlight. Remember.**

Margin is a local-first Chrome Manifest V3 extension for highlighting, annotating, organising, searching, and revisiting webpages and locally saved HTML study documents — with zero required login, subscriptions, servers, or API keys.

This repository delivers **Phase 1 — Functional MVP**, architected so Phases 2–5 (handwritten vector drawing, sticky notes, flashcards/spaced repetition, PDF/JSON exports, optional AI, and transcript enrichment) can layer cleanly onto the existing database and module boundaries.

---

## Quick Start — Install Unpacked Extension in Chrome

The built, ready-to-load extension is in the `dist/` folder (and packaged as `release/margin-extension-v0.1.0.zip`).

1. Open Google Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** ON (top-right corner).
3. Click **Load unpacked**.
4. Select the `dist` directory inside this project folder.
5. Pin **Margin** from the Chrome toolbar puzzle icon.

You can start highlighting webpages and importing HTML documents immediately — no source edits or API keys required.

### Rebuilding from Source

```bash
npm install
npm run typecheck
npm run build        # builds dist/ (app, content script, sandbox viewer, icons)
npm run package      # creates release/margin-extension-v0.1.0.zip
```

---

## Phase 1 Features Implemented

### 1. Chrome Extension & Popup
- **Manifest V3** with minimal permissions (`storage`, `activeTab`, `tabs`, `contextMenus`).
- Compact popup showing live highlight and note counts for the active tab, global annotation mode switch, per-site disable toggle, Save Current Webpage, Open Sidebar, Reading Mode, Import HTML, Open Dashboard, Recently Accessed Documents, and quick settings.
- Draggable, minimisable, hideable **floating Margin button** on eligible webpages (isolated inside Shadow DOM).

### 2. Text Selection Toolbar & Overlapping Highlighting
- Floating contextual toolbar rendered in Shadow DOM near selected text:
  - 6 semantic highlight colours (Yellow: Important, Green: Understood, Blue: Definition or concept, Pink: Doubt or clarification, Orange: Action item, Purple: Revisit later — all customisable in Settings).
  - Underline, Strikethrough, Add Note/Comment, Bookmark, Mark for Revision, Copy text, Copy with source URL, and Remove formatting.
- Handles single-word, sentence, multi-paragraph, cross-element, and **overlapping highlights** (removing one highlight preserves overlapping highlights intact without damaging host links, buttons, or forms).
- Supports hiding/showing all annotations and Undo/Redo (`Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`).

### 3. Persistent Multi-Stage Annotation Engine
- Unified local **IndexedDB (`MarginDB` via Dexie.js)** hosted in the extension origin; webpage content scripts communicate via typed Background Service Worker RPC so all four components share one source of truth.
- Multi-stage anchor restoration: exact offset verification → exact quote + prefix/suffix context → structural DOM/paragraph fingerprint disambiguation → normalized whitespace & fuzzy matching.
- Never silently discards annotations or guesses on genuinely ambiguous passages: unmatched items surface in an **Unmatched** banner with manual **Reattach**.

### 4. Collapsible Annotation Sidebar
- Resizable right-hand sidebar on webpages (Shadow DOM) and inside the HTML Reader.
- Document-order annotation list with tabs (`All`, `Highlights`, `Notes`, `Doubts`, `Bookmarks`, `Revision`, `Doc Notes`), colour & text filtering, tag editing, favourite/revision/doubt toggles, document-level notes, Markdown formatting helpers & preview, and auto-save with subtle saved indicator.
- Clicking a note smoothly scrolls and pulses the original passage; hovering emphasises it; clicking a highlight opens and focuses its note card.

### 5. Sandboxed HTML Document Importer & Reader
- Imports `.html`, `.htm`, multiple files, drag-and-drop uploads, browser-saved resource folders, and `.zip` bundles containing CSS, images, fonts, and widgets.
- Stores durable local HTML snapshots and binary resources in `MarginDB` so documents remain accessible even if original files are moved.
- **Original View** preserves headings, fonts, tables, MathML/equations, code blocks, CSS, and images.
  - **Safe Mode (Default):** Untrusted scripts and inline event handlers are stripped and never executed.
  - **Interactive Mode (Explicit Opt-In):** Allows embedded educational JS widgets to execute inside Chrome MV3's opaque `null`-origin sandbox (`sandbox-viewer.html`) with **zero access** to `chrome.*` APIs, `MarginDB`, or `reader.html`.
- **Clean Reading View:** Distraction-free serif reading layout with Light/Sepia/Dark themes, adjustable font size and content width, hide images option, reading progress bar, automatic scroll position saving, and clickable Table of Contents.
- Detects and surfaces missing/broken external resource references.

### 6. Full-Screen Knowledge Dashboard, Universal Search & Export
- Dashboard (`dashboard.html`) with Home stats, All Documents (Grid & List view, sort/status filter, inline rename), Recently Opened, Highlights, All Notes, Bookmarks, Revision, Doubts, Notebooks, Trash (reversible soft delete & restore), and Settings.
- Local full-text search (`Ctrl/Cmd+K`) powered by **MiniSearch** across titles, document content, highlights, notes, and tags — clicking any result jumps directly to the matching document and passage.
- **Annotated HTML Export:** Downloads a self-contained `.html` file preserving original markup, inlined local assets, coloured highlights, and a collapsible/print-friendly Margin Notes panel.

---

## Verification & Test Results

Run all automated tests with:

```bash
npm test          # Vitest unit & integration suite (15 tests)
npm run test:e2e  # Playwright real-Chrome MV3 extension E2E suite (2 end-to-end flows)
```

| Suite | Result | Verified Scenarios |
|---|---|---|
| TypeScript (`tsc --noEmit`) | **Pass (0 errors)** | Full strict typecheck across extension, reader, dashboard, content, and tests |
| Production Build (`npm run build`) | **Pass** | App bundle, IIFE content script, IIFE sandbox viewer, PNG icons, MV3 manifest |
| Vitest Unit & Integration | **15 / 15 Pass** | URL normalization, Dexie DB & Trash, cross-element & multi-paragraph anchoring, **overlapping highlight safe removal (Test 7)**, fuzzy edit recovery, ambiguous unmatched protection, Safe Mode sanitizer, ZIP import & missing resource detection, **MiniSearch universal search (Test 8)**, **self-contained annotated HTML export (Test 9)** |
| Playwright Real-Chrome E2E | **2 / 2 Pass** | Live MV3 extension load, **webpage highlight + note persistence across reload (Tests 1 & 2)**, **host page button/input/link non-interference (Test 13)**, **course HTML table/math/widget import (Test 3)**, **Safe Mode script blocking + Interactive Mode opaque-origin isolation (Test 14)**, **Reader annotation persistence across close/reopen (Test 5)**, **`Ctrl+K` search navigation (Test 8)**, **Annotated HTML export download (Test 9)** |

---

## Known Limitations & Roadmap (Phases 2–5)

- **Workspace-Specific Fixtures (Tests 4 & 15):** The EAG V4 Session 1 classroom HTML and lecture transcript were not present in the workspace directory, so they were verified via equivalent multi-element interactive course HTML fixtures rather than the specific Session 1 file.
- **Phase 2 (Planned):** Vector drawing tools (pen, highlighter, shapes, arrows, eraser, stylus), free-floating sticky notes, and paragraph-margin `+` triggers with connector lines.
- **Phase 3 (Planned):** Deep nested notebook tree drag-and-drop, spaced-repetition flashcards, Annotated/Notes-only PDF, Markdown/CSV exports, and JSON full backup/restore (Tests 10 & 11).
- **Phase 4 (Planned):** Optional BYO-LLM AI explanations and Lecture Transcript Enrichment (Test 15).
- **Phase 5 (Planned):** Large-document virtualisation benchmarks (Test 12), WCAG AA audit, and Chrome Web Store publishing polish.

---

## Project Documentation

- [PRD.md](PRD.md) — Product requirements & phased roadmap
- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture, MV3 messaging & sandbox isolation
- [DATA_MODEL.md](DATA_MODEL.md) — Dexie / IndexedDB schema & sync-ready design
- [OWNER_RULES.md](OWNER_RULES.md) — Non-negotiable engineering & privacy rules
- [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md) — Phase 1 acceptance checklist
- [TEST_PLAN.md](TEST_PLAN.md) — Unit, integration & E2E verification strategy
- [DECISIONS.md](DECISIONS.md) — Architecture decision records (ADRs)
- [PROGRESS.md](PROGRESS.md) — Milestone progress & open items

---

## Sample Demonstration Workflow

1. Load `dist/` in Chrome (`chrome://extensions` → Load unpacked).
2. Open any technical blog post or documentation page, select a key sentence, pick Yellow or click **Add note**, write a Markdown note, and refresh the page — watch the highlight and note restore automatically.
3. Click the Margin popup → **Import HTML** → upload a saved HTML lecture page or `.zip` bundle.
4. Study in **Original View** (toggle **Interactive Mode** if the lecture includes JS widgets) or switch to **Clean Reading** with the Table of Contents.
5. Press `Ctrl+K` in the Knowledge Dashboard to search any phrase from your notes and jump straight back to that passage.
6. Click **Export HTML** in the Reader and open the downloaded file offline to view your annotated study guide anywhere.

---

## 90-Second YouTube Demonstration Script (EAG V4 Assignment)

- **[0:00–0:15] Hook & Vision:**  
  "Every time we read technical articles or HTML course notes online, our highlights and takeaways end up scattered across tabs. Meet **Margin** — a local-first Chrome extension built to read, highlight, and remember without logins, cloud lock-in, or breaking the web."
- **[0:15–0:35] Live Webpage Highlighting & Persistence:**  
  *(Open an article, select a cross-element sentence, highlight in yellow, add a note in the Shadow DOM sidebar, then hit Refresh.)*  
  "Selecting text brings up Margin's lightweight toolbar with six semantic colours, underline, bookmark, and instant side notes that auto-save while you type. When I refresh the page, our multi-stage anchor engine restores every highlight and overlapping passage cleanly without breaking any links or buttons."
- **[0:35–0:58] Sandboxed HTML Course Reader:**  
  *(Click Popup → Import HTML, drop a course HTML file with tables, equations, and a JS widget.)*  
  "Margin also stores locally saved HTML documents and ZIP bundles durably in IndexedDB. By default, Safe Mode blocks untrusted scripts while preserving original layout, tables, and math. When studying interactive widgets, one click enables Interactive Mode inside an isolated opaque-origin sandbox — keeping widgets usable while completely separated from extension privileges and user data."
- **[0:58–1:18] Knowledge Dashboard, Search & Export:**  
  *(Open Dashboard, press `Ctrl+K`, type a keyword from a note, jump directly to the passage, then click Export HTML.)*  
  "Everything lives in one Knowledge Dashboard with instant local full-text search via `Ctrl+K` that jumps straight to the exact passage, plus one-click self-contained Annotated HTML export you can open offline anywhere."
- **[1:18–1:30] Wrap-Up:**  
  "Built with Chrome Manifest V3, React, TypeScript, Dexie, and MiniSearch — 100% local-first and ready for Phase 2 drawing, flashcards, and transcript enrichment. That's **Margin: Read. Highlight. Remember.**"
