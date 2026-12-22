# Margin — Technical Architecture

## 1. High-Level System Overview

Margin is built as a Chrome Manifest V3 extension using React 18, TypeScript, Vite, Tailwind CSS, Dexie.js (IndexedDB), MiniSearch, and JSZip.

```
+-------------------------------------------------------------------------+
|                    Chrome Extension Origin                              |
|                (chrome-extension://<extension-id>)                      |
|                                                                         |
|  +---------------+   +------------------+   +------------------------+  |
|  | Popup UI      |   | Knowledge        |   | HTML Document Reader   |  |
|  | (popup.html)  |   | Dashboard        |   | (reader.html)          |  |
|  |               |   | (dashboard.html) |   |                        |  |
|  +-------+-------+   +--------+---------+   | +--------------------+ |  |
|          |                    |             | | Sandbox Viewer     | |  |
|          | Direct Dexie       | Direct      | | (opaque null orig) | |  |
|          v                    v             | | postMessage ONLY   | |  |
|  +---------------------------------------+  | +--------------------+ |  |
|  |        Central Dexie / IndexedDB      |  +-----------+------------+  |
|  |               (MarginDB)              |<-------------+               |
|  +-------------------+-------------------+                              |
|                      ^                                                  |
|                      | Direct Dexie                                     |
|  +-------------------+-------------------+                              |
|  |     Background Service Worker         |                              |
|  |        (background.js)                |                              |
|  +-------------------+-------------------+                              |
+----------------------|--------------------------------------------------+
                       | chrome.runtime.sendMessage (typed RPC)
                       v
+-------------------------------------------------------------------------+
|             Arbitrary Webpage Origin (https://example.com)              |
|                                                                         |
|  +-------------------------------------------------------------------+  |
|  | Content Script (Isolated World)                                   |  |
|  |  - Annotation Engine (DOM text-node highlighter & multi-stage     |  |
|  |    restorer; writes <margin-hl> spans in page DOM safely)         |  |
|  |  - Shadow DOM Host (#margin-root, closed/open shadow root)        |  |
|  |      * Floating Selection Toolbar                                 |  |
|  |      * Collapsible Right-Hand Annotation Sidebar                  |  |
|  |      * Draggable Floating Margin Action Button                    |  |
|  |      * Quick Note Popover & Undo/Redo Toast                       |  |
|  +-------------------------------------------------------------------+  |
+-------------------------------------------------------------------------+
```

---

## 2. Why This Storage & Messaging Architecture?

In Chrome Manifest V3, content scripts injected into `https://example.com` share the webpage's `window.indexedDB` origin — NOT the extension's IndexedDB. Therefore:
- **Single Source of Truth:** `MarginDB` (Dexie.js) resides strictly inside the extension origin (`chrome-extension://<id>`).
- **Direct Access:** Popup, Dashboard, Reader, and Background Service Worker read/write `MarginDB` directly via a shared repository layer (`src/db/repository.ts`).
- **Content Script Access:** Content scripts call a strictly typed RPC client (`src/shared/messaging.ts`) that sends messages to the Background Service Worker, which executes repository operations against `MarginDB` and broadcasts change notifications to open extension pages and matching tabs.
- **Preferences Sync:** Lightweight UI preferences (annotation mode enabled, disabled domains, floating button position/visibility, highlight colour labels) are stored in `chrome.storage.local` so content scripts can bootstrap instantly even before the service worker wakes.

---

## 3. Sandboxed HTML Document Isolation

Imported HTML files may contain arbitrary markup, CSS, math equations, interactive JavaScript widgets, or untrusted/malformed scripts.

1. `reader.html` runs in the extension origin and hosts the Reader top bar, Table of Contents, and Annotation Sidebar.
2. The imported HTML is rendered inside `<iframe src="sandbox-viewer.html" sandbox="allow-scripts allow-forms allow-popups">`. Because `allow-same-origin` is **omitted**, `sandbox-viewer.html` executes in a **unique opaque origin (`null`)**:
   - It has **zero access** to `chrome.*` extension APIs.
   - It has **zero access** to `MarginDB` (IndexedDB) or `chrome.storage`.
   - It has **zero access** to `window.parent` (`reader.html`) DOM.
3. Inside `sandbox-viewer.html`:
   - **Safe Mode (Default):** Before rendering into the document container / inner frame, Margin strips all `<script>` elements, `on*` event handler attributes, `<meta http-equiv="refresh">`, `<object>`, `<embed>`, and `javascript:` URIs via a strict DOM sanitizer AND enforces a Content Security Policy blocking script execution inside the inner frame (`sandbox="allow-same-origin"` without `allow-scripts`). Zero untrusted scripts can execute.
   - **Interactive Mode (Explicit Opt-in per document):** Allowed when the user deliberately toggles Interactive Mode to run educational widgets (e.g., EAG V4 interactive calculators/simulations). Scripts execute inside the inner frame while STILL isolated inside `sandbox-viewer.html`'s opaque `null` origin — completely cut off from extension privileges and user data.
