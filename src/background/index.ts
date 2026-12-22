import { repository } from '../db/repository';
import type { BackgroundRequest, BackgroundResponse, PageStateData } from '../shared/messaging';
import { isEligibleWebUrl } from '../shared/url';

async function updateTabBadge(tabId: number | undefined, count: number): Promise<void> {
  if (!tabId) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#0F766E' });
    await chrome.action.setBadgeText({ tabId, text: count > 0 ? String(count) : '' });
  } catch {
    // Tab may have closed
  }
}

async function handleRequest(
  message: BackgroundRequest,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  switch (message.type) {
    case 'GET_PAGE_STATE': {
      const doc = await repository.findWebpageByUrl(message.url);
      if (!doc) {
        await updateTabBadge(sender.tab?.id, 0);
        return { document: null, annotations: [] } satisfies PageStateData;
      }
      const annotations = await repository.getAnnotationsForDocument(doc.id);
      await updateTabBadge(sender.tab?.id, annotations.length);
      return { document: doc, annotations } satisfies PageStateData;
    }

    case 'UPSERT_WEBPAGE': {
      const doc = await repository.upsertWebpage(message.payload);
      const annotations = await repository.getAnnotationsForDocument(doc.id);
      await updateTabBadge(sender.tab?.id, annotations.length);
      return { document: doc, annotations } satisfies PageStateData;
    }

    case 'CREATE_ANNOTATION': {
      const { payload } = message;
      const doc = await repository.upsertWebpage({
        url: payload.url,
        title: payload.title,
        favicon: payload.favicon,
        textContent: payload.textContent,
      });
      const ann = await repository.createAnnotation({
        documentId: doc.id,
        type: payload.annotationType,
        color: payload.color,
        anchor: payload.anchor,
        note: payload.note,
        tags: payload.tags,
        needsRevision: payload.needsRevision,
        isDoubt: payload.isDoubt,
      });
      const annotations = await repository.getAnnotationsForDocument(doc.id);
      await updateTabBadge(sender.tab?.id, annotations.length);
      return { document: doc, annotation: ann, annotations };
    }

    case 'UPDATE_ANNOTATION': {
      const updated = await repository.updateAnnotation(message.id, message.patch);
      return { annotation: updated ?? null };
    }

    case 'DELETE_ANNOTATION': {
      await repository.deleteAnnotation(message.id);
      if (sender.tab?.url) {
        const doc = await repository.findWebpageByUrl(sender.tab.url);
        const count = doc ? (await repository.getAnnotationsForDocument(doc.id)).length : 0;
        await updateTabBadge(sender.tab.id, count);
      }
      return { deleted: true };
    }

    case 'RESTORE_ANNOTATION': {
      const restored = await repository.restoreAnnotation(message.id);
      if (sender.tab?.url) {
        const doc = await repository.findWebpageByUrl(sender.tab.url);
        const count = doc ? (await repository.getAnnotationsForDocument(doc.id)).length : 0;
        await updateTabBadge(sender.tab.id, count);
      }
      return { annotation: restored ?? null };
    }

    case 'UPDATE_SCROLL': {
      await repository.updateDocument(message.documentId, {
        scrollPosition: message.scrollPosition,
        readingProgress: message.readingProgress,
      });
      return { saved: true };
    }

    case 'OPEN_DASHBOARD': {
      const url = chrome.runtime.getURL(
        message.query ? `dashboard.html?${message.query}` : 'dashboard.html',
      );
      await chrome.tabs.create({ url });
      return { opened: true };
    }

    case 'OPEN_READER': {
      const params = new URLSearchParams({ docId: message.documentId });
      if (message.annotationId) params.set('annotationId', message.annotationId);
      const url = chrome.runtime.getURL(`reader.html?${params.toString()}`);
      await chrome.tabs.create({ url });
      return { opened: true };
    }

    default:
      throw new Error(`Unknown background message type.`);
  }
}

chrome.runtime.onMessage.addListener(
  (
    message: BackgroundRequest,
    sender: chrome.runtime.MessageSender,
    sendResponse: (resp: BackgroundResponse) => void,
  ) => {
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }
    handleRequest(message, sender)
      .then((data) => sendResponse({ ok: true, data }))
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        sendResponse({ ok: false, error: msg });
      });
    return true; // keep async message channel open
  },
);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'margin-open-sidebar',
      title: 'Margin: Toggle Annotation Sidebar',
      contexts: ['page', 'selection'],
    });
    chrome.contextMenus.create({
      id: 'margin-open-dashboard',
      title: 'Margin: Open Knowledge Dashboard',
      contexts: ['page', 'selection'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'margin-open-dashboard') {
    chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
  } else if (info.menuItemId === 'margin-open-sidebar' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_SIDEBAR' }).catch(() => {});
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'toggle-sidebar') {
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab?.id && isEligibleWebUrl(activeTab.url)) {
      chrome.tabs.sendMessage(activeTab.id, { type: 'TOGGLE_SIDEBAR' }).catch(() => {});
    }
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && isEligibleWebUrl(tab.url)) {
    const doc = await repository.findWebpageByUrl(tab.url!);
    if (doc) {
      const anns = await repository.getAnnotationsForDocument(doc.id);
      await updateTabBadge(tabId, anns.length);
    } else {
      await updateTabBadge(tabId, 0);
    }
  }
});
