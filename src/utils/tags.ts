import type { TagDefinition, Task } from '../types/kanban';

export const TAG_COLORS = [
  'slate',
  'red',
  'orange',
  'amber',
  'emerald',
  'blue',
  'indigo',
  'violet',
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

export interface TagVisualStyle {
  dot: string;
  badge: string;
  swatch?: string;
}

export const TAG_COLOR_STYLES: Record<TagColor, { dot: string; badge: string; swatch: string }> = {
  slate: {
    dot: 'bg-slate-500',
    badge: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
    swatch: 'bg-slate-500',
  },
  red: {
    dot: 'bg-rose-500',
    badge: 'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/25',
    swatch: 'bg-rose-500',
  },
  orange: {
    dot: 'bg-orange-500',
    badge: 'bg-orange-500/12 text-orange-700 dark:text-orange-300 border-orange-500/25',
    swatch: 'bg-orange-500',
  },
  amber: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
    swatch: 'bg-amber-500',
  },
  emerald: {
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    swatch: 'bg-emerald-500',
  },
  blue: {
    dot: 'bg-blue-500',
    badge: 'bg-blue-500/12 text-blue-700 dark:text-blue-300 border-blue-500/25',
    swatch: 'bg-blue-500',
  },
  indigo: {
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    swatch: 'bg-indigo-500',
  },
  violet: {
    dot: 'bg-violet-500',
    badge: 'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
    swatch: 'bg-violet-500',
  },
};

export const DEFAULT_TAG_STYLE: TagVisualStyle = {
  dot: 'bg-slate-400 dark:bg-slate-500',
  badge: 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-white/8',
};

export function isTagColor(value: unknown): value is TagColor {
  return typeof value === 'string' && (TAG_COLORS as readonly string[]).includes(value);
}

export function getTagVisualStyle(color?: string): TagVisualStyle {
  if (isTagColor(color)) {
    return TAG_COLOR_STYLES[color];
  }
  return DEFAULT_TAG_STYLE;
}

export function normalizeTagName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.charCodeAt(0) !== 35) {
    return trimmed;
  }
  return trimmed.replace(/^#+/, '').trim();
}

export interface TagSummary {
  name: string;
  color?: string;
  count: number;
  isManaged: boolean;
  id?: string;
}

export function getAllTagSummaries(
  tasks: readonly Task[],
  managedTags: readonly TagDefinition[] = []
): TagSummary[] {
  const byLower = new Map<string, TagSummary>();

  for (const def of managedTags) {
    const clean = normalizeTagName(def.name);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!byLower.has(key)) {
      byLower.set(key, {
        name: clean,
        color: isTagColor(def.color) ? def.color : undefined,
        count: 0,
        isManaged: true,
        id: def.id,
      });
    }
  }

  for (const task of tasks) {
    if (!task.tags || task.tags.length === 0) continue;
    const seenInTask = new Set<string>();
    for (const rawTag of task.tags) {
      const clean = normalizeTagName(rawTag);
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seenInTask.has(key)) continue;
      seenInTask.add(key);

      const existing = byLower.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        byLower.set(key, {
          name: clean,
          color: undefined,
          count: 1,
          isManaged: false,
        });
      }
    }
  }

  return Array.from(byLower.values()).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
}

export function buildTagColorMap(managedTags: readonly TagDefinition[] = []): Map<string, string> {
  const map = new Map<string, string>();
  for (const tag of managedTags) {
    const clean = normalizeTagName(tag.name);
    if (clean && isTagColor(tag.color)) {
      map.set(clean.toLowerCase(), tag.color);
    }
  }
  return map;
}

export function getTagSuggestions(
  query: string,
  allTags: readonly TagSummary[],
  excludeTags: readonly string[] = []
): TagSummary[] {
  const excludeLower = new Set(excludeTags.map((t) => normalizeTagName(t).toLowerCase()));
  const normalizedQuery = normalizeTagName(query).toLowerCase();

  const available = allTags.filter(
    (tag) => !excludeLower.has(tag.name.toLowerCase())
  );

  if (!normalizedQuery) {
    return [...available].sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }

  const matched = available.filter((tag) =>
    tag.name.toLowerCase().includes(normalizedQuery)
  );

  const getRank = (name: string): number => {
    const lower = name.toLowerCase();
    if (lower === normalizedQuery) return 0;
    if (lower.startsWith(normalizedQuery)) return 1;
    return 2;
  };

  return matched.sort((a, b) => {
    const rankDiff = getRank(a.name) - getRank(b.name);
    if (rankDiff !== 0) return rankDiff;
    if (b.count !== a.count) return b.count - a.count;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });
}

export interface ActiveHashtagToken {
  tokenStart: number;
  tokenEnd: number;
  query: string;
}

export function extractActiveHashtagToken(
  text: string,
  caretPos: number
): ActiveHashtagToken | null {
  const clampedCaret = Math.max(0, Math.min(caretPos, text.length));
  const beforeCaret = text.slice(0, clampedCaret);
  const match = beforeCaret.match(/(?:^|\s)(#[^\s#]*)$/);
  if (!match) return null;

  const hashToken = match[1];
  const tokenStart = clampedCaret - hashToken.length;
  let tokenEnd = clampedCaret;
  while (tokenEnd < text.length && !/\s/.test(text[tokenEnd])) {
    tokenEnd++;
  }

  return {
    tokenStart,
    tokenEnd,
    query: hashToken.slice(1),
  };
}

export function removeHashtagToken(
  text: string,
  tokenStart: number,
  tokenEnd: number
): { nextText: string; nextCaret: number } {
  const before = text.slice(0, tokenStart);
  const after = text.slice(tokenEnd);

  let nextText: string;
  let nextCaret: number;

  if (before.endsWith(' ') && after.startsWith(' ')) {
    nextText = before + after.slice(1);
    nextCaret = before.length;
  } else if (before.length === 0 && after.startsWith(' ')) {
    nextText = after.replace(/^\s+/, '');
    nextCaret = 0;
  } else if (after.length === 0 && before.endsWith(' ')) {
    nextText = before.replace(/\s+$/, '');
    nextCaret = nextText.length;
  } else {
    nextText = before + after;
    nextCaret = before.length;
  }

  return { nextText, nextCaret };
}
