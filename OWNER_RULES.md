# Margin — Non-Negotiable Owner Rules

These rules govern every phase of Margin's design, implementation, and verification:

1. **Zero Mock Data in Production:** Never ship hardcoded sample documents, fake stats, or placeholder dead buttons in the built extension. Every count, list, search result, and export must come from live user data in `MarginDB`.
2. **Local-First & Zero Lock-In:** Margin must function 100% locally without login, subscriptions, external servers, tracking, or API keys.
3. **Never Silently Discard Annotations:** If a webpage changes and an annotation cannot be uniquely matched, never delete it and never silently attach it to an ambiguous wrong passage. Surface it in the "Unmatched annotations" section with a manual reattach option.
4. **Never Break Host Webpages:** Enabling Margin must not break existing webpage layout, links, forms, buttons, or JavaScript. All Margin chrome on webpages must live inside an isolated Shadow DOM.
5. **Preserve Original Imported HTML:** Never convert imported HTML into plain text. Store a durable local copy (including bundled resources) so the document remains readable and faithful to the original even if source files are moved.
6. **Strict Security Isolation for Imported HTML:** Render imported HTML inside an opaque-origin sandbox. Untrusted scripts MUST be disabled by default. Interactive mode requires explicit user opt-in and MUST remain strictly isolated from `chrome.*` extension APIs and the user's IndexedDB database.
7. **Reversible Deletion & Data Safety:** Document deletion moves items to Trash first before permanent deletion. Notes auto-save while typing with a clear saved indicator.
8. **Honest Verification & Acceptance Integrity:** Never weaken or alter acceptance criteria to make failing tests pass. Report any unverified scenarios explicitly and honestly.
9. **Minimal Permissions:** Request only the Chrome Manifest V3 permissions strictly necessary (`storage`, `activeTab`, `tabs`, `scripting` / standard host matching for content annotation) — no remote code execution, no analytics, no hidden network calls.
