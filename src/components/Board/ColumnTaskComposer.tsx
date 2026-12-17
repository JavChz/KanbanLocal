import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Plus, Tag, X } from 'lucide-react';
import type { Task } from '../../types/kanban';
import { useKanbanStore } from '../../store/useKanbanStore';
import {
  buildTagColorMap,
  extractActiveHashtagToken,
  getAllTagSummaries,
  getTagSuggestions,
  getTagVisualStyle,
  normalizeTagName,
  removeHashtagToken,
  type TagSummary,
} from '../../utils/tags';

interface ColumnTaskComposerProps {
  onSave: (title: string, tags?: string[]) => void;
  onCancel: () => void;
  placeholder?: string;
  dropdownPlacement?: 'top' | 'bottom';
}

const EMPTY_TAG_SUMMARIES: TagSummary[] = [];

export const ColumnTaskComposer: React.FC<ColumnTaskComposerProps> = ({
  onSave,
  onCancel,
  placeholder,
  dropdownPlacement = 'bottom',
}) => {
  const { t } = useTranslation();
  const managedTags = useKanbanStore((s) => s.tags);

  const [taskTitle, setTaskTitle] = useState('');
  const [caretPos, setCaretPos] = useState<number>(0);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [taskSnapshot, setTaskSnapshot] = useState<readonly Task[] | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [isPopoverDismissed, setIsPopoverDismissed] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const hasHash = taskTitle.includes('#');

  const allTagSummaries = useMemo(
    () =>
      hasHash && taskSnapshot
        ? getAllTagSummaries(taskSnapshot, managedTags)
        : EMPTY_TAG_SUMMARIES,
    [hasHash, taskSnapshot, managedTags]
  );

  const tagColorMap = useMemo(
    () => buildTagColorMap(managedTags),
    [managedTags]
  );

  const activeToken = useMemo(
    () => (hasHash ? extractActiveHashtagToken(taskTitle, caretPos) : null),
    [hasHash, taskTitle, caretPos]
  );

  const suggestions = useMemo(() => {
    if (!activeToken) return EMPTY_TAG_SUMMARIES;
    return getTagSuggestions(activeToken.query, allTagSummaries, selectedTags).slice(0, 7);
  }, [activeToken, allTagSummaries, selectedTags]);

  const cleanTokenQuery = activeToken ? normalizeTagName(activeToken.query) : '';
  const isAlreadySelected = useMemo(
    () =>
      Boolean(cleanTokenQuery) &&
      selectedTags.some((tag) => tag.toLowerCase() === cleanTokenQuery.toLowerCase()),
    [cleanTokenQuery, selectedTags]
  );
  const hasExactExisting = useMemo(
    () =>
      Boolean(cleanTokenQuery) &&
      allTagSummaries.some((tag) => tag.name.toLowerCase() === cleanTokenQuery.toLowerCase()),
    [cleanTokenQuery, allTagSummaries]
  );

  const canCreateNew = Boolean(cleanTokenQuery) && !isAlreadySelected && !hasExactExisting;
  const totalItems = suggestions.length + (canCreateNew ? 1 : 0);
  const isDropdownOpen = Boolean(activeToken) && !isPopoverDismissed && totalItems > 0;
  const boundedActiveIndex =
    activeIndex >= 0 && activeIndex < totalItems ? activeIndex : -1;

  const insertTagFromToken = useCallback(
    (rawTagName: string) => {
      const clean = normalizeTagName(rawTagName);
      if (!clean) return;

      const canonical =
        allTagSummaries.find((item) => item.name.toLowerCase() === clean.toLowerCase())?.name ??
        clean;

      setSelectedTags((prev) => {
        if (prev.some((existing) => existing.toLowerCase() === canonical.toLowerCase())) {
          return prev;
        }
        return [...prev, canonical];
      });

      if (activeToken) {
        const { nextText, nextCaret } = removeHashtagToken(
          taskTitle,
          activeToken.tokenStart,
          activeToken.tokenEnd
        );
        setTaskTitle(nextText);
        setCaretPos(nextCaret);
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.setSelectionRange(nextCaret, nextCaret);
        });
      } else {
        inputRef.current?.focus();
      }

      setActiveIndex(-1);
      setIsPopoverDismissed(false);
    },
    [activeToken, allTagSummaries, taskTitle]
  );

  const handleCloseOrSave = useCallback(() => {
    if (taskTitle.trim()) {
      onSave(taskTitle.trim(), selectedTags.length > 0 ? selectedTags : undefined);
      onCancel();
    } else {
      onCancel();
    }
  }, [taskTitle, selectedTags, onSave, onCancel]);

  const handleCloseOrSaveRef = useRef(handleCloseOrSave);
  useEffect(() => {
    handleCloseOrSaveRef.current = handleCloseOrSave;
  }, [handleCloseOrSave]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (formRef.current && !formRef.current.contains(event.target as Node)) {
        handleCloseOrSaveRef.current();
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isDropdownOpen && boundedActiveIndex >= 0) {
      if (boundedActiveIndex < suggestions.length) {
        insertTagFromToken(suggestions[boundedActiveIndex].name);
      } else if (canCreateNew) {
        insertTagFromToken(cleanTokenQuery);
      }
      return;
    }

    if (taskTitle.trim()) {
      onSave(taskTitle.trim(), selectedTags.length > 0 ? selectedTags : undefined);
      setTaskTitle('');
      setCaretPos(0);
      setSelectedTags([]);
      setTaskSnapshot(null);
      setActiveIndex(-1);
      setIsPopoverDismissed(false);
      inputRef.current?.focus();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextValue = e.target.value;
    const nextCaret = e.target.selectionStart ?? nextValue.length;
    setTaskTitle(nextValue);
    setCaretPos(nextCaret);
    setIsPopoverDismissed(false);

    if (nextValue.includes('#')) {
      const snapshot = taskSnapshot ?? useKanbanStore.getState().tasks;
      if (taskSnapshot === null) {
        setTaskSnapshot(snapshot);
      }
      const token = extractActiveHashtagToken(nextValue, nextCaret);
      if (token) {
        const summaries = getAllTagSummaries(snapshot, managedTags);
        const nextSuggestions = getTagSuggestions(token.query, summaries, selectedTags);
        setActiveIndex(nextSuggestions.length > 0 ? 0 : -1);
      } else {
        setActiveIndex(-1);
      }
    } else if (activeIndex !== -1) {
      setActiveIndex(-1);
    }
  };

  const syncCaretIfHashtag = (e: React.SyntheticEvent<HTMLInputElement>) => {
    if (!hasHash) return;
    const nextCaret = e.currentTarget.selectionStart ?? taskTitle.length;
    if (nextCaret !== caretPos) {
      setCaretPos(nextCaret);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isDropdownOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1 >= totalItems ? 0 : prev + 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
        return;
      }
      if (e.key === 'Tab' && totalItems > 0) {
        e.preventDefault();
        const idx = boundedActiveIndex >= 0 ? boundedActiveIndex : 0;
        if (idx < suggestions.length) {
          insertTagFromToken(suggestions[idx].name);
        } else if (canCreateNew) {
          insertTagFromToken(cleanTokenQuery);
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsPopoverDismissed(true);
        setActiveIndex(-1);
        return;
      }
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  };

  const handleTriggerTagHash = () => {
    const needsLeadingSpace = taskTitle.length > 0 && !/\s$/.test(taskTitle);
    const nextValue = `${taskTitle}${needsLeadingSpace ? ' #' : '#'}`;
    const nextCaret = nextValue.length;
    const snapshot = useKanbanStore.getState().tasks;
    setTaskSnapshot(snapshot);
    setTaskTitle(nextValue);
    setCaretPos(nextCaret);
    setIsPopoverDismissed(false);
    const summaries = getAllTagSummaries(snapshot, managedTags);
    const nextSuggestions = getTagSuggestions('', summaries, selectedTags);
    setActiveIndex(nextSuggestions.length > 0 ? 0 : -1);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  };

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      className="relative flex flex-col gap-2 p-2.5 rounded-xl border border-[var(--project-color,var(--color-blue-500))]/35 bg-white/85 dark:bg-slate-900/70 shadow-xs animate-composer-in"
    >
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          value={taskTitle}
          onChange={handleInputChange}
          onClick={syncCaretIfHashtag}
          onKeyUp={syncCaretIfHashtag}
          placeholder={placeholder || t('task_title')}
          className="glass-input w-full px-3 py-1.5 rounded-lg text-xs"
          onKeyDown={handleKeyDown}
          autoFocus
          required
        />

        {isDropdownOpen && (
          <div
            role="listbox"
            aria-label={t('tag_suggestions', 'Tag suggestions')}
            className={`absolute left-0 right-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-white/10 shadow-xl z-[var(--z-popover)] max-h-44 overflow-y-auto p-1 flex flex-col gap-0.5 ${
              dropdownPlacement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
            }`}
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
                    insertTagFromToken(item.name);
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
                  insertTagFromToken(cleanTokenQuery);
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
                    tag: cleanTokenQuery,
                    defaultValue: `Create "#${cleanTokenQuery}"`,
                  })}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {selectedTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedTags.map((tag) => {
            const visual = getTagVisualStyle(tagColorMap.get(tag.toLowerCase()));
            return (
              <span
                key={tag}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-3xs font-semibold border ${visual.badge}`}
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setSelectedTags((prev) => prev.filter((item) => item !== tag));
                  }}
                  aria-label={`${t('remove', 'Remove')} ${tag}`}
                  className="hover:text-rose-500 rounded-full cursor-pointer inline-flex items-center justify-center"
                >
                  <X size={9} />
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              handleTriggerTagHash();
            }}
            className="p-1 rounded-md text-slate-400 hover:text-[var(--project-color,var(--color-blue-500))] hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            title={t('add_tag_hint', 'Add tag (#tag)')}
            aria-label={t('add_tag_hint', 'Add tag (#tag)')}
          >
            <Tag size={12} />
          </button>
          <span className="text-3xs text-slate-400 dark:text-slate-500 select-none">
            #tag · Enter · Esc
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-md text-slate-400 hover:text-rose-500 hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            aria-label={t('cancel')}
          >
            <X size={14} />
          </button>
          <button
            type="submit"
            className="p-1 rounded-md text-slate-400 hover:text-[var(--project-color,var(--color-blue-500))] hover:bg-slate-200/50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
            aria-label={t('add_task')}
          >
            <Check size={14} />
          </button>
        </div>
      </div>
    </form>
  );
};
