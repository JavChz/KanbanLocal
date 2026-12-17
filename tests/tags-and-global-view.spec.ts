import { test, expect, type Page } from '@playwright/test';

interface StoredTask {
  id: string;
  title: string;
  projectId: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  description?: string;
  tags?: string[];
  links?: string[];
  deadline?: string;
  priority?: string;
}

interface StoredTag {
  id: string;
  name: string;
  color?: string;
}

const DEFAULT_PROJECTS = [
  { id: 'proj-1', name: 'Alpha Board', color: 'blue-500' },
  { id: 'proj-2', name: 'Beta Board', color: 'emerald-500' },
];

async function seedState(
  page: Page,
  tasks: StoredTask[],
  tags: StoredTag[] = []
) {
  await page.addInitScript(
    (payload) => {
      if (!localStorage.getItem('__e2e_seeded')) {
        localStorage.setItem('__e2e_seeded', '1');
        localStorage.setItem(
          'kanban-local-storage',
          JSON.stringify({
            state: {
              tasks: payload.tasks,
              projects: payload.projects,
              tags: payload.tags,
              language: 'en',
              lastOpenedProject: payload.projects[0]?.id ?? null,
            },
            version: 0,
          })
        );
      }
    },
    { tasks, projects: DEFAULT_PROJECTS, tags }
  );
}