4. `reader.html` and `sandbox-viewer.html` communicate exclusively through a schema-validated `window.postMessage` bridge carrying only document HTML/resources, highlight anchors, selection events, scroll positions, and theme commands.
5. Imported external/relative assets (CSS, images, fonts, scripts from `.zip` or resource folders) are stored as blobs in `documentResources` and resolved into Blob URLs (or inline data URIs) when loading the document. Missing external/broken resources are detected and surfaced to the user with a non-intrusive diagnostic banner.

---

## 4. Persistent Annotation Engine (`src/core/anchoring/`)

### 4.1 Multi-Factor Anchor Capture
When the user highlights a DOM `Range`, Margin records:
- `exactText`: Exact selected text.
- `prefix`: Up to 64 characters immediately preceding the selection in body text.
- `suffix`: Up to 64 characters immediately following the selection in body text.
- `startOffset` & `endOffset`: UTF-16 character offsets in the document's concatenated visible text stream.
- `domPath`: Compact structural selector path to the start/end anchor containers (excluding Margin's own wrapper tags).
- `paragraphId`: Nearest heading/element `id` or structural paragraph index + short content hash (`fingerprint`).

### 4.2 Multi-Stage Restoration Pipeline
On document load, SPA navigation, or manual re-anchor:
1. **Stage 1 (Exact Offset Verification):** Check text at `[startOffset, endOffset]`. If it matches `exactText`, attach immediately.
2. **Stage 2 (Exact Context Search):** Find all occurrences of `exactText` in the document text stream. Score each candidate by prefix + suffix match ratio.
3. **Stage 3 (Structural Disambiguation):** If multiple candidates tie on context, break ties using `domPath`, `paragraphId`/`fingerprint`, and proximity to `startOffset`. If still genuinely ambiguous (tied candidates without a clear winner), do **not** guess — mark as `unmatched` so the user can manually reattach.
4. **Stage 4 (Fuzzy Fallback):** Normalize whitespace and compute bounded sliding-window similarity (Dice / Levenshtein ratio >= 0.82) around expected offset/context to tolerate minor webpage edits.
5. **Stage 5 (Unmatched Preservation):** Never delete annotations that fail stages 1–4. Store `anchorStatus = 'unmatched'` and display them in the sidebar's "Unmatched" section with a one-click "Reattach to selection" action.

### 4.3 Non-Destructive Overlapping Highlight Renderer
- Never wraps block elements or crosses element boundaries with a single tag.
- Collects all text nodes intersecting the `Range`, splits boundary text nodes cleanly, and wraps each atomic text slice in `<span class="margin-hl" data-margin-ids="id1,id2" ...>`.
- **Overlapping highlights:** If a text slice is already inside a `<span class="margin-hl">`, the new annotation ID is appended to `data-margin-ids` and layered styling is computed from the active annotation stack.
- **Safe removal:** Removing `id1` removes only `id1` from `data-margin-ids`; only spans with zero remaining IDs are unwrapped and normalized back into adjacent text nodes. Existing links, buttons, event listeners, and overlapping highlights remain completely intact.

---

## 5. Module Directory Layout

```
src/
  shared/          # Types, constants, URL normalization, highlight colors, messaging RPC
  db/              # Dexie schema (MarginDB), migrations, repository CRUD, Trash helpers
  core/
    anchoring/     # Selector capture, multi-stage restorer, overlapping DOM highlighter
    importer/      # HTML, multi-file, folder, and ZIP importer + sanitizer + resource resolver
    search/        # MiniSearch local full-text search index and query helper
    exporter/      # Self-contained annotated HTML export builder
  background/      # MV3 Service Worker (message router, badge counts, context menus)
  content/         # Content script entry, Shadow DOM mount, selection toolbar, sidebar, FAB
  components/      # Shared UI components (AnnotationCard, RichNoteEditor, SearchModal, etc.)
  popup/           # Extension popup React app
  dashboard/       # Full-screen Knowledge Dashboard React app
  reader/          # HTML Document Reader shell + sandbox-viewer entry
tests/
  unit/            # Vitest unit tests (anchoring, overlapping DOM, importer, exporter, search, DB)
  e2e/             # Playwright real-Chrome extension & sandbox isolation tests
```

---

## 6. Cloud Sync Readiness

Every core entity includes:
- Globally unique `id` (`crypto.randomUUID()`).
- ISO/epoch `createdAt` and `updatedAt` timestamps.
- Soft-delete `deletedAt: number | null` (supports Trash & tombstone syncing).
- Monotonic `syncVersion: number` and optional `remoteId` field reserved for future sync adapters.
- Clean repository abstraction (`src/db/repository.ts`) so a future sync engine can observe mutations via Dexie hooks without modifying UI components.
