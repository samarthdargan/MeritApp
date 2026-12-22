# Margin — Data Model & Database Schema

Margin uses **IndexedDB via Dexie.js** (`MarginDB`) hosted in the Chrome extension origin, paired with `chrome.storage.local` for lightweight preferences.

---

## 1. Entity Relationship Overview

```
Notebooks (nested via parentId)
    ^
    | (M:N via document.notebookIds)
Documents (webpage | html)
    |-- 1:N --> DocumentSnapshots (HTML & extracted text versions)
    |-- 1:N --> DocumentResources (binary assets: CSS, images, JS, fonts)
    |-- 1:N --> Annotations (highlight, underline, strikethrough, note, bookmark)
```

---

## 2. Table Definitions (Dexie Version 1)

### 2.1 `documents`
Primary key: `id`  
Indexes: `normalizedUrl`, `type`, `status`, `domain`, `lastOpenedAt`, `updatedAt`, `deletedAt`, `*notebookIds`, `*tags`

| Field | Type | Description |
|---|---|---|
| `id` | `string` (UUID) | Unique document identifier |
| `type` | `'webpage' \| 'html'` | Live/saved webpage or locally imported HTML |
| `title` | `string` | Editable document title |
| `url` | `string` | Original URL or `margin-local://<id>/<filename>` |
| `normalizedUrl` | `string` | Canonical URL for matching webpages across sessions |
| `domain` | `string` | Hostname or `'Local HTML'` |
| `favicon` | `string \| null` | Favicon URL or inline data URI |
| `notebookIds` | `string[]` | Multi-collection notebook membership |
| `tags` | `string[]` | User tags |
| `status` | `'to_read' \| 'reading' \| 'completed' \| 'needs_revision' \| 'archived'` | Reading status |
| `readingProgress` | `number` | 0–100 percentage |
| `scrollPosition` | `number` | Scroll offset in pixels or ratio |
| `wordCount` | `number` | Estimated word count |
| `estimatedReadMinutes` | `number` | Reading time estimate (wordCount / 220) |
| `interactiveMode` | `boolean` | Opt-in interactive script execution for imported HTML (default `false`) |
| `sourceFilename` | `string \| null` | Original uploaded filename for imported HTML |
| `createdAt` | `number` | Epoch ms |
| `updatedAt` | `number` | Epoch ms |
| `lastOpenedAt` | `number` | Epoch ms |
| `deletedAt` | `number \| null` | Soft-delete timestamp (Trash) |
| `syncVersion` | `number` | Incremented on every write |

### 2.2 `documentSnapshots`
Primary key: `id`  
Indexes: `documentId`, `[documentId+version]`, `capturedAt`

| Field | Type | Description |
|---|---|---|
| `id` | `string` (UUID) | Snapshot ID |
| `documentId` | `string` | Foreign key to `documents.id` |
| `version` | `number` | Monotonic version starting at 1 |
| `htmlContent` | `string` | Durable original HTML markup |
| `textContent` | `string` | Extracted plain text for local full-text search |
| `capturedAt` | `number` | Epoch ms |
| `byteSize` | `number` | UTF-8 size in bytes |

### 2.3 `documentResources`
Primary key: `id`  
Indexes: `documentId`, `[documentId+path]`

| Field | Type | Description |
|---|---|---|
| `id` | `string` (UUID) | Resource ID |
| `documentId` | `string` | Foreign key to `documents.id` |
| `path` | `string` | Normalised relative path (e.g. `assets/style.css`, `images/fig1.png`) |
| `mimeType` | `string` | MIME type |
| `data` | `ArrayBuffer \| Blob` | Stored binary asset |
| `byteSize` | `number` | Byte length |

### 2.4 `annotations`
Primary key: `id`  
Indexes: `documentId`, `type`, `color`, `anchorStatus`, `isFavorite`, `needsRevision`, `isDoubt`, `createdAt`, `updatedAt`, `deletedAt`, `*tags`

| Field | Type | Description |
|---|---|---|
| `id` | `string` (UUID) | Unique annotation ID |
| `documentId` | `string` | Foreign key to `documents.id` |
| `type` | `'highlight' \| 'underline' \| 'strikethrough' \| 'document_note' \| 'bookmark'` | Annotation type |
| `color` | `'yellow' \| 'green' \| 'blue' \| 'pink' \| 'orange' \| 'purple'` | Semantic highlight colour |
| `exactText` | `string` | Highlighted passage (empty for `document_note`) |
| `prefix` | `string` | Up to 64 chars before selection |
| `suffix` | `string` | Up to 64 chars after selection |
| `startOffset` | `number` | Start character offset in body text (`-1` for document notes) |
| `endOffset` | `number` | End character offset in body text (`-1` for document notes) |
| `domPath` | `string` | Structural path to start container |
| `paragraphId` | `string` | Nearest heading/paragraph ID or structural slot |
| `fingerprint` | `string` | Short hash of containing paragraph text |
| `note` | `string` | User-written Markdown/plain note |
| `tags` | `string[]` | Annotation-level tags |
| `isFavorite` | `boolean` | Favourite flag |
| `needsRevision` | `boolean` | Revision queue flag |
| `isDoubt` | `boolean` | Doubt / clarification flag |
| `anchorStatus` | `'anchored' \| 'unmatched' \| 'document'` | Restoration status |
| `createdAt` | `number` | Epoch ms |
| `updatedAt` | `number` | Epoch ms |
| `deletedAt` | `number \| null` | Soft-delete timestamp |
| `syncVersion` | `number` | Incremented on every write |

### 2.5 `notebooks`
Primary key: `id`  
Indexes: `parentId`, `name`, `deletedAt`

| Field | Type | Description |
|---|---|---|
| `id` | `string` (UUID) | Unique notebook ID |
| `name` | `string` | Notebook / folder display name |
| `parentId` | `string \| null` | Parent notebook ID (`null` for root) |
| `color` | `string` | Accent hex colour |
| `icon` | `string` | Icon key |
| `createdAt` | `number` | Epoch ms |
| `updatedAt` | `number` | Epoch ms |
| `deletedAt` | `number \| null` | Soft-delete timestamp |

### 2.6 `settings`
Primary key: `key`

Stores structured app metadata/preferences mirrored with `chrome.storage.local` (`annotationEnabled`, `disabledDomains`, `showFloatingButton`, `floatingButtonPosition`, `colorLabels`, `readingPrefs`, `sidebarWidth`).

---

## 3. URL Normalisation Rules

`normalizeUrl(rawUrl)`:
1. Preserves scheme (`http:`/`https:`), lowercase host, pathname (strips trailing slash except root `/`).
2. Removes ephemeral tracking query parameters (`utm_*`, `fbclid`, `gclid`, `ref`, `mc_cid`, `mc_eid`) while keeping meaningful query parameters (`v`, `id`, `page`, `q`, etc.), sorted alphabetically.
3. Strips URL fragment (`#hash`) unless it is an SPA hash route (`#/...`).

---

## 4. Migrations Strategy

All future schema additions (Phase 2 drawings/sticky notes, Phase 3 flashcards/review logs, Phase 4 AI notes/transcript enrichments) will increment `db.version(N)` with explicit `.upgrade()` handlers so existing user data is always preserved seamlessly.
