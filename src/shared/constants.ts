import type { HighlightColor, HighlightColorConfig, MarginPreferences } from './types';

export const HIGHLIGHT_COLORS: HighlightColorConfig[] = [
  {
    id: 'yellow',
    label: 'Important',
    bg: 'rgba(254, 240, 138, 0.72)',
    border: '#EAB308',
    swatch: '#FDE047',
    darkBg: 'rgba(202, 138, 4, 0.36)',
  },
  {
    id: 'green',
    label: 'Understood',
    bg: 'rgba(187, 247, 208, 0.72)',
    border: '#16A34A',
    swatch: '#86EFAC',
    darkBg: 'rgba(22, 163, 74, 0.34)',
  },
  {
    id: 'blue',
    label: 'Definition or concept',
    bg: 'rgba(191, 219, 254, 0.76)',
    border: '#2563EB',
    swatch: '#93C5FD',
    darkBg: 'rgba(37, 99, 235, 0.34)',
  },
  {
    id: 'pink',
    label: 'Doubt or clarification',
    bg: 'rgba(251, 207, 232, 0.76)',
    border: '#DB2777',
    swatch: '#F9A8D4',
    darkBg: 'rgba(219, 39, 119, 0.34)',
  },
  {
    id: 'orange',
    label: 'Action item',
    bg: 'rgba(254, 215, 170, 0.78)',
    border: '#EA580C',
    swatch: '#FDBA74',
    darkBg: 'rgba(234, 88, 12, 0.34)',
  },
  {
    id: 'purple',
    label: 'Revisit later',
    bg: 'rgba(233, 213, 255, 0.78)',
    border: '#9333EA',
    swatch: '#D8B4FE',
    darkBg: 'rgba(147, 51, 234, 0.34)',
  },
];

export const HIGHLIGHT_COLOR_MAP: Record<HighlightColor, HighlightColorConfig> =
  HIGHLIGHT_COLORS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<HighlightColor, HighlightColorConfig>,
  );

export const DEFAULT_COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'Important',
  green: 'Understood',
  blue: 'Definition or concept',
  pink: 'Doubt or clarification',
  orange: 'Action item',
  purple: 'Revisit later',
};

export const DEFAULT_PREFERENCES: MarginPreferences = {
  annotationModeEnabled: true,
  disabledDomains: [],
  showFloatingButton: true,
  floatingButtonY: 42,
  floatingButtonMinimized: false,
  sidebarWidth: 380,
  colorLabels: { ...DEFAULT_COLOR_LABELS },
  readingPrefs: {
    theme: 'light',
    fontSize: 18,
    lineHeight: 1.75,
    contentWidth: 740,
    hideImages: false,
  },
};

export const PREFERENCES_STORAGE_KEY = 'margin_preferences_v1';

export const STATUS_LABELS = {
  to_read: 'To Read',
  reading: 'Reading',
  completed: 'Completed',
  needs_revision: 'Needs Revision',
  archived: 'Archived',
} as const;
