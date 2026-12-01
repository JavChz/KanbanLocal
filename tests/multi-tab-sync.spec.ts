import { test, expect, type BrowserContext, type Page } from '@playwright/test';

interface StoredTask {
  id: string;
  title: string;
  projectId: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  description?: string;
  tags?: string[];
  links?: string[];
  priority?: string;
}

const DEFAULT_PROJECTS = [{ id: 'proj-1', name: 'Sync Board', color: 'blue-500' }];

async function seedContextState(context: BrowserContext, tasks: StoredTask[]) {
  await context.addInitScript(
    (payload) => {
      if (!localStorage.getItem('__e2e_seeded')) {
        localStorage.setItem('__e2e_seeded', '1');
        localStorage.setItem(
          'kanban-local-storage',
          JSON.stringify({
            state: {
              tasks: payload.tasks,
              projects: payload.projects,
              language: 'en',
              lastOpenedProject: payload.projects[0]?.id ?? null,
            },
            version: 0,
          })
        );
      }
    },
    { tasks, projects: DEFAULT_PROJECTS }
  );
}

async function addTaskInTodo(page: Page, title: string) {
  const todoColumn = page
    .locator('.glass-panel')
    .filter({ has: page.locator('h4', { hasText: 'To Do' }) });
  await todoColumn.locator('button[title="Add Task"]').click();
  const input = page.locator('input[placeholder="Task Title"]');
  await input.fill(title);
  await input.press('Enter');
}

async function deleteTaskViaModal(page: Page, title: string) {
  await page.locator('div.glass-card', { hasText: title }).locator('span').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.locator('button[title="Delete"]').click();
  const confirmDialog = page.getByRole('dialog').last();
  await confirmDialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function readStoredTaskTitles(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('kanban-local-storage');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return (parsed.state?.tasks || []).map((t: StoredTask) => t.title);
  });
}