test.describe('Global View deadline sort, tag filter, Tag Manager, and tag auto-suggest', () => {
  test('sorts by deadline column (asc/desc/reset with undated last) and persists sort across reload', async ({
    page,
  }) => {
    await seedState(page, [
      { id: 't1', title: 'No Deadline Task', projectId: 'proj-1', status: 'TODO', tags: [] },
      {
        id: 't2',
        title: 'Later Task',
        projectId: 'proj-1',
        status: 'TODO',
        deadline: '2026-12-30',
        tags: [],
      },
      {
        id: 't3',
        title: 'Sooner Task',
        projectId: 'proj-2',
        status: 'IN_PROGRESS',
        deadline: '2026-12-20',
        tags: [],
      },
    ]);

    await page.goto('/KanbanLocal/#/global');

    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(3);

    const deadlineHeader = page.getByRole('button', { name: 'Deadline' });

    // 1st click: Ascending (earliest deadline first, undated at bottom)
    await deadlineHeader.click();
    await expect(rows.nth(0)).toContainText('Sooner Task');
    await expect(rows.nth(1)).toContainText('Later Task');
    await expect(rows.nth(2)).toContainText('No Deadline Task');

    // Persisted across reload
    await page.reload();
    await expect(rows.nth(0)).toContainText('Sooner Task');
    await expect(rows.nth(1)).toContainText('Later Task');
    await expect(rows.nth(2)).toContainText('No Deadline Task');

    // 2nd click: Descending (latest deadline first, undated still at bottom)
    await page.getByRole('button', { name: 'Deadline' }).click();
    await expect(rows.nth(0)).toContainText('Later Task');
    await expect(rows.nth(1)).toContainText('Sooner Task');
    await expect(rows.nth(2)).toContainText('No Deadline Task');

    // 3rd click: Reset to natural order
    await page.getByRole('button', { name: 'Deadline' }).click();
    await expect(rows.nth(0)).toContainText('No Deadline Task');
  });

  test('filters by single and multiple tags (All vs Any), removes chips, and clears filters', async ({
    page,
  }) => {
    await seedState(
      page,
      [
        {
          id: 't1',
          title: 'API Auth',
          projectId: 'proj-1',
          status: 'TODO',
          tags: ['backend', 'security'],
        },
        {
          id: 't2',
          title: 'Login Form',
          projectId: 'proj-1',
          status: 'TODO',
          tags: ['frontend'],
        },
        {
          id: 't3',
          title: 'Token Audit',
          projectId: 'proj-2',
          status: 'TODO',
          tags: ['security'],
        },
      ],
      [
        { id: 'tag-1', name: 'backend', color: 'blue' },
        { id: 'tag-2', name: 'security', color: 'red' },
      ]
    );

    await page.goto('/KanbanLocal/#/global');
    const rows = page.locator('tbody tr');
    await expect(rows).toHaveCount(3);

    const tagFilterBtn = page.getByRole('button', { name: 'Filter by tags' });
    const tableEl = page.locator('table');
    const projectHeader = tableEl.getByRole('button', { name: 'Project', exact: true });
    const priorityHeader = tableEl.getByRole('button', { name: 'Priority', exact: true });
    const deadlineHeader = tableEl.getByRole('button', { name: 'Deadline', exact: true });
    const statusHeader = tableEl.getByRole('button', { name: 'Status', exact: true });

    const captureLayout = async () => ({
      tagBtn: (await tagFilterBtn.boundingBox())!,
      table: (await tableEl.boundingBox())!,
      project: (await projectHeader.boundingBox())!,
      priority: (await priorityHeader.boundingBox())!,
      deadline: (await deadlineHeader.boundingBox())!,
      status: (await statusHeader.boundingBox())!,
    });

    const initialLayout = await captureLayout();

    // Open tag filter dropdown and select 'backend' and 'security'
    await tagFilterBtn.click();
    await page.getByRole('option', { name: /#backend/ }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('API Auth');

    const oneTagLayout = await captureLayout();
    expect(Math.abs(oneTagLayout.tagBtn.x - initialLayout.tagBtn.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.tagBtn.y - initialLayout.tagBtn.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.table.y - initialLayout.table.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.project.x - initialLayout.project.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.priority.x - initialLayout.priority.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.deadline.x - initialLayout.deadline.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(oneTagLayout.status.x - initialLayout.status.x)).toBeLessThanOrEqual(1);

    await page.getByRole('option', { name: /#security/ }).click();
    // Default match mode is All -> only API Auth has both backend and security
    await expect(rows).toHaveCount(1);

    const twoTagLayout = await captureLayout();
    expect(Math.abs(twoTagLayout.tagBtn.x - initialLayout.tagBtn.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(twoTagLayout.table.y - initialLayout.table.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(twoTagLayout.status.x - initialLayout.status.x)).toBeLessThanOrEqual(1);

    // Switch to Any -> API Auth + Token Audit
    await page.getByRole('button', { name: 'Any', exact: true }).first().click();
    await expect(rows).toHaveCount(2);

    // Close popover with Escape
    await page.keyboard.press('Escape');

    // Reopen popover and verify footer Manage Tags button is not obscured by the table below
    await tagFilterBtn.click();
    const popoverDialog = page.getByRole('dialog', { name: 'Filter by tags' });
    await expect(popoverDialog).toBeVisible();
    await popoverDialog.getByRole('button', { name: 'Manage Tags' }).click();
    const managerDialog = page.getByRole('dialog', { name: 'Tag Manager' });
    await expect(managerDialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(managerDialog).toBeHidden();

    // Remove 'backend' chip directly
    await page.getByRole('button', { name: 'Remove backend' }).click();
    await expect(rows).toHaveCount(2);

    // Clear all filters
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(rows).toHaveCount(3);

    const clearedLayout = await captureLayout();
    expect(Math.abs(clearedLayout.tagBtn.x - initialLayout.tagBtn.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(clearedLayout.table.y - initialLayout.table.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(clearedLayout.status.x - initialLayout.status.x)).toBeLessThanOrEqual(1);
  });

  test('creates, renames/merges, and deletes tags in Tag Manager cascading across tasks', async ({
    page,
  }) => {
    await seedState(page, [
      { id: 't1', title: 'Task One', projectId: 'proj-1', status: 'TODO', tags: ['api'] },
      { id: 't2', title: 'Task Two', projectId: 'proj-2', status: 'TODO', tags: ['api', 'backend'] },
    ]);

    await page.goto('/KanbanLocal/#/global');
    await page.getByRole('button', { name: 'Manage Tags' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Create a new colored tag
    await dialog.getByPlaceholder('New tag name...').fill('release');
    await dialog.getByRole('button', { name: 'emerald', exact: true }).click();
    await dialog.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(dialog).toContainText('#release');

    // Verify sort dropdown options (A-Z, Z-A, Most used, Least used)
    const sortSelect = dialog.getByLabel('Sort by');
    const tagLabels = dialog.locator('span.rounded-full', { hasText: /^#/ });
    await expect(tagLabels.first()).toContainText('#api');
    await sortSelect.selectOption('name_desc');
    await expect(tagLabels.first()).toContainText('#release');
    await sortSelect.selectOption('count_desc');
    await expect(tagLabels.first()).toContainText('#api');
    await sortSelect.selectOption('count_asc');
    await expect(tagLabels.first()).toContainText('#release');
    await sortSelect.selectOption('name_asc');

    // Rename 'api' -> 'backend' (merging with existing 'backend' tag)
    await dialog.getByRole('button', { name: 'Edit tag api' }).click();
    const editInput = dialog.locator('input[value="api"]');
    await editInput.fill('backend');
    await expect(dialog).toContainText('Will merge into #backend');
    await dialog.getByRole('button', { name: 'Merge', exact: true }).click();

    // Verify cascaded merge on tasks
    const taskTags = await page.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      const parsed = JSON.parse(raw!);
      return parsed.state.tasks.map((t: StoredTask) => t.tags);
    });
    expect(taskTags).toEqual([['backend'], ['backend']]);

    // Delete 'backend' with confirmation
    await dialog.getByRole('button', { name: 'Delete tag backend' }).click();
    const confirmDialog = page.getByRole('dialog').last();
    await expect(confirmDialog).toContainText('2 task(s)');
    await confirmDialog.getByRole('button', { name: 'Delete', exact: true }).click();

    const tagsAfterDelete = await page.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      const parsed = JSON.parse(raw!);
      return parsed.state.tasks.map((t: StoredTask) => t.tags);
    });
    expect(tagsAfterDelete).toEqual([[], []]);
  });

  test('auto-suggests tags when creating a ticket inline and when editing tags in TaskModal', async ({
    page,
  }) => {
    await seedState(
      page,
      [
        {
          id: 't1',
          title: 'Existing Task',
          projectId: 'proj-1',
          status: 'TODO',
          tags: ['backend', 'bugfix'],
        },
      ],
      [{ id: 'tag-1', name: 'backend', color: 'blue' }]
    );

    await page.goto('/KanbanLocal/#/project/proj-1');

    // 1. Create a ticket inline using # auto-suggest in ColumnTaskComposer
    const todoColumn = page
      .locator('.glass-panel')
      .filter({ has: page.locator('h4', { hasText: 'To Do' }) });
    await todoColumn.locator('button[title="Add Task"]').click();

    const titleInput = page.locator('input[placeholder="Task Title"]');
    await titleInput.fill('Fix API #back');
    const listbox = page.getByRole('listbox', { name: 'Tag suggestions' });
    await expect(listbox).toBeVisible();
    await expect(listbox).toContainText('#backend');

    // Select suggestion with Enter -> attaches #backend chip and strips #back from title
    await titleInput.press('Enter');
    await expect(titleInput).toHaveValue('Fix API');

    // Submit the new ticket and close the inline composer
    await titleInput.press('Enter');
    await expect(page.locator('div.glass-card', { hasText: 'Fix API' })).toBeVisible();
    await expect(page.locator('div.glass-card', { hasText: 'Fix API' })).toContainText('#backend');
    await titleInput.press('Escape');

    // 2. Open TaskModal and verify tag auto-suggest in TaskTagsEditor
    await page.locator('div.glass-card', { hasText: 'Fix API' }).locator('span').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const tagInput = dialog.locator('input[placeholder="Add Tag"]');
    await tagInput.click();
    await tagInput.fill('bug');
    const modalListbox = dialog.getByRole('listbox', { name: 'Tag suggestions' });
    await expect(modalListbox).toBeVisible();
    await expect(modalListbox).toContainText('#bugfix');

    await tagInput.press('ArrowDown');
    await tagInput.press('Enter');

    const storedTags = await page.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      const parsed = JSON.parse(raw!);
      const task = parsed.state.tasks.find((t: StoredTask) => t.title === 'Fix API');
      return task?.tags;
    });
    expect(storedTags).toEqual(['backend', 'bugfix']);
  });
});
