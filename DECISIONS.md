# Margin — Architecture & Technical Decisions Log

## ADR-001: Central IndexedDB in Extension Origin with Background RPC for Content Scripts
- **Context:** Content scripts run in an isolated JS world on webpage origins, so their `window.indexedDB` is partitioned per website origin rather than shared with extension pages.
- **Decision:** Keep a single `MarginDB` (Dexie.js) in the extension origin (`chrome-extension://<id>`). Popup, Dashboard, Reader, and Service Worker access it directly; Content Scripts access it via a typed `chrome.runtime.sendMessage` RPC layer routed through the Background Service Worker.
- **Trade-offs:** Adds a tiny async IPC hop for webpage writes, in exchange for 100% unified storage across all 4 components and zero cross-origin data fragmentation.

## ADR-002: Opaque-Origin Sandbox Viewer for Imported HTML
- **Context:** Imported HTML files can contain rich interactive educational widgets (charts, calculators, simulations) OR untrusted/malformed scripts.
- **Decision:** Render imported HTML inside `<iframe src="sandbox-viewer.html" sandbox="allow-scripts allow-forms allow-popups">` (deliberately omitting `allow-same-origin`). Inside `sandbox-viewer.html`, Safe Mode (default) sanitizes scripts and mounts an inner `srcdoc` iframe without `allow-scripts`; Interactive Mode (explicit opt-in) permits widget scripts inside the opaque `null` origin. All communication with `reader.html` occurs via validated `postMessage`.
- **Trade-offs:** Requires a `postMessage` bridge for selection/highlighting inside the Reader, but guarantees even malicious scripts in Interactive Mode can never touch `chrome.*` APIs, IndexedDB, or `reader.html`.

## ADR-003: Atomic Text-Node Splitting for Overlapping Highlights
- **Context:** Naive `Range.surroundContents()` crashes on cross-element selections and corrupts DOM when overlapping highlights are added or removed.
- **Decision:** Walk all text nodes intersecting a `Range`, split boundary text nodes at exact offsets, and wrap each atomic text segment in `<span class="margin-hl" data-margin-ids="...">`. Overlapping highlights simply append IDs to `data-margin-ids`; removing one ID unwraps a span only when its ID list becomes empty.
- **Trade-offs:** Slightly more bookkeeping than a single wrapper element, but handles arbitrary multi-paragraph, cross-link, and overlapping highlights without ever breaking host page layout or event listeners.

## ADR-004: Shadow DOM for Webpage UI Chrome
- **Context:** Host websites apply aggressive global CSS resets (`* { box-sizing... }`, high z-index navbars, custom fonts).
- **Decision:** Mount Margin's selection toolbar, collapsible sidebar, floating button, and toast notifications inside a dedicated Shadow DOM root (`#margin-shadow-host`) with scoped compiled styles, while keeping only minimal inline `<style>` rules for `.margin-hl` marks in the host document.

## ADR-005: Vite Multi-Entry Build (Zero Fragile CRX Plugins)
- **Context:** Some Chrome extension Vite plugins break on MV3 sandbox pages or Windows paths.
- **Decision:** Use clean, deterministic Vite builds:
  1. Main app bundle (`popup.html`, `dashboard.html`, `reader.html`, `sandbox-viewer.html`, and `background.js`) with ES modules.
  2. Dedicated IIFE content-script build (`content.js` + `content.css`) so Chrome injects a single self-contained content script with zero dynamic import path issues on arbitrary HTTPS sites.

## ADR-006: MiniSearch for Local Full-Text Search
- **Context:** Universal search (`Ctrl+K`) must search titles, full document text, highlights, notes, and tags instantaneously offline.
- **Decision:** Use `minisearch` — tiny (~7KB gzipped), supports prefix matching, fuzzy matching, field boosting, and incremental updates without heavy WebAssembly or server dependencies.
