import { describe, expect, it } from 'vitest';
import type { TagDefinition, Task } from '../../types/kanban';
import {
  extractActiveHashtagToken,
  getAllTagSummaries,
  getTagSuggestions,
  normalizeTagName,
  removeHashtagToken,
} from '../tags';

function makeTask(id: string, tags: string[] = []): Task {
  return {
    id,
    title: `Task ${id}`,
    projectId: 'proj-1',
    status: 'TODO',
    tags,
  };
}

describe('tag utilities', () => {
  it('normalizes tag names by trimming whitespace and leading hashes', () => {
    expect(normalizeTagName('  #backend  ')).toBe('backend');
    expect(normalizeTagName('###UI/UX')).toBe('UI/UX');
    expect(normalizeTagName('   ')).toBe('');
  });

  it('builds deduplicated tag summaries uniting managed tags and task tags', () => {
    const managed: TagDefinition[] = [
      { id: 'tag-1', name: 'Backend', color: 'blue' },
      { id: 'tag-2', name: 'Unused', color: 'emerald' },
    ];
    const tasks: Task[] = [
      makeTask('t1', ['backend', 'Backend', 'urgent']),
      makeTask('t2', ['backend', 'frontend']),
      makeTask('t3', ['frontend']),
    ];

    const summaries = getAllTagSummaries(tasks, managed);
    expect(summaries).toEqual([
      { id: 'tag-1', name: 'Backend', color: 'blue', count: 2, isManaged: true },
      { name: 'frontend', color: undefined, count: 2, isManaged: false },
      { id: 'tag-2', name: 'Unused', color: 'emerald', count: 0, isManaged: true },
      { name: 'urgent', color: undefined, count: 1, isManaged: false },
    ]);
  });

  it('ranks tag suggestions by exact, prefix, substring, usage count, and excludes attached tags', () => {
    const allTags = [
      { name: 'ui', count: 1, isManaged: true },
      { name: 'ux-design', count: 5, isManaged: false },
      { name: 'api-ui', count: 10, isManaged: false },
      { name: 'frontend', count: 8, isManaged: false },
    ];

    expect(getTagSuggestions('', allTags, ['frontend']).map((t) => t.name)).toEqual([
      'api-ui',
      'ux-design',
      'ui',
    ]);

    expect(getTagSuggestions('ui', allTags).map((t) => t.name)).toEqual([
      'ui',
      'api-ui',
    ]);

    expect(getTagSuggestions('#u', allTags, ['ui']).map((t) => t.name)).toEqual([
      'ux-design',
      'api-ui',
    ]);
  });

  it('extracts active hashtag tokens at caret and removes them cleanly', () => {
    const text = 'Fix login #back bug';
    const token = extractActiveHashtagToken(text, 15);
    expect(token).toEqual({
      tokenStart: 10,
      tokenEnd: 15,
      query: 'back',
    });

    expect(extractActiveHashtagToken('Issue #123 ', 11)).toBeNull();
    expect(extractActiveHashtagToken('foo#bar', 7)).toBeNull();

    expect(removeHashtagToken(text, 10, 15)).toEqual({
      nextText: 'Fix login bug',
      nextCaret: 10,
    });
    expect(removeHashtagToken('#back Fix login', 0, 5)).toEqual({
      nextText: 'Fix login',
      nextCaret: 0,
    });
    expect(removeHashtagToken('Fix login #back', 10, 15)).toEqual({
      nextText: 'Fix login',
      nextCaret: 9,
    });
  });
});
