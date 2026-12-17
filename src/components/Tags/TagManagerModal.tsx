import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Pencil,
  Plus,
  Search,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { ConfirmModal } from '../ui/ConfirmModal';
import { useKanbanStore } from '../../store/useKanbanStore';
import { toast } from '../../store/useToastStore';
import {
  TAG_COLORS,
  TAG_COLOR_STYLES,
  getAllTagSummaries,
  getTagVisualStyle,
  normalizeTagName,
  type TagSummary,
} from '../../utils/tags';

interface TagManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type TagSortMode = 'name_asc' | 'name_desc' | 'count_desc' | 'count_asc' | 'color';

const TagManagerModalInner: React.FC<TagManagerModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();
  const tasks = useKanbanStore((s) => s.tasks);
  const managedTags = useKanbanStore((s) => s.tags);
  const upsertTag = useKanbanStore((s) => s.upsertTag);
  const renameTag = useKanbanStore((s) => s.renameTag);
  const deleteTag = useKanbanStore((s) => s.deleteTag);

  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState<string | undefined>(undefined);
  const [createError, setCreateError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [sortMode, setSortMode] = useState<TagSortMode>('name_asc');

  const [editingTagName, setEditingTagName] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState<string | undefined>(undefined);

  const [pendingDeleteTag, setPendingDeleteTag] = useState<TagSummary | null>(null);

  const allTagSummaries = useMemo(
    () => getAllTagSummaries(tasks, managedTags),
    [tasks, managedTags]
  );

  const displayedTags = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? allTagSummaries.filter((tag) => tag.name.toLowerCase().includes(q))
      : allTagSummaries;

    if (sortMode === 'name_asc') {
      return filtered;
    }

    const copy = [...filtered];
    if (sortMode === 'name_desc') {
      return copy.sort((a, b) =>
        b.name.localeCompare(a.name, undefined, { sensitivity: 'base' })
      );
    }
    if (sortMode === 'count_desc') {
      return copy.sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
    }
    if (sortMode === 'count_asc') {
      return copy.sort((a, b) => {
        if (a.count !== b.count) return a.count - b.count;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
    }

    // sortMode === 'color'
    const colorOrder = (color?: string) => {
      if (!color) return TAG_COLORS.length;
      const idx = (TAG_COLORS as readonly string[]).indexOf(color);
      return idx === -1 ? TAG_COLORS.length : idx;
    };
    return copy.sort((a, b) => {
      const diff = colorOrder(a.color) - colorOrder(b.color);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
  }, [allTagSummaries, search, sortMode]);

  const handleCreateTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeTagName(newName);
    if (!clean) return;

    const alreadyExists = allTagSummaries.some(
      (tag) => tag.name.toLowerCase() === clean.toLowerCase()
    );
    if (alreadyExists) {
      setCreateError(t('tag_already_exists', 'A tag with this name already exists.'));
      return;
    }

    upsertTag(clean, newColor);
    setNewName('');
    setNewColor(undefined);
    setCreateError(null);
    toast.success(t('tag_created', { tag: clean }));
  };

  const handleStartEdit = (tag: TagSummary) => {
    setEditingTagName(tag.name);
    setEditName(tag.name);
    setEditColor(tag.color);
  };

  const handleCancelEdit = () => {
    setEditingTagName(null);
    setEditName('');
    setEditColor(undefined);
  };

  const editCleanName = normalizeTagName(editName);
  const editMergeTarget = useMemo(() => {
    if (!editingTagName || !editCleanName) return null;
    if (editCleanName.toLowerCase() === editingTagName.toLowerCase()) return null;
    return (
      allTagSummaries.find(
        (tag) => tag.name.toLowerCase() === editCleanName.toLowerCase()
      ) ?? null
    );
  }, [editingTagName, editCleanName, allTagSummaries]);

  const handleSaveEdit = (oldName: string) => {
    const clean = normalizeTagName(editName);
    if (!clean) return;

    renameTag(oldName, clean, editColor, true);
    if (editMergeTarget) {
      toast.success(
        t('tag_merged_toast', { from: oldName, to: clean })
      );
    } else if (oldName !== clean) {
      toast.success(
        t('tag_renamed_toast', { from: oldName, to: clean })
      );
    } else {
      toast.success(t('tag_updated_toast', { tag: clean }));
    }
    handleCancelEdit();
  };

  const handleRequestDelete = (tag: TagSummary) => {
    if (tag.count === 0) {
      deleteTag(tag.name);
      if (editingTagName?.toLowerCase() === tag.name.toLowerCase()) {
        handleCancelEdit();
      }
      toast.info(t('tag_deleted_toast', { tag: tag.name }));
      return;
    }
    setPendingDeleteTag(tag);
  };

  const handleConfirmDelete = () => {
    if (!pendingDeleteTag) return;
    const deletedName = pendingDeleteTag.name;
    deleteTag(deletedName);
    if (editingTagName?.toLowerCase() === deletedName.toLowerCase()) {
      handleCancelEdit();
    }
    setPendingDeleteTag(null);
    toast.info(t('tag_deleted_toast', { tag: deletedName }));
  };

  const renderColorSwatches = (
    selectedColor: string | undefined,
    onSelect: (color: string | undefined) => void
  ) => (
    <div className="flex items-center gap-1.5 flex-wrap">
      <button
        type="button"
        onClick={() => onSelect(undefined)}
        title={t('default_color', 'Default')}
        aria-label={t('default_color', 'Default')}
        className={`w-5 h-5 rounded-full border flex items-center justify-center cursor-pointer transition-transform ${
          !selectedColor
            ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900 scale-110 bg-slate-200 dark:bg-slate-700 border-slate-400 dark:border-slate-500'
            : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 hover:scale-105'
        }`}
      >
        {!selectedColor && <Check size={10} className="text-slate-700 dark:text-slate-200" />}
      </button>
      {TAG_COLORS.map((colorKey) => {
        const isSelected = selectedColor === colorKey;
        return (
          <button
            key={colorKey}
            type="button"
            onClick={() => onSelect(colorKey)}
            title={colorKey}
            aria-label={colorKey}
            className={`w-5 h-5 rounded-full flex items-center justify-center cursor-pointer transition-transform ${
              TAG_COLOR_STYLES[colorKey].swatch
            } ${
              isSelected
                ? 'ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-slate-900 scale-110'
                : 'opacity-80 hover:opacity-100 hover:scale-105'
            }`}
          >
            {isSelected && <Check size={10} className="text-white" strokeWidth={3} />}
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={t('tag_manager', 'Tag Manager')}
        size="lg"
      >
        <div className="flex flex-col gap-4 text-left">
          {/* Create Tag Form */}
          <form
            onSubmit={handleCreateTag}
            className="p-3.5 rounded-xl border border-slate-200/80 dark:border-white/8 bg-slate-50/80 dark:bg-slate-950/30 flex flex-col gap-3"
          >
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex-1 relative">
                <TagIcon
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder={t('new_tag_placeholder', 'New tag name...')}
                  aria-label={t('new_tag_placeholder', 'New tag name...')}
                  className="glass-input w-full h-9 pl-8 pr-3 rounded-lg text-xs"
                />
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={!normalizeTagName(newName)}
                className="flex items-center justify-center gap-1.5 h-9 px-3.5 shrink-0"
              >
                <Plus size={14} />
                <span>{t('create', 'Create')}</span>
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-2xs font-medium text-slate-500 dark:text-slate-400">
                  {t('project_color', 'Color')}:
                </span>
                {renderColorSwatches(newColor, setNewColor)}
              </div>
              {normalizeTagName(newName) && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold border ${
                    getTagVisualStyle(newColor).badge
                  }`}
                >
                  #{normalizeTagName(newName)}
                </span>
              )}
            </div>

            {createError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {createError}
              </p>
            )}
          </form>

          {/* Search & Sort Bar */}
          {allTagSummaries.length > 0 && (
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('search_tags', 'Search tags...')}
                  className="glass-input w-full h-8 pl-8 pr-7 rounded-lg text-xs"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <select
                aria-label={t('sort_by', 'Sort by')}
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as TagSortMode)}
                className="glass-input h-8 px-2.5 rounded-lg text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer shrink-0"
              >
                <option value="name_asc" className="bg-white dark:bg-slate-900">
                  {t('sort_name_asc', 'Name (A–Z)')}
                </option>
                <option value="name_desc" className="bg-white dark:bg-slate-900">
                  {t('sort_name_desc', 'Name (Z–A)')}
                </option>
                <option value="count_desc" className="bg-white dark:bg-slate-900">
                  {t('sort_count_desc', 'Most used')}
                </option>
                <option value="count_asc" className="bg-white dark:bg-slate-900">
                  {t('sort_count_asc', 'Least used')}
                </option>
                <option value="color" className="bg-white dark:bg-slate-900">
                  {t('sort_color', 'Color')}
                </option>
              </select>
            </div>
          )}

          {/* Tags List */}
          <div className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
            {allTagSummaries.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                {t('no_tags_yet', 'No tags yet. Create one above or add tags to any task.')}
              </div>
            ) : displayedTags.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                {t('no_tags_match', 'No matching tags')}
              </div>
            ) : (
              displayedTags.map((tag) => {
                const isEditing = editingTagName === tag.name;
                const visual = getTagVisualStyle(tag.color);

                if (isEditing) {
                  return (
                    <div
                      key={tag.name}
                      className="p-3 rounded-xl border border-blue-500/40 bg-blue-500/[0.04] dark:bg-blue-500/[0.08] flex flex-col gap-2.5"
                    >
                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEdit(tag.name);
                            } else if (e.key === 'Escape') {
                              e.preventDefault();
                              e.stopPropagation();
                              handleCancelEdit();
                            }
                          }}
                          className="glass-input flex-1 h-8 px-2.5 rounded-lg text-xs"
                          autoFocus
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={handleCancelEdit}
                          >
                            {t('cancel')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={!editCleanName}
                            onClick={() => handleSaveEdit(tag.name)}
                          >
                            {editMergeTarget ? t('merge', 'Merge') : t('save')}
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {renderColorSwatches(editColor, setEditColor)}
                        {editMergeTarget && (
                          <span className="text-2xs font-medium text-amber-700 dark:text-amber-300">
                            {t('tag_merge_hint', {
                              target: editMergeTarget.name,
                              defaultValue: `Will merge into #${editMergeTarget.name}`,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={tag.name}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-200/70 dark:border-white/8 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border truncate max-w-[200px] ${visual.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${visual.dot}`} />
                        <span className="truncate">#{tag.name}</span>
                      </span>
                      <span className="text-2xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {t('tag_task_count', { count: tag.count })}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(tag)}
                        title={t('edit_tag', 'Edit tag')}
                        aria-label={`${t('edit_tag', 'Edit tag')} ${tag.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRequestDelete(tag)}
                        title={t('delete_tag', 'Delete tag')}
                        aria-label={`${t('delete_tag', 'Delete tag')} ${tag.name}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-200/70 dark:border-white/8">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('close', 'Close')}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(pendingDeleteTag)}
        onClose={() => setPendingDeleteTag(null)}
        onConfirm={handleConfirmDelete}
        title={t('delete_tag', 'Delete tag')}
        message={
          pendingDeleteTag
            ? t('confirm_delete_tag', {
                tag: pendingDeleteTag.name,
                count: pendingDeleteTag.count,
              })
            : ''
        }
        confirmText={t('delete')}
      />
    </>
  );
};

export const TagManagerModal: React.FC<TagManagerModalProps> = (props) => {
  const [mounted, setMounted] = useState(props.isOpen);
  const [prevOpen, setPrevOpen] = useState(props.isOpen);

  if (props.isOpen !== prevOpen) {
    setPrevOpen(props.isOpen);
    if (props.isOpen) {
      setMounted(true);
    }
  }

  useEffect(() => {
    if (props.isOpen || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), 160);
    return () => window.clearTimeout(timer);
  }, [props.isOpen, mounted]);

  if (!mounted) return null;
  return <TagManagerModalInner {...props} />;
};