test.describe('Multi-tab state synchronization', () => {
  test('preserves deletions and additions across Tab A and Tab B without losing data', async ({
    context,
  }) => {
    await seedContextState(context, [
      { id: 't1', title: 'Keep Task', projectId: 'proj-1', status: 'TODO', tags: [], links: [] },
      { id: 't2', title: 'Delete A', projectId: 'proj-1', status: 'TODO', tags: [], links: [] },
      { id: 't3', title: 'Delete B', projectId: 'proj-1', status: 'TODO', tags: [], links: [] },
    ]);

    const pageA = await context.newPage();
    await pageA.goto('/KanbanLocal/#/project/proj-1');
    await expect(pageA.locator('div.glass-card', { hasText: 'Keep Task' })).toBeVisible();

    const pageB = await context.newPage();
    await pageB.goto('/KanbanLocal/#/project/proj-1');
    await expect(pageB.locator('div.glass-card', { hasText: 'Keep Task' })).toBeVisible();

    // 1. Make a change in Tab A
    await addTaskInTodo(pageA, 'From Tab A 1');
    await expect(pageA.locator('div.glass-card', { hasText: 'From Tab A 1' })).toBeVisible();
    await expect(pageB.locator('div.glass-card', { hasText: 'From Tab A 1' })).toBeVisible();

    // 2. Switch to Tab B, delete two tasks and add two new tasks
    await pageB.bringToFront();
    await deleteTaskViaModal(pageB, 'Delete A');
    await deleteTaskViaModal(pageB, 'Delete B');
    await addTaskInTodo(pageB, 'From Tab B 1');
    await addTaskInTodo(pageB, 'From Tab B 2');
    await expect(pageB.locator('div.glass-card', { hasText: 'From Tab B 2' })).toBeVisible();

    // 3. Return to Tab A and add a new item
    await pageA.bringToFront();
    await addTaskInTodo(pageA, 'From Tab A 2');

    // Both tabs and persisted storage must retain all deletions and additions
    for (const page of [pageA, pageB]) {
      await expect(page.locator('div.glass-card', { hasText: 'Delete A' })).toHaveCount(0);
      await expect(page.locator('div.glass-card', { hasText: 'Delete B' })).toHaveCount(0);
      await expect(page.locator('div.glass-card', { hasText: 'Keep Task' })).toBeVisible();
      await expect(page.locator('div.glass-card', { hasText: 'From Tab A 1' })).toBeVisible();
      await expect(page.locator('div.glass-card', { hasText: 'From Tab B 1' })).toBeVisible();
      await expect(page.locator('div.glass-card', { hasText: 'From Tab B 2' })).toBeVisible();
      await expect(page.locator('div.glass-card', { hasText: 'From Tab A 2' })).toBeVisible();
    }

    await pageA.reload();
    const titlesAfterReload = await readStoredTaskTitles(pageA);
    expect(titlesAfterReload).toEqual([
      'From Tab A 2',
      'From Tab B 2',
      'From Tab B 1',
      'From Tab A 1',
      'Keep Task',
    ]);
  });

  test('rebases stale Tab A commits onto unseen localStorage changes without losing data', async ({
    context,
  }) => {
    await seedContextState(context, [
      { id: 't1', title: 'Keep Task', projectId: 'proj-1', status: 'TODO', tags: [], links: [] },
      {
        id: 't2',
        title: 'Delete Offline',
        projectId: 'proj-1',
        status: 'TODO',
        tags: [],
        links: [],
      },
    ]);

    const pageA = await context.newPage();
    await pageA.goto('/KanbanLocal/#/project/proj-1');
    await expect(pageA.locator('div.glass-card', { hasText: 'Delete Offline' })).toBeVisible();

    // Mutate localStorage directly without triggering storage/BroadcastChannel/focus events in Tab A
    await pageA.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      const parsed = JSON.parse(raw!);
      parsed.state.tasks = parsed.state.tasks.filter((t: StoredTask) => t.id !== 't2');
      parsed.state.tasks.push({
        id: 't-offline-b',
        title: 'Tab B Offline Add',
        projectId: 'proj-1',
        status: 'TODO',
        tags: [],
        links: [],
      });
      parsed.meta = {
        revision: 99,
        updatedAt: Date.now(),
        updatedBy: 'other-tab',
        recentOpIds: ['op-offline-b'],
      };
      localStorage.setItem('kanban-local-storage', JSON.stringify(parsed));
    });

    // Confirm Tab A's in-memory UI is still stale prior to committing
    await expect(pageA.locator('div.glass-card', { hasText: 'Delete Offline' })).toBeVisible();
    await expect(pageA.locator('div.glass-card', { hasText: 'Tab B Offline Add' })).toHaveCount(0);

    // Committing a new task in stale Tab A must rebase onto latest storage
    await addTaskInTodo(pageA, 'Tab A Stale Add');

    await expect(pageA.locator('div.glass-card', { hasText: 'Delete Offline' })).toHaveCount(0);
    await expect(pageA.locator('div.glass-card', { hasText: 'Keep Task' })).toBeVisible();
    await expect(pageA.locator('div.glass-card', { hasText: 'Tab B Offline Add' })).toBeVisible();
    await expect(pageA.locator('div.glass-card', { hasText: 'Tab A Stale Add' })).toBeVisible();

    const titles = await readStoredTaskTitles(pageA);
    expect(titles).toEqual(['Tab A Stale Add', 'Keep Task', 'Tab B Offline Add']);
  });

  test('merges concurrent TaskModal edits across two open tabs', async ({ context }) => {
    await seedContextState(context, [
      {
        id: 'task-shared',
        title: 'Shared Modal Task',
        projectId: 'proj-1',
        status: 'TODO',
        description: '',
        tags: [],
        links: [],
      },
    ]);

    const pageA = await context.newPage();
    await pageA.goto('/KanbanLocal/#/project/proj-1');
    await pageA
      .locator('div.glass-card', { hasText: 'Shared Modal Task' })
      .locator('span')
      .first()
      .click();
    const dialogA = pageA.getByRole('dialog');
    await expect(dialogA).toBeVisible();

    const pageB = await context.newPage();
    await pageB.goto('/KanbanLocal/#/project/proj-1');
    await pageB
      .locator('div.glass-card', { hasText: 'Shared Modal Task' })
      .locator('span')
      .first()
      .click();
    const dialogB = pageB.getByRole('dialog');
    await expect(dialogB).toBeVisible();

    // Tab B adds a tag and marks task Urgent
    await dialogB.getByRole('button', { name: 'Urgent', exact: true }).click();
    const tagInputB = dialogB.locator('input[placeholder="Add Tag"]');
    await tagInputB.fill('sync-tag');
    await tagInputB.press('Enter');

    // Tab A's open modal reflects Tab B's tag live
    await expect(dialogA).toContainText('sync-tag');

    // Tab A edits description and saves
    await pageA.bringToFront();
    const descA = dialogA.locator('textarea[placeholder="Description"]');
    await descA.fill('Edited in Tab A');
    await expect(dialogA.getByRole('status')).toContainText('Saved');

    const storedTask = await pageA.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      const parsed = JSON.parse(raw!);
      return parsed.state.tasks.find((t: StoredTask) => t.id === 'task-shared');
    });

    expect(storedTask).toMatchObject({
      priority: 'urgent_important',
      tags: ['sync-tag'],
      description: 'Edited in Tab A',
    });
  });
});
