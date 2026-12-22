import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  BookmarkPlus,
  ExternalLink,
  FileUp,
  Globe,
  Highlighter,
  LayoutDashboard,
  PanelRight,
  Settings,
  StickyNote,
} from 'lucide-react';
import { repository } from '../db/repository';
import { DEFAULT_PREFERENCES } from '../shared/constants';
import {
  getPreferences,
  isDomainDisabled,
  updatePreferences,
} from '../shared/preferences';
import type { DocumentWithCounts, MarginPreferences } from '../shared/types';
import { extractDomain, formatRelativeDate, isEligibleWebUrl } from '../shared/url';

export const PopupApp: React.FC = () => {
  const [prefs, setPrefs] = useState<MarginPreferences>(DEFAULT_PREFERENCES);
  const [activeTab, setActiveTab] = useState<chrome.tabs.Tab | null>(null);
  const [pageHighlightCount, setPageHighlightCount] = useState(0);
  const [pageNoteCount, setPageNoteCount] = useState(0);
  const [recentDocs, setRecentDocs] = useState<DocumentWithCounts[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [showQuickSettings, setShowQuickSettings] = useState(false);

  const eligible = isEligibleWebUrl(activeTab?.url);
  const currentDomain = activeTab?.url ? extractDomain(activeTab.url) : '';
  const siteDisabled = eligible && isDomainDisabled(prefs, currentDomain);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg((p) => (p === msg ? null : p)), 2200);
  };

  useEffect(() => {
    async function init() {
      const [loadedPrefs, docs, tabs] = await Promise.all([
        getPreferences(),
        repository.listDocuments(),
        chrome.tabs.query({ active: true, currentWindow: true }),
      ]);
      setPrefs(loadedPrefs);
      setRecentDocs(docs.slice(0, 4));
      const tab = tabs[0] ?? null;
      setActiveTab(tab);

      if (tab?.url && isEligibleWebUrl(tab.url)) {
        const doc = await repository.findWebpageByUrl(tab.url);
        if (doc) {
          const anns = await repository.getAnnotationsForDocument(doc.id);
          setPageHighlightCount(
            anns.filter(
              (a) => a.type === 'highlight' || a.type === 'underline' || a.type === 'strikethrough',
            ).length,
          );
          setPageNoteCount(
            anns.filter((a) => a.type === 'document_note' || a.note.trim().length > 0).length,
          );
        }
      }
    }
    init();
  }, []);

  const sendTabCommand = async (message: Record<string, unknown>) => {
    if (!activeTab?.id || !eligible) {
      flash('Open a regular webpage to use page tools.');
      return null;
    }
    try {
      return await chrome.tabs.sendMessage(activeTab.id, message);
    } catch {
      flash('Reload the webpage once so Margin can attach.');
      return null;
    }
  };

  const toggleAnnotationMode = async () => {
    const next = await updatePreferences({
      annotationModeEnabled: !prefs.annotationModeEnabled,
    });
    setPrefs(next);
  };

  const toggleDisableSite = async () => {
    if (!currentDomain) return;
    const normalized = currentDomain.toLowerCase();
    const nextDomains = siteDisabled
      ? prefs.disabledDomains.filter((d) => d.toLowerCase() !== normalized)
      : [...prefs.disabledDomains, normalized];
    const next = await updatePreferences({ disabledDomains: nextDomains });
    setPrefs(next);
    flash(siteDisabled ? `Enabled Margin on ${currentDomain}` : `Disabled Margin on ${currentDomain}`);
  };

  const handleSaveCurrentPage = async () => {
    const res = await sendTabCommand({ type: 'SAVE_CURRENT_PAGE' });
    if (res) {
      const docs = await repository.listDocuments();
      setRecentDocs(docs.slice(0, 4));
      flash('Saved webpage to Margin library');
    }
  };

  const openExtensionPage = (path: string) => {
    chrome.tabs.create({ url: chrome.runtime.getURL(path) });
    window.close();
  };

  const openDocument = (doc: DocumentWithCounts) => {
    if (doc.type === 'html') {
      openExtensionPage(`reader.html?docId=${encodeURIComponent(doc.id)}`);
    } else {
      chrome.tabs.create({ url: doc.url });
      window.close();
    }
  };

  return (
    <div className="w-[348px] bg-[#FAF8F5] text-[#1F2428] select-none">
      {/* Header */}
      <div className="px-4 py-3 bg-white border-b border-[#E6E1D9] flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <img src="icons/icon32.png" alt="Margin" className="w-5 h-5 rounded" />
            <span className="font-semibold text-[15px] tracking-tight">Margin</span>
          </div>
          <p className="text-[11px] text-[#5F666D] mt-0.5">Read. Highlight. Remember.</p>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer" title="Toggle annotation mode">
          <span className="text-[11px] font-medium text-[#5F666D]">
            {prefs.annotationModeEnabled ? 'Active' : 'Paused'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.annotationModeEnabled}
            onClick={toggleAnnotationMode}
            className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
              prefs.annotationModeEnabled ? 'bg-[#0F766E]' : 'bg-[#CFC8BC]'
            }`}
          >
            <span
              className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                prefs.annotationModeEnabled ? 'translate-x-4' : 'translate-x-0'
              }`}
            />
          </button>
        </label>
      </div>

      {/* Active Page Stats */}
      <div className="px-4 py-3 border-b border-[#E6E1D9]">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[11.5px] font-medium text-[#5F666D] truncate">
            {eligible ? activeTab?.title || currentDomain : 'Browser / Extension Page'}
          </span>
          {eligible && (
            <button
              type="button"
              onClick={toggleDisableSite}
              className={`text-[10.5px] px-2 py-0.5 rounded-full border shrink-0 ${
                siteDisabled
                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                  : 'border-[#E6E1D9] bg-white text-[#5F666D] hover:text-[#1F2428]'
              }`}
            >
              {siteDisabled ? 'Enable site' : 'Disable site'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-white border border-[#E6E1D9] px-3 py-2 flex items-center gap-2.5">
            <Highlighter className="w-4 h-4 text-[#0F766E] shrink-0" />
            <div>
              <div className="text-base font-semibold leading-none">{pageHighlightCount}</div>
              <div className="text-[11px] text-[#5F666D] mt-0.5">Highlights</div>
            </div>
          </div>
          <div className="rounded-lg bg-white border border-[#E6E1D9] px-3 py-2 flex items-center gap-2.5">
            <StickyNote className="w-4 h-4 text-[#0F766E] shrink-0" />
            <div>
              <div className="text-base font-semibold leading-none">{pageNoteCount}</div>
              <div className="text-[11px] text-[#5F666D] mt-0.5">Notes</div>
            </div>
          </div>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="p-3 grid grid-cols-2 gap-2 border-b border-[#E6E1D9]">
        <button
          type="button"
          disabled={!eligible}
          onClick={handleSaveCurrentPage}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-[#E6E1D9] hover:border-[#0F766E] text-[12.5px] font-medium disabled:opacity-45 text-left"
        >
          <BookmarkPlus className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>Save Webpage</span>
        </button>

        <button
          type="button"
          disabled={!eligible}
          onClick={async () => {
            await sendTabCommand({ type: 'TOGGLE_SIDEBAR', open: true });
            window.close();
          }}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-[#E6E1D9] hover:border-[#0F766E] text-[12.5px] font-medium disabled:opacity-45 text-left"
        >
          <PanelRight className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>Open Sidebar</span>
        </button>

        <button
          type="button"
          disabled={!eligible}
          onClick={async () => {
            await sendTabCommand({ type: 'TOGGLE_READING_MODE' });
            window.close();
          }}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-[#E6E1D9] hover:border-[#0F766E] text-[12.5px] font-medium disabled:opacity-45 text-left"
        >
          <BookOpen className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>Reading Mode</span>
        </button>

        <button
          type="button"
          onClick={() => openExtensionPage('dashboard.html?import=1')}
          className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-[#E6E1D9] hover:border-[#0F766E] text-[12.5px] font-medium text-left"
        >
          <FileUp className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span>Import HTML</span>
        </button>

        <button
          type="button"
          onClick={() => openExtensionPage('dashboard.html')}
          className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[13px] font-medium transition-colors"
        >
          <LayoutDashboard className="w-4 h-4" />
          <span>Open Knowledge Dashboard</span>
        </button>
      </div>

      {/* Recently Accessed Documents */}
      <div className="px-4 py-3 border-b border-[#E6E1D9]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F666D]">
            Recently Accessed
          </span>
          <button
            type="button"
            onClick={() => setShowQuickSettings((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] text-[#5F666D] hover:text-[#0F766E]"
          >
            <Settings className="w-3.5 h-3.5" /> Settings
          </button>
        </div>

        {showQuickSettings && (
          <div className="mb-3 p-2.5 rounded-lg bg-white border border-[#E6E1D9] space-y-2 text-xs">
            <label className="flex items-center justify-between cursor-pointer">
              <span>Floating Margin button</span>
              <input
                type="checkbox"
                checked={prefs.showFloatingButton}
                onChange={async (e) => {
                  const next = await updatePreferences({ showFloatingButton: e.target.checked });
                  setPrefs(next);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => openExtensionPage('dashboard.html?tab=settings')}
              className="text-[11.5px] text-[#0F766E] hover:underline font-medium"
            >
              Open full settings & colour meanings →
            </button>
          </div>
        )}

        {recentDocs.length === 0 ? (
          <p className="text-xs text-[#8A9199] py-2">
            No saved documents yet. Highlight any webpage or import an HTML file to start your library.
          </p>
        ) : (
          <div className="space-y-1.5">
            {recentDocs.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => openDocument(doc)}
                className="w-full text-left px-2.5 py-2 rounded-lg bg-white hover:bg-[#E6F4F1]/60 border border-[#E6E1D9] flex items-center justify-between gap-2 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {doc.type === 'html' ? (
                    <BookOpen className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-[#5F666D] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium truncate text-[#1F2428]">
                      {doc.title}
                    </div>
                    <div className="text-[10.5px] text-[#8A9199]">
                      {doc.highlightCount} highlights · {formatRelativeDate(doc.lastOpenedAt)}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-3 h-3 text-[#8A9199] shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="px-4 py-2 bg-[#1F2428] text-white text-[11.5px] text-center">
          {statusMsg}
        </div>
      )}
    </div>
  );
};
