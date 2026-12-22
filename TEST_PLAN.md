# Margin — Test Plan (Phase 1 MVP)

## 1. Automated Unit & Integration Tests (Vitest + JSDOM + fake-indexeddb)

| ID | Suite | What It Verifies |
|---|---|---|
| UT-01 | URL Normalizer | Strips tracking params & hashes, preserves SPA routes and meaningful query params |
| UT-02 | Anchor Engine — Single/Multi/Cross-element | Captures & restores single word, sentence, multi-paragraph, and cross-inline-element selections |
| UT-03 | Anchor Engine — Overlapping Highlights | Creates overlapping highlights A & B, removes A, verifies B's DOM and text remain 100% intact (Mandatory Test 7) |
| UT-04 | Anchor Engine — Mutation & Fuzzy Recovery | Recovers highlight after slight preceding/inline DOM edit; marks truly ambiguous or deleted text as `unmatched` without misattaching |
| UT-05 | Dexie Repository (`MarginDB`) | CRUD for documents, snapshots, resources, annotations, notebooks; soft delete to Trash, restore, permanent delete |
| UT-06 | HTML Importer & Sanitizer | Imports `.html`, multi-file resource folders, and `.zip` bundles; strips `<script>`, `on*`, `javascript:` in Safe Mode while preserving CSS, tables, math, and images |
| UT-07 | Local Full-Text Search (MiniSearch) | Indexes documents, highlights, notes, and tags; verifies ranking, filters, and passage result lookup (Mandatory Test 8) |
| UT-08 | Annotated HTML Exporter | Injects highlights and Margin Notes panel into original HTML; verifies output is self-contained and preserves original markup (Mandatory Test 9) |

## 2. Real-Browser Automated Tests (Playwright + Real Chrome Extension)

Using Playwright with real Chromium loading the unpacked `dist/` extension:

| ID | Scenario | Maps to Mandatory Test |
|---|---|---|
| E2E-01 | Load unpacked MV3 extension in Chrome; verify popup, dashboard, and service worker boot with zero console errors | Phase 1 Install |
| E2E-02 | Open a test webpage, select text, create highlight + note via Shadow DOM toolbar & sidebar, reload page, verify highlight and note are restored | Tests 1 & 2 |
| E2E-03 | Verify original webpage links, buttons, and form inputs still function normally with Margin active | Test 13 |
| E2E-04 | Import a rich HTML course document (with tables, MathML/equations, CSS, and an interactive JS widget) into Margin; verify Safe Mode blocks scripts, Interactive Mode runs the widget, and malicious scripts cannot access `chrome` or `MarginDB` | Tests 3 & 14 |
| E2E-05 | Highlight & annotate inside the imported HTML document, close the Reader tab, reopen the document from Dashboard, and verify annotations restore cleanly | Test 5 |
| E2E-06 | Change sidebar width and zoom level; verify highlights remain aligned on text | Test 6 |
| E2E-07 | Use `Ctrl+K` universal search in Dashboard to find a note and jump directly to the document passage | Test 8 |
| E2E-08 | Export annotated HTML from Reader and open the exported standalone HTML in a clean browser tab to verify highlights and notes render | Test 9 |

## 3. Manual Verification & Honest Reporting
- Tests requiring workspace files not present in this repository (e.g., EAG V4 Session 1 HTML & Transcript for Tests 4 and 15, and Phase 3 PDF/Backup Tests 10 and 11) will be explicitly documented as pending user-supplied files or Phase 3 deliverables rather than fabricated.
