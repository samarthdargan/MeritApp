const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'fbclid',
  'gclid',
  'dclid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'ref',
  'ref_src',
  'si',
]);

export function normalizeUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('margin-local://')) return rawUrl;

  try {
    const u = new URL(rawUrl);
    const protocol = u.protocol.toLowerCase();
    const host = u.host.toLowerCase();

    // Normalize pathname: collapse trailing slash except root
    let pathname = u.pathname || '/';
    if (pathname.length > 1 && pathname.endsWith('/')) {
      pathname = pathname.slice(0, -1);
    }

    // Keep meaningful query params sorted alphabetically, strip tracking params
    const kept: [string, string][] = [];
    u.searchParams.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (!TRACKING_PARAMS.has(lower) && !lower.startsWith('utm_')) {
        kept.push([key, value]);
      }
    });
    kept.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    const search = kept.length
      ? '?' + kept.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&')
      : '';

    // Preserve SPA hash routes like #/docs/intro, strip plain section anchors like #section-2
    const hash = u.hash && u.hash.startsWith('#/') ? u.hash : '';

    return `${protocol}//${host}${pathname}${search}${hash}`;
  } catch {
    return rawUrl.trim();
  }
}

export function extractDomain(rawUrl: string): string {
  if (!rawUrl) return 'Local HTML';
  if (rawUrl.startsWith('margin-local://')) return 'Local HTML';
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'file:') return 'Local File';
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return 'Unknown';
  }
}

export function isEligibleWebUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  return (
    rawUrl.startsWith('http://') ||
    rawUrl.startsWith('https://') ||
    rawUrl.startsWith('file://')
  );
}

export function formatRelativeDate(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: new Date(timestamp).getFullYear() === new Date().getFullYear() ? undefined : 'numeric',
  });
}

export function estimateReadingTime(text: string): { wordCount: number; minutes: number } {
  const trimmed = text.trim();
  if (!trimmed) return { wordCount: 0, minutes: 1 };
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(wordCount / 220));
  return { wordCount, minutes };
}

export function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
