# Margin — Acceptance Criteria (Phase 1 MVP)

All Phase 1 MVP acceptance criteria below have been verified via `tsc --noEmit`, production builds, Vitest unit/integration tests (15/15 passing), and real-Chromium MV3 extension Playwright E2E tests (2/2 passing).

## AC-1: Extension Packaging & Installation
- [x] Manifest V3 builds cleanly into `dist/` with zero TypeScript or bundler errors.
- [x] Extension loads cleanly in Chromium via `--load-extension=dist` (Developer Mode -> Load Unpacked equivalent).
- [x] Packaged `.zip` archive (`release/margin-extension-v0.1.0.zip`) contains the complete loadable extension.

## AC-2: Extension Popup & Floating Button
- [x] Popup displays live highlight count and note count for the active tab.
- [x] Popup allows toggling annotation mode globally and disabling Margin for the current site.
- [x] Popup provides working actions: Save current webpage, Open sidebar, Open reading mode, Import HTML document, Open dashboard, and Settings.
- [x] Popup lists recently accessed documents from `MarginDB` (with an honest empty state when none exist).
- [x] Eligible webpages show a configurable, draggable, minimisable/hideable floating Margin button inside Shadow DOM.

## AC-3: Selection Toolbar & Highlighting
- [x] Selecting text on a webpage or in the HTML Reader displays the floating contextual toolbar near the selection without breaking page layout.
- [x] Supports Highlight (all 6 customisable colours), Underline, Strikethrough, Add Note/Comment, Copy text, Copy with source URL, Bookmark, Mark for Revision, and Remove formatting.
- [x] Supports single-word, sentence, multi-paragraph, and cross-element selections.
- [x] Supports overlapping highlights: removing one highlight leaves overlapping highlight(s) intact (verified in UT-03 / Test 7).
- [x] Supports changing colour, removing individual highlights, hiding/showing all annotations, and Undo/Redo.
- [x] Existing webpage links, buttons, and forms remain fully functional (verified in E2E-01 / Test 13).

## AC-4: Persistent Annotation Engine
- [x] Highlights and notes persist across page refreshes, tab closes, and reopen via `MarginDB` (verified in E2E-01/02/05).
- [x] Multi-stage restorer handles exact offsets, context quotes, structural disambiguation, and fuzzy minor edits (verified in UT-02/04).
- [x] Ambiguous or unmatchable passages are never silently discarded or misattached; they appear under "Unmatched" with manual reattach (verified in UT-04).

## AC-5: Annotation Sidebar
- [x] Collapsible and resizable right-hand sidebar opens on webpages (Shadow DOM) and in the HTML Document Reader.
- [x] Displays annotations in document order with selected text, colour badge, note editor, tags, dates, favourite/revision toggles, edit, and delete.
- [x] Tabs filter accurately: All, Highlights, Notes, Doubts, Bookmarks, Revision, Document Notes.
- [x] Supports colour, tag, and text filters.
- [x] Notes auto-save while typing with a subtle saved indicator and support Markdown preview / formatting toolbar.
- [x] Clicking a note scrolls to and pulses the highlighted text; hovering emphasises the highlight; clicking a highlight focuses its sidebar card.
- [x] Supports creating general document-level notes without text selection.

## AC-6: HTML Document Import & Reader
- [x] Supports importing `.html`, `.htm`, multiple files, drag-and-drop, resource folders, and `.zip` archives.
- [x] Stores durable local HTML snapshot and resources in `MarginDB`.
- [x] Renders Original View faithfully (headings, fonts, tables, math, code blocks, CSS, images, internal anchors).
- [x] Untrusted scripts are disabled by default (Safe Mode); optional Interactive Mode lets educational widgets execute while isolated from `chrome.*` and `MarginDB` (verified in E2E-04 / Tests 3 & 14).
- [x] Clean Reading View provides a distraction-free serif layout with Table of Contents and reading progress.
- [x] Imported HTML documents support full highlighting, sidebar notes, persistence across reopen, and reading scroll restoration (verified in E2E-05 / Test 5).
- [x] Missing/broken external resources are reported cleanly to the user (verified in UT-06).

## AC-7: Basic Knowledge Dashboard & Local Search
- [x] Full-screen `dashboard.html` displays real library stats, Continue Reading / Recent Documents, Recent Notes, All Documents (Grid & List view), Highlights, Notes, Doubts, Bookmarks, Revision, Notebooks, Trash (restore / delete permanently), and Settings.
- [x] Universal search (`Ctrl/Cmd + K`) searches titles, document content, highlights, notes, and tags locally and navigates directly to the matching document & passage (verified in UT-07 & E2E-07 / Test 8).

## AC-8: Annotated HTML Export
- [x] Exports a self-contained `.html` file containing the original document, inline highlights in their chosen colours, a collapsible Margin Notes side/footer panel, metadata, and print-friendly CSS (verified in UT-08 & E2E-08 / Test 9).
