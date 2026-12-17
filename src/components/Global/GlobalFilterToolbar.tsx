import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Search, Settings2, Tag, X } from 'lucide-react';
import type { Project } from '../../types/kanban';
import { getTagVisualStyle, type TagSummary } from '../../utils/tags';

export type TagMatchMode = 'all' | 'any';

interface GlobalFilterToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  projectFilter: string;
  onProjectFilterChange: (value: string) => void;
  priorityFilter: string;
  onPriorityFilterChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  projects: Project[];
  availableTags: TagSummary[];
  selectedTags: string[];
  onToggleTag: (tagName: string) => void;
  onClearTags: () => void;
  tagMatchMode: TagMatchMode;
  onTagMatchModeChange: (mode: TagMatchMode) => void;
  onOpenTagManager: () => void;
  onClearFilters?: () => void;
}

export const GlobalFilterToolbar: React.FC<GlobalFilterToolbarProps> = memo(({
  search,
  onSearchChange,
  projectFilter,
  onProjectFilterChange,
  priorityFilter,
  onPriorityFilterChange,
  statusFilter,
  onStatusFilterChange,
  projects,
  availableTags,
  selectedTags,
  onToggleTag,
  onClearTags,
  tagMatchMode,
  onTagMatchModeChange,
  onOpenTagManager,
  onClearFilters,
}) => {
  const { t } = useTranslation();
  const [isTagMenuOpen, setIsTagMenuOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const tagDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTagMenuOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        tagDropdownRef.current &&
        !tagDropdownRef.current.contains(event.target as Node)
      ) {
        setIsTagMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsTagMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isTagMenuOpen]);

  const filteredMenuTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return availableTags;
    return availableTags.filter((tag) => tag.name.toLowerCase().includes(q));
  }, [availableTags, tagSearch]);

  const selectedLowerSet = useMemo(
    () => new Set(selectedTags.map((tag) => tag.toLowerCase())),
    [selectedTags]
  );

  const statusOptions = [
    { value: 'ALL', label: t('all_statuses') },
    { value: 'TODO', label: t('todo') },
    { value: 'IN_PROGRESS', label: t('in_progress') },
    { value: 'DONE', label: t('done') },
    { value: 'ARCHIVED', label: t('archived') },
  ];

  const priorityOptions = [
    { value: 'ALL', label: t('all_priorities', 'All Priorities') },
    { value: 'urgent_important', label: t('quadrant_1_title', 'Urgent') },
    { value: 'not_urgent_important', label: t('quadrant_2_title', 'Plan') },
    { value: 'urgent_not_important', label: t('quadrant_3_title', 'Delegate') },
    { value: 'not_urgent_not_important', label: t('quadrant_4_title', 'Later') },
    { value: 'none', label: t('unprioritized', 'Unprioritized') },
  ];

  const projectOptions = [
    { value: 'ALL', label: t('all_projects') },
    ...projects.map((p) => ({ value: p.id, label: p.name })),
  ];

  const hasActiveFilters =
    Boolean(search) ||
    projectFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    selectedTags.length > 0;

  const tagButtonLabel =
    selectedTags.length === 0
      ? t('all_tags', 'All Tags')
      : selectedTags.length === 1
      ? `#${selectedTags[0]}`
      : t('tags_selected_count', { count: selectedTags.length });

  return (
    <div
      className={`glass-panel p-3 rounded-xl flex flex-col gap-2.5 ${
        isTagMenuOpen ? 'relative z-[var(--z-sticky)]' : ''
      }`}
    >
      <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
        {/* Search input */}
        <div className="flex-1 min-w-[200px] relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 pointer-events-none"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('search_placeholder')}
            aria-label={t('search')}
            className="glass-input w-full h-9 pl-9 pr-8 rounded-lg text-xs sm:text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-0.5 rounded"
              aria-label={t('clear_filters')}
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Project, Priority, Status & Tag Filter Selectors */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap lg:flex-nowrap items-stretch sm:items-center gap-2.5">
          <select
            aria-label={t('project')}
            value={projectFilter}
            onChange={(e) => onProjectFilterChange(e.target.value)}
            className="glass-input h-9 px-3 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer sm:w-36 xl:w-40"
          >
            {projectOptions.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label={t('priority', 'Priority')}
            value={priorityFilter}
            onChange={(e) => onPriorityFilterChange(e.target.value)}
            className="glass-input h-9 px-3 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer sm:w-36 xl:w-40"
          >
            {priorityOptions.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label={t('status')}
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="glass-input h-9 px-3 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer sm:w-36 xl:w-40"
          >
            {statusOptions.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                {opt.label}
              </option>
            ))}
          </select>

          {/* Tag Filter Multi-Select Popover */}
          <div ref={tagDropdownRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setIsTagMenuOpen((prev) => !prev);
                setTagSearch('');
              }}
              aria-label={t('filter_by_tags', 'Filter by tags')}
              aria-expanded={isTagMenuOpen}
              aria-haspopup="listbox"
              className={`glass-input h-9 px-3 rounded-lg text-xs font-medium cursor-pointer w-full sm:w-36 xl:w-40 flex items-center justify-between gap-2 ${
                selectedTags.length > 0
                  ? 'text-blue-700 dark:text-blue-300 border-blue-500/40'
                  : 'text-slate-800 dark:text-slate-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                <Tag size={13} className="shrink-0 opacity-75" />
                <span className="truncate">{tagButtonLabel}</span>
              </span>
              <ChevronDown
                size={13}
                className={`shrink-0 opacity-65 transition-transform duration-150 ${
                  isTagMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isTagMenuOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-64 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-white/10 shadow-xl z-[var(--z-popover)] overflow-hidden flex flex-col"
                role="dialog"
                aria-label={t('filter_by_tags', 'Filter by tags')}
              >
                {availableTags.length > 5 && (
                  <div className="p-2 border-b border-slate-200/70 dark:border-white/8">
                    <div className="relative">
                      <Search
                        size={12}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={tagSearch}
                        onChange={(e) => setTagSearch(e.target.value)}
                        placeholder={t('search_tags', 'Search tags...')}
                        className="glass-input w-full h-7 pl-7 pr-2 rounded-md text-xs"
                        autoFocus
                      />
                    </div>
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto p-1.5 flex flex-col gap-0.5" role="listbox">
                  {filteredMenuTags.length === 0 ? (
                    <div className="py-5 px-3 text-center text-xs text-slate-400 dark:text-slate-500">
                      {availableTags.length === 0
                        ? t('no_tags_yet', 'No tags yet')
                        : t('no_tags_match', 'No matching tags')}
                    </div>
                  ) : (
                    filteredMenuTags.map((tag) => {
                      const isSelected = selectedLowerSet.has(tag.name.toLowerCase());
                      const visual = getTagVisualStyle(tag.color);
                      return (
                        <button
                          key={tag.name}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => onToggleTag(tag.name)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold'
                              : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                isSelected
                                  ? 'bg-blue-600 border-blue-600 text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {isSelected && <Check size={10} strokeWidth={3} />}
                            </span>
                            <span className={`w-2 h-2 rounded-full shrink-0 ${visual.dot}`} />
                            <span className="truncate">#{tag.name}</span>
                          </span>
                          <span className="text-3xs font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                            {tag.count}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {selectedTags.length >= 2 && (
                  <div className="px-2.5 py-2 border-t border-slate-200/70 dark:border-white/8 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/30">
                    <div className="inline-flex items-center bg-slate-200/70 dark:bg-slate-800 p-0.5 rounded-md">
                      <button
                        type="button"
                        onClick={() => onTagMatchModeChange('all')}
                        className={`px-2 py-0.5 rounded text-3xs font-semibold cursor-pointer transition-colors ${
                          tagMatchMode === 'all'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {t('match_all', 'All')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onTagMatchModeChange('any')}
                        className={`px-2 py-0.5 rounded text-3xs font-semibold cursor-pointer transition-colors ${
                          tagMatchMode === 'any'
                            ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {t('match_any', 'Any')}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={onClearTags}
                      className="text-3xs font-semibold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                    >
                      {t('clear', 'Clear')}
                    </button>
                  </div>
                )}

                <div className="p-1.5 border-t border-slate-200/70 dark:border-white/8 bg-slate-50/60 dark:bg-slate-950/30">
                  <button
                    type="button"
                    onClick={() => {
                      setIsTagMenuOpen(false);
                      onOpenTagManager();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                  >
                    <Settings2 size={12} />
                    <span>{t('manage_tags', 'Manage Tags')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              disabled={!hasActiveFilters}
              className={`h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                hasActiveFilters
                  ? 'text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white hover:bg-slate-900/[0.06] dark:hover:bg-white/[0.08] cursor-pointer'
                  : 'text-slate-400 dark:text-slate-500 opacity-40 cursor-default'
              }`}
            >
              {t('clear_filters')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
