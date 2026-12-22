import { DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY } from './constants';
import type { MarginPreferences } from './types';

function mergePreferences(raw: Partial<MarginPreferences> | undefined): MarginPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };
  return {
    ...DEFAULT_PREFERENCES,
    ...raw,
    colorLabels: {
      ...DEFAULT_PREFERENCES.colorLabels,
      ...(raw.colorLabels ?? {}),
    },
    readingPrefs: {
      ...DEFAULT_PREFERENCES.readingPrefs,
      ...(raw.readingPrefs ?? {}),
    },
    disabledDomains: Array.isArray(raw.disabledDomains) ? raw.disabledDomains : [],
  };
}

export async function getPreferences(): Promise<MarginPreferences> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const res = await chrome.storage.local.get(PREFERENCES_STORAGE_KEY);
    return mergePreferences(res[PREFERENCES_STORAGE_KEY] as Partial<MarginPreferences> | undefined);
  }
  try {
    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    return mergePreferences(raw ? (JSON.parse(raw) as Partial<MarginPreferences>) : undefined);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function updatePreferences(
  patch: Partial<MarginPreferences>,
): Promise<MarginPreferences> {
  const current = await getPreferences();
  const next = mergePreferences({
    ...current,
    ...patch,
    colorLabels: patch.colorLabels
      ? { ...current.colorLabels, ...patch.colorLabels }
      : current.colorLabels,
    readingPrefs: patch.readingPrefs
      ? { ...current.readingPrefs, ...patch.readingPrefs }
      : current.readingPrefs,
  });

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [PREFERENCES_STORAGE_KEY]: next });
  } else {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function onPreferencesChanged(cb: (prefs: MarginPreferences) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ) => {
    if (areaName === 'local' && changes[PREFERENCES_STORAGE_KEY]) {
      cb(mergePreferences(changes[PREFERENCES_STORAGE_KEY].newValue as Partial<MarginPreferences>));
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function isDomainDisabled(prefs: MarginPreferences, domain: string): boolean {
  const normalized = domain.toLowerCase().replace(/^www\./, '');
  return prefs.disabledDomains.some((d) => d.toLowerCase().replace(/^www\./, '') === normalized);
}
