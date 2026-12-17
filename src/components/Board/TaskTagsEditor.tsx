import React, { memo, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Tag, Plus, X } from 'lucide-react';
import type { Task } from '../../types/kanban';
import { Button } from '../ui/Button';
import { useKanbanStore } from '../../store/useKanbanStore';
import {
  buildTagColorMap,
  getAllTagSummaries,
  getTagSuggestions,
  getTagVisualStyle,
  isTagColor,
  normalizeTagName,
  type TagSummary,
} from '../../utils/tags';

interface TaskTagsEditorProps {
  tags: string[];
  onChangeTags: (tags: string[]) => void;
}

const EMPTY_TAG_SUMMARIES: TagSummary[] = [];

export const TaskTagsEditor: React.FC<TaskTagsEditorProps> = memo(({
  tags,
  onChangeTags,
}) => {
  const { t } = useTranslation();
  const managedTags = useKanbanStore((s) => s.tags);
  const [newTag, setNewTag] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [taskTagSnapshot, setTaskTagSnapshot] = useState<readonly Task[] | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  const allTagSummaries = useMemo(
    () =>
      isFocused && taskTagSnapshot
        ? getAllTagSummaries(taskTagSnapshot, managedTags)
        : EMPTY_TAG_SUMMARIES,
    [isFocused, taskTagSnapshot, managedTags]
  );

  const tagColorMap = useMemo(
    () => buildTagColorMap(managedTags),
    [managedTags]
  );

  const suggestions = useMemo(
    () => (isFocused ? getTagSuggestions(newTag, allTagSummaries, tags).slice(0, 8) : EMPTY_TAG_SUMMARIES),
    [isFocused, newTag, allTagSummaries, tags]
  );

  const cleanQuery = normalizeTagName(newTag);
  const isAlreadyAttached = useMemo(
    () =>
      Boolean(cleanQuery) &&
      tags.some((existing) => normalizeTagName(existing).toLowerCase() === cleanQuery.toLowerCase()),
    [cleanQuery, tags]
  );

  const hasExactExistingMatch = useMemo(
    () =>
      Boolean(cleanQuery) &&
      allTagSummaries.some((item) => item.name.toLowerCase() === cleanQuery.toLowerCase()),
    [cleanQuery, allTagSummaries]
  );

  const canCreateNew = Boolean(cleanQuery) && !isAlreadyAttached && !hasExactExistingMatch;
  const totalItems = suggestions.length + (canCreateNew ? 1 : 0);
  const isDropdownOpen = isFocused && totalItems > 0;
  const boundedActiveIndex =
    activeIndex >= 0 && activeIndex < totalItems ? activeIndex : -1;

  const addTagValue = (rawName: string) => {
    const clean = normalizeTagName(rawName);
    if (!clean) return;

    const alreadyAttached = tags.some(
      (existing) => normalizeTagName(existing).toLowerCase() === clean.toLowerCase()
    );
    if (alreadyAttached) {
      setNewTag('');
      setActiveIndex(-1);
      return;
    }

    const canonical =
      allTagSummaries.find((item) => item.name.toLowerCase() === clean.toLowerCase())?.name ??
      clean;

    onChangeTags([...tags, canonical]);
    setNewTag('');
    setActiveIndex(-1);
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDropdownOpen && boundedActiveIndex >= 0) {
      if (boundedActiveIndex < suggestions.length) {
        addTagValue(suggestions[boundedActiveIndex].name);
      } else if (canCreateNew) {
        addTagValue(cleanQuery);
      }
      return;
    }
    addTagValue(newTag);
  };

  const handleRemoveTag = (indexToRemove: number) => {
    onChangeTags(tags.filter((_, idx) => idx !== indexToRemove));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1 >= totalItems ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
    } else if (e.key === 'Tab' && totalItems > 0) {
      e.preventDefault();
      const idx = boundedActiveIndex >= 0 ? boundedActiveIndex : 0;
      if (idx < suggestions.length) {
        addTagValue(suggestions[idx].name);
      } else if (canCreateNew) {
        addTagValue(cleanQuery);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsFocused(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
        <Tag size={13} />
        {t('tags')}
      </label>
      <div className="flex flex-wrap gap-1.5 mb-1 max-h-24 overflow-y-auto">
        {tags.map((tag, idx) => {
          const customColor = tagColorMap.size
            ? tagColorMap.get(normalizeTagName(tag).toLowerCase())
            : undefined;
          const hasCustomColor = isTagColor(customColor);
          const visual = getTagVisualStyle(customColor);
          return (
            <span
              key={`${tag}-${idx}`}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                hasCustomColor ? visual.badge : ''
              }`}
              style={
                hasCustomColor
                  ? undefined
                  : {
                      borderColor:
                        'color-mix(in srgb, var(--project-color, var(--color-blue-500)) 30%, transparent)',
                      backgroundColor:
                        'color-mix(in srgb, var(--project-color, var(--color-blue-500)) 10%, transparent)',
                      color: 'var(--project-color, var(--color-blue-600))',
                    }
              }
            >
              {tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(idx)}
                className="hover:text-red-500 rounded-full cursor-pointer inline-flex items-center justify-center"
              >
                <X size={10} />
              </button>
            </span>
          );
        })}
      </div>
      <form onSubmit={handleAddTag} className="flex gap-2 relative">
        <div className="relative flex-1">
          <input
            ref={inputRef}
            type="text"
            value={newTag}
            onFocus={() => {
              setTaskTagSnapshot(useKanbanStore.getState().tasks);
              setIsFocused(true);
            }}
            onBlur={() => {
              setIsFocused(false);
              setActiveIndex(-1);
            }}
            onChange={(e) => {
              setNewTag(e.target.value);
              if (!isFocused) {
                setTaskTagSnapshot(useKanbanStore.getState().tasks);
                setIsFocused(true);
              }
              setActiveIndex(-1);
            }}
            onKeyDown={handleKeyDown}
            placeholder={t('add_tag')}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={isDropdownOpen}
            className="glass-input w-full px-3 py-1.5 rounded-lg text-xs"
          />

          {isDropdownOpen && (
            <div
              role="listbox"
              aria-label={t('tag_suggestions', 'Tag suggestions')}
              className="absolute left-0 right-0 top-full mt-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-white/10 shadow-xl z-[var(--z-popover)] max-h-44 overflow-y-auto p-1 flex flex-col gap-0.5"
            >
              {suggestions.map((item, idx) => {
                const isActive = boundedActiveIndex === idx;
                const visual = getTagVisualStyle(item.color);
                return (
                  <button
                    key={item.name}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      addTagValue(item.name);
                      inputRef.current?.focus();
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${visual.dot}`} />
                      <span className="truncate">#{item.name}</span>
                    </span>
                    <span className="text-3xs font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                      {item.count}
                    </span>
                  </button>
                );
              })}

              {canCreateNew && (
                <button
                  type="button"
                  role="option"
                  aria-selected={boundedActiveIndex === suggestions.length}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    addTagValue(cleanQuery);
                    inputRef.current?.focus();
                  }}
                  className={`w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                    boundedActiveIndex === suggestions.length
                      ? 'bg-blue-500/12 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Plus size={12} className="shrink-0" />
                  <span className="truncate">
                    {t('create_tag_option', {
                      tag: cleanQuery,
                      defaultValue: `Create "#${cleanQuery}"`,
                    })}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
        <Button type="submit" variant="secondary" size="sm">
          <Plus size={14} />
        </Button>
      </form>
    </div>
  );
});
