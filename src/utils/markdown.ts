/**
 * Converts Markdown-formatted task descriptions into clean plain text for single-line previews.
 */
export function stripMarkdown(text?: string): string {
  if (!text) return '';
  return text
    .replace(/```[\s\S]*?```/g, (block) =>
      block.replace(/^```[^\n]*\n?/, '').replace(/```$/, '')
    )
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*]\s*\[([ xX])\]\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*(\*{3,}|-{3,}|_{3,})\s*$/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/(\*|_)(.*?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Counts markdown checklist items (`- [ ]` and `- [x]`) in a description.
 */
export function getChecklistProgress(text?: string): { done: number; total: number } {
  if (!text) return { done: 0, total: 0 };
  let total = 0;
  let done = 0;
  const lines = text.split('\n');
  for (const line of lines) {
    const match = line.match(/^\s*[-*]\s*\[([ xX])\]/);
    if (match) {
      total++;
      if (match[1].toLowerCase() === 'x') {
        done++;
      }
    }
  }
  return { done, total };
}

export type DeadlineState = 'overdue' | 'today' | 'soon' | 'normal';

let cachedDayStartMs = 0;
let cachedDayEndMs = 0;

function getLocalTodayMs(): number {
  const nowMs = Date.now();
  if (nowMs >= cachedDayStartMs && nowMs < cachedDayEndMs) {
    return cachedDayStartMs;
  }
  const now = new Date(nowMs);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  cachedDayStartMs = today.getTime();
  cachedDayEndMs = cachedDayStartMs + 24 * 60 * 60 * 1000;
  return cachedDayStartMs;
}

/**
 * Evaluates a YYYY-MM-DD deadline string against the local calendar date.
 */
export function getDeadlineState(deadline?: string, isDone?: boolean): DeadlineState {
  if (!deadline || isDone) return 'normal';
  const match = deadline.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 'normal';

  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const due = new Date(year, month, day);
  if (Number.isNaN(due.getTime())) return 'normal';

  const todayMs = getLocalTodayMs();
  const diffDays = Math.round((due.getTime() - todayMs) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'overdue';
  if (diffDays === 0) return 'today';
  if (diffDays <= 2) return 'soon';
  return 'normal';
}

export interface LinePrefixResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

const CHECKLIST_LINE_RE = /^(\s*)[-*]\s*\[[ xX]\](?:\s+(.*)|\s*)$/;
const PLAIN_BULLET_RE = /^(\s*)[-*]\s+(.*)$/;
const NUMBERED_LINE_RE = /^(\s*)\d+\.\s+(.*)$/;

/**
 * Applies or toggles a line prefix (checklist, numbered list, bullet, heading, quote)
 * across all lines covered by the current textarea selection.
 */
export function applyLinePrefixToSelection(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  prefix: string
): LinePrefixResult {
  const clampedStart = Math.max(0, Math.min(selectionStart, value.length));
  const clampedEnd = Math.max(clampedStart, Math.min(selectionEnd, value.length));
  const adjustedEnd =
    clampedEnd > clampedStart && value[clampedEnd - 1] === '\n'
      ? clampedEnd - 1
      : clampedEnd;

  const blockStart =
    clampedStart === 0 ? 0 : value.lastIndexOf('\n', clampedStart - 1) + 1;
  const nextNewline = value.indexOf('\n', adjustedEnd);
  const blockEnd = nextNewline === -1 ? value.length : nextNewline;

  const lines = value.slice(blockStart, blockEnd).split('\n');
  const hasNonEmptyLine = lines.some((line) => line.trim().length > 0);
  const targetIndices: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines.length === 1 || !hasNonEmptyLine || lines[i].trim().length > 0) {
      targetIndices.push(i);
    }
  }

  if (prefix === '- [ ] ') {
    const allAreChecklists = targetIndices.every((i) => CHECKLIST_LINE_RE.test(lines[i]));
    for (const i of targetIndices) {
      if (allAreChecklists) {
        lines[i] = lines[i].replace(CHECKLIST_LINE_RE, '$1$2');
      } else if (!CHECKLIST_LINE_RE.test(lines[i])) {
        if (PLAIN_BULLET_RE.test(lines[i])) {
          lines[i] = lines[i].replace(PLAIN_BULLET_RE, '$1- [ ] $2');
        } else {
          lines[i] = lines[i].replace(/^(\s*)(.*)$/, '$1- [ ] $2');
        }
      }
    }
  } else if (prefix === '1. ') {
    const allAreNumbered = targetIndices.every((i) => NUMBERED_LINE_RE.test(lines[i]));
    let seq = 1;
    for (const i of targetIndices) {
      if (allAreNumbered) {
        lines[i] = lines[i].replace(NUMBERED_LINE_RE, '$1$2');
      } else if (NUMBERED_LINE_RE.test(lines[i])) {
        lines[i] = lines[i].replace(
          NUMBERED_LINE_RE,
          (_, indent: string, body: string) => `${indent}${seq++}. ${body}`
        );
      } else {
        lines[i] = lines[i].replace(
          /^(\s*)(.*)$/,
          (_, indent: string, body: string) => `${indent}${seq++}. ${body}`
        );
      }
    }
  } else {
    const allHavePrefix = targetIndices.every((i) => lines[i].startsWith(prefix));
    for (const i of targetIndices) {
      if (allHavePrefix) {
        lines[i] = lines[i].slice(prefix.length);
      } else if (!lines[i].startsWith(prefix)) {
        lines[i] = prefix + lines[i];
      }
    }
  }

  const updatedBlock = lines.join('\n');
  const nextValue = value.slice(0, blockStart) + updatedBlock + value.slice(blockEnd);

  if (lines.length === 1) {
    const cursor = blockStart + updatedBlock.length;
    return {
      value: nextValue,
      selectionStart: cursor,
      selectionEnd: cursor,
    };
  }

  return {
    value: nextValue,
    selectionStart: blockStart,
    selectionEnd: blockStart + updatedBlock.length,
  };
}
