import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useKanbanStore } from '../store/useKanbanStore';
import type { Task, TaskStatus, ProjectBackground } from '../types/kanban';
import { Column } from '../components/Board/Column';
import { TaskCardVisual } from '../components/Board/TaskCard';
import { TaskModal } from '../components/Board/TaskModal';
import { BoardHeader } from '../components/Board/BoardHeader';
import { EditProjectModal } from '../components/Board/EditProjectModal';
import { ProjectArchiveModal } from '../components/Board/ProjectArchiveModal';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  closestCenter,
  closestCorners,
  pointerWithin,
  rectIntersection,
  getFirstCollision,
  DragOverlay,
} from '@dnd-kit/core';
import type {
  CollisionDetection,
  DragStartEvent,
  DragOverEvent,
  DragEndEvent,
  UniqueIdentifier,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useTranslation } from 'react-i18next';
import { useDragStore } from '../store/useDragStore';
import { toast } from '../store/useToastStore';
import { resolveProjectColorVar } from '../utils/colors';
import { buildTagColorMap } from '../utils/tags';

const COLUMN_IDS = new Set<UniqueIdentifier>(['TODO', 'IN_PROGRESS', 'DONE']);

export const BoardView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t } = useTranslation();

  const tasks = useKanbanStore((s) => s.tasks);
  const projects = useKanbanStore((s) => s.projects);
  const managedTags = useKanbanStore((s) => s.tags);
  const setLastOpenedProject = useKanbanStore((s) => s.setLastOpenedProject);
  const addTask = useKanbanStore((s) => s.addTask);
  const moveAndReorderTask = useKanbanStore((s) => s.moveAndReorderTask);
  const updateProject = useKanbanStore((s) => s.updateProject);
  const deleteProject = useKanbanStore((s) => s.deleteProject);
  const updateTask = useKanbanStore((s) => s.updateTask);
  const prioritizeTasks = useKanbanStore((s) => s.prioritizeTasks);

  const project = projects.find((p) => p.id === id);
  const projectExists = Boolean(project);

  // Modal states
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [isEditProjectOpen, setIsEditProjectOpen] = useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [activeCardWidth, setActiveCardWidth] = useState<number | undefined>(undefined);

  const tagColorMap = useMemo(
    () => buildTagColorMap(managedTags),
    [managedTags]
  );

  const tasksByStatus = useMemo(() => {
    const todo: Task[] = [];
    const inProgress: Task[] = [];
    const done: Task[] = [];
    if (!id) {
      return { TODO: todo, IN_PROGRESS: inProgress, DONE: done };
    }
    for (const task of tasks) {
      if (task.projectId === id && !task.archived) {
        if (task.status === 'TODO') todo.push(task);
        else if (task.status === 'IN_PROGRESS') inProgress.push(task);
        else if (task.status === 'DONE') done.push(task);
      }
    }
    return { TODO: todo, IN_PROGRESS: inProgress, DONE: done };
  }, [tasks, id]);

  const handleAddNewTask = useCallback(
    (title: string, status: TaskStatus, position?: 'top' | 'bottom', tags?: string[]) => {
      if (!id) return;
      addTask(
        {
          title,
          status,
          projectId: id,
          description: '',
          tags: tags ?? [],
          links: [],
        },
        position
      );
    },
    [id, addTask]
  );

  const handleArchiveAllDone = useCallback(() => {
    if (!id) return;
    const currentTasks = useKanbanStore.getState().tasks;
    const doneTasks = currentTasks.filter(
      (t) => t.projectId === id && t.status === 'DONE' && !t.archived
    );
    if (doneTasks.length === 0) return;

    const archivedIds = doneTasks.map((t) => t.id);
    archivedIds.forEach((taskId) => {
      updateTask(taskId, { archived: true });
    });

    toast.info(t('archived_count', { count: archivedIds.length }), {
      duration: 5000,
      action: {
        label: t('unarchive', 'Restore'),
        onClick: () => {
          archivedIds.forEach((taskId) => {
            updateTask(taskId, { archived: false });
          });
        },
      },
    });
  }, [id, updateTask, t]);

  const handleTaskClick = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
    setIsTaskModalOpen(true);
  }, []);

  const handleSaveProject = useCallback(
    (data: {
      name: string;
      color: string;
      background: ProjectBackground;
      customId?: string;
      description?: string;
      deadline?: string;
    }) => {
      if (!id) return;
      updateProject(
        id,
        data.name,
        data.color,
        data.background,
        data.customId,
        data.description,
        data.deadline
      );
    },
    [id, updateProject]
  );

  const handleDeleteProject = useCallback(
    (transferToProjectId?: string) => {
      if (!id) return;
      deleteProject(id, transferToProjectId);
      navigate('/');
    },
    [id, deleteProject, navigate]
  );

  const handleCloseTaskModal = useCallback(() => {
    setIsTaskModalOpen(false);
    setSelectedTaskId(null);
    setSearchParams(
      (prev) => {
        if (!prev.has('task')) return prev;
        const newParams = new URLSearchParams(prev);
        newParams.delete('task');
        return newParams;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const handlePrioritizeBoard = useCallback(() => {
    if (id) prioritizeTasks(id);
  }, [id, prioritizeTasks]);

  const handlePrioritizeTodo = useCallback(() => {
    if (id) prioritizeTasks(id, 'TODO');
  }, [id, prioritizeTasks]);

  const handlePrioritizeInProgress = useCallback(() => {
    if (id) prioritizeTasks(id, 'IN_PROGRESS');
  }, [id, prioritizeTasks]);

  const handlePrioritizeDone = useCallback(() => {
    if (id) prioritizeTasks(id, 'DONE');
  }, [id, prioritizeTasks]);

  const handleOpenArchive = useCallback(() => setIsArchiveOpen(true), []);
  const handleCloseArchive = useCallback(() => setIsArchiveOpen(false), []);
  const handleOpenEdit = useCallback(() => setIsEditProjectOpen(true), []);
  const handleCloseEdit = useCallback(() => setIsEditProjectOpen(false), []);
  const handleSelectArchivedTask = useCallback((task: Task) => {
    setSelectedTaskId(task.id);
    setIsTaskModalOpen(true);
  }, []);

  // Derive task modal selection cleanly from either explicit click or ?task= param
  const taskIdParam = searchParams.get('task');
  const hasMatchingParamTask = Boolean(
    taskIdParam && tasks.some((t) => t.id === taskIdParam)
  );
  const effectiveTaskId = isTaskModalOpen ? selectedTaskId : hasMatchingParamTask ? taskIdParam : null;
  const selectedTask = effectiveTaskId ? tasks.find((t) => t.id === effectiveTaskId) ?? null : null;
  const effectiveTaskModalOpen = (isTaskModalOpen || hasMatchingParamTask) && Boolean(selectedTask);

  // Update lastOpenedProject on mount/id change or project existence change
  useEffect(() => {
    if (id && projectExists) {
      setLastOpenedProject(id);
    } else if (id && !projectExists) {
      if (useKanbanStore.getState().lastOpenedProject === id) {
        setLastOpenedProject(null);
      }
      navigate('/', { replace: true });
    }
  }, [id, projectExists, setLastOpenedProject, navigate]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const lastCoordRef = React.useRef<{ x: number; y: number } | null>(null);
  const lastOverIdRef = React.useRef<UniqueIdentifier | null>(null);
  const recentlyMovedToNewContainerRef = React.useRef(false);
  const moveCooldownRafRef = React.useRef<number | null>(null);
  const lastCrossColumnMoveRef = React.useRef<{
    taskId: string;
    from: TaskStatus;
    to: TaskStatus;
    time: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (moveCooldownRafRef.current !== null) {
        window.cancelAnimationFrame(moveCooldownRafRef.current);
        moveCooldownRafRef.current = null;
      }
    };
  }, []);

  // Stable multi-column collision strategy: prevents corner-shift ping-pong across variable-height columns
  const collisionDetectionStrategy = useCallback<CollisionDetection>(
    (args) => {
      const pointerCollisions = pointerWithin(args);
      const intersections =
        pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
      let overId = getFirstCollision(intersections, 'id');

      if (overId == null && args.pointerCoordinates) {
        const px = args.pointerCoordinates.x;
        let bestColumnId: UniqueIdentifier | null = null;
        let bestDist = Infinity;
        for (const container of args.droppableContainers) {
          if (!COLUMN_IDS.has(container.id)) continue;
          const rect = args.droppableRects.get(container.id);
          if (!rect) continue;
          const dist = px < rect.left ? rect.left - px : px > rect.right ? px - rect.right : 0;
          if (dist < bestDist) {
            bestDist = dist;
            bestColumnId = container.id;
          }
        }
        overId = bestColumnId;
      }

      if (overId != null) {
        if (COLUMN_IDS.has(overId)) {
          const latestTasks = useKanbanStore.getState().tasks;
          const containerTaskIds = new Set<UniqueIdentifier>();
          for (const task of latestTasks) {
            if (task.projectId === id && !task.archived && task.status === overId) {
              containerTaskIds.add(task.id);
            }
          }
          if (containerTaskIds.size > 0) {
            const containerDroppables = args.droppableContainers.filter(
              (container) =>
                container.id !== args.active.id && containerTaskIds.has(container.id)
            );
            if (containerDroppables.length > 0) {
              const closestInColumn = closestCenter({
                ...args,
                droppableContainers: containerDroppables,
              });
              if (closestInColumn.length > 0) {
                overId = closestInColumn[0].id;
              }
            }
          }
        }

        lastOverIdRef.current = overId;
        return [{ id: overId }];
      }

      if (recentlyMovedToNewContainerRef.current) {
        lastOverIdRef.current = args.active.id;
      }

      if (lastOverIdRef.current != null) {
        return [{ id: lastOverIdRef.current }];
      }

      return closestCorners(args);
    },
    [id]
  );

  // Track pointer while dragging to detect hover over sidebar projects
  useEffect(() => {
    if (!activeId) return;

    const getProjectIdAtPoint = (x: number, y: number): string | null => {
      if (typeof document.elementsFromPoint !== 'function') {
        const el = document.elementFromPoint(x, y);
        return (
          el?.getAttribute('data-project-drop-id') ||
          el?.closest('[data-project-drop-id]')?.getAttribute('data-project-drop-id') ||
          null
        );
      }
      const elements = document.elementsFromPoint(x, y);
      for (const el of elements) {
        const projId =
          el.getAttribute('data-project-drop-id') ||
          el.closest('[data-project-drop-id]')?.getAttribute('data-project-drop-id');
        if (projId) return projId;
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      lastCoordRef.current = { x: e.clientX, y: e.clientY };
      const targetProjectId = getProjectIdAtPoint(e.clientX, e.clientY);
      const validDropTargetId = targetProjectId && targetProjectId !== id ? targetProjectId : null;

      if (validDropTargetId !== useDragStore.getState().hoveredProjectId) {
        useDragStore.getState().setHoveredProject(validDropTargetId);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      lastCoordRef.current = { x: e.clientX, y: e.clientY };
      const targetProjectId = getProjectIdAtPoint(e.clientX, e.clientY);
      const validDropTargetId = targetProjectId && targetProjectId !== id ? targetProjectId : null;
      if (validDropTargetId) {
        useDragStore.getState().setHoveredProject(validDropTargetId);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true });
    window.addEventListener('pointerup', handlePointerUp, { capture: true, passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove, { capture: true });
      window.removeEventListener('pointerup', handlePointerUp, { capture: true });
    };
  }, [activeId, id]);

  if (!project || !id) return null;

  const resetDragGuards = () => {
    recentlyMovedToNewContainerRef.current = false;
    lastCrossColumnMoveRef.current = null;
    lastOverIdRef.current = null;
    if (moveCooldownRafRef.current !== null) {
      window.cancelAnimationFrame(moveCooldownRafRef.current);
      moveCooldownRafRef.current = null;
    }
  };

  const handleDragStart = (event: DragStartEvent) => {
    resetDragGuards();
    const taskId = event.active.id as string;
    setActiveId(taskId);
    setActiveCardWidth(event.active.rect.current.initial?.width);
    useDragStore.getState().setDraggedTask(taskId, id);
  };

  // Only perform cross-column transitions in onDragOver with oscillation guards to avoid layout-shift loops
  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over || recentlyMovedToNewContainerRef.current) return;

    const activeTaskId = active.id as string;
    const overId = over.id as string;
    if (activeTaskId === overId) return;

    const latestTasks = useKanbanStore.getState().tasks;
    const activeTask = latestTasks.find((t) => t.id === activeTaskId);
    if (!activeTask) return;

    const isOverColumn = overId === 'TODO' || overId === 'IN_PROGRESS' || overId === 'DONE';
    const targetStatus: TaskStatus | undefined = isOverColumn
      ? (overId as TaskStatus)
      : latestTasks.find((t) => t.id === overId)?.status;

    if (!targetStatus || activeTask.status === targetStatus) return;

    const now = performance.now();
    const pointerX = lastCoordRef.current?.x ?? 0;
    const pointerY = lastCoordRef.current?.y ?? 0;
    const lastMove = lastCrossColumnMoveRef.current;

    if (
      lastMove &&
      lastMove.taskId === activeTaskId &&
      lastMove.from === targetStatus &&
      lastMove.to === activeTask.status &&
      now - lastMove.time < 160 &&
      Math.hypot(pointerX - lastMove.x, pointerY - lastMove.y) < 12
    ) {
      return;
    }

    recentlyMovedToNewContainerRef.current = true;
    lastCrossColumnMoveRef.current = {
      taskId: activeTaskId,
      from: activeTask.status,
      to: targetStatus,
      time: now,
      x: pointerX,
      y: pointerY,
    };

    moveAndReorderTask(activeTaskId, overId, id);

    if (moveCooldownRafRef.current !== null) {
      window.cancelAnimationFrame(moveCooldownRafRef.current);
    }
    moveCooldownRafRef.current = window.requestAnimationFrame(() => {
      recentlyMovedToNewContainerRef.current = false;
      moveCooldownRafRef.current = null;
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const getProjectIdAtPoint = (x: number, y: number): string | null => {
      if (typeof document.elementsFromPoint !== 'function') {
        const el = document.elementFromPoint(x, y);
        return (
          el?.getAttribute('data-project-drop-id') ||
          el?.closest('[data-project-drop-id]')?.getAttribute('data-project-drop-id') ||
          null
        );
      }
      const elements = document.elementsFromPoint(x, y);
      for (const el of elements) {
        const projId =
          el.getAttribute('data-project-drop-id') ||
          el.closest('[data-project-drop-id]')?.getAttribute('data-project-drop-id');
        if (projId) return projId;
      }
      return null;
    };

    let targetProjectId = useDragStore.getState().hoveredProjectId;

    if (!targetProjectId && lastCoordRef.current) {
      const candidateId = getProjectIdAtPoint(lastCoordRef.current.x, lastCoordRef.current.y);
      if (candidateId && candidateId !== id) {
        targetProjectId = candidateId;
      }
    }

    if (!targetProjectId && event.activatorEvent) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawEvent = (event.activatorEvent as any).nativeEvent || event.activatorEvent;
      if (typeof rawEvent.clientX === 'number') {
        const dropX = rawEvent.clientX + (event.delta?.x || 0);
        const dropY = rawEvent.clientY + (event.delta?.y || 0);
        const candidateId = getProjectIdAtPoint(dropX, dropY);
        if (candidateId && candidateId !== id) {
          targetProjectId = candidateId;
        }
      }
    }

    const currentTaskId = activeId || useDragStore.getState().draggedTaskId;
    const latestState = useKanbanStore.getState();

    if (currentTaskId && targetProjectId && targetProjectId !== id) {
      const targetProject = latestState.projects.find((p) => p.id === targetProjectId);
      const taskToMove = latestState.tasks.find((t) => t.id === currentTaskId);

      if (targetProject && taskToMove) {
        updateTask(currentTaskId, { projectId: targetProjectId });
        toast.success(
          t('task_moved_to_project', { task: taskToMove.title, project: targetProject.name }),
          {
            action: {
              label: t('view', 'View'),
              onClick: () => navigate(`/project/${targetProjectId}`),
            },
          }
        );
      }
    } else if (event.over && event.active.id !== event.over.id) {
      moveAndReorderTask(event.active.id as string, event.over.id as string, id);
    }

    resetDragGuards();
    setActiveId(null);
    setActiveCardWidth(undefined);
    lastCoordRef.current = null;
    useDragStore.getState().clearDrag();
  };

  const handleDragCancel = () => {
    resetDragGuards();
    setActiveId(null);
    setActiveCardWidth(undefined);
    lastCoordRef.current = null;
    useDragStore.getState().clearDrag();
  };

  const activeOverlayTask = activeId ? tasks.find((t) => t.id === activeId) : null;
  const projectColorVar = resolveProjectColorVar(project.color);

  return (
    <div
      className="flex flex-col gap-5 h-full animate-fade-in"
      style={projectColorVar ? ({ '--project-color': projectColorVar } as React.CSSProperties) : undefined}
    >
      {/* Board Header Banner */}
      <BoardHeader
        project={project}
        onOpenArchive={handleOpenArchive}
        onOpenEdit={handleOpenEdit}
        onPrioritize={handlePrioritizeBoard}
      />

      {/* Board Drag and Drop Content */}
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetectionStrategy}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="flex-1 flex flex-col md:flex-row gap-5 w-full items-stretch md:items-start overflow-x-auto pb-4">
          <Column
            status="TODO"
            title={t('todo')}
            tasks={tasksByStatus.TODO}
            tagColorMap={tagColorMap}
            onTaskClick={handleTaskClick}
            onAddTask={handleAddNewTask}
            onPrioritize={handlePrioritizeTodo}
          />
          <Column
            status="IN_PROGRESS"
            title={t('in_progress')}
            tasks={tasksByStatus.IN_PROGRESS}
            tagColorMap={tagColorMap}
            onTaskClick={handleTaskClick}
            onAddTask={handleAddNewTask}
            onPrioritize={handlePrioritizeInProgress}
          />
          <Column
            status="DONE"
            title={t('done')}
            tasks={tasksByStatus.DONE}
            tagColorMap={tagColorMap}
            onTaskClick={handleTaskClick}
            onAddTask={handleAddNewTask}
            onArchiveAllDone={handleArchiveAllDone}
            onPrioritize={handlePrioritizeDone}
          />
        </div>

        {createPortal(
          <DragOverlay
            zIndex={80}
            dropAnimation={{
              duration: 180,
              easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="pointer-events-none"
            style={{ pointerEvents: 'none' }}
          >
            {activeOverlayTask ? (
              <div
                style={{
                  ...(activeCardWidth ? { width: `${activeCardWidth}px` } : {}),
                  ...(projectColorVar ? { '--project-color': projectColorVar } : {}),
                } as React.CSSProperties}
              >
                <TaskCardVisual task={activeOverlayTask} tagColorMap={tagColorMap} isOverlay />
              </div>
            ) : null}
          </DragOverlay>,
          document.body
        )}
      </DndContext>

      {/* Task Details Modal */}
      <TaskModal
        task={selectedTask}
        isOpen={effectiveTaskModalOpen}
        onClose={handleCloseTaskModal}
      />

      {/* Edit Project Modal */}
      <EditProjectModal
        project={project}
        isOpen={isEditProjectOpen}
        onClose={handleCloseEdit}
        onSave={handleSaveProject}
        onDelete={handleDeleteProject}
      />

      {/* Project Archive Modal */}
      <ProjectArchiveModal
        projectId={id}
        isOpen={isArchiveOpen}
        onClose={handleCloseArchive}
        onSelectTask={handleSelectArchivedTask}
      />
    </div>
  );
};
