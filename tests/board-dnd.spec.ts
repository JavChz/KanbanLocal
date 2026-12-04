import { test, expect, type Page } from '@playwright/test';

interface StoredTask {
  id: string;
  title: string;
  projectId: string;
  status: 'TODO' | 'IN_PROGRESS' | 'DONE';
  tags?: string[];
  links?: string[];
  description?: string;
}

async function seedBoard(page: Page, tasks: StoredTask[]) {
  await page.addInitScript(
    (payload) => {
      if (!localStorage.getItem('__e2e_seeded')) {
        localStorage.setItem('__e2e_seeded', '1');
        localStorage.setItem(
          'kanban-local-storage',
          JSON.stringify({
            state: {
              tasks: payload.tasks,
              projects: [{ id: 'proj-dnd', name: 'DnD Board', color: 'blue-500' }],
              language: 'en',
              lastOpenedProject: 'proj-dnd',
            },
            version: 0,
          })
        );
      }
    },
    { tasks }
  );
}

test.describe('Board cross-column drag and drop stability', () => {
  test('moves items across columns repeatedly without triggering Maximum update depth exceeded', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await seedBoard(page, [
      {
        id: 't1',
        title: 'Drag Me Card',
        projectId: 'proj-dnd',
        status: 'TODO',
        tags: ['alpha', 'beta'],
        links: ['https://example.com'],
        description: 'Some longer description text',
      },
      {
        id: 't2',
        title: 'Tall Anchor Card',
        projectId: 'proj-dnd',
        status: 'TODO',
        tags: ['one', 'two', 'three'],
        description: 'Anchor card keeping TODO taller than other columns',
      },
      {
        id: 't3',
        title: 'Third Card',
        projectId: 'proj-dnd',
        status: 'TODO',
        tags: [],
        links: [],
      },
      {
        id: 't4',
        title: 'Middle Card',
        projectId: 'proj-dnd',
        status: 'IN_PROGRESS',
        tags: [],
        links: [],
      },
    ]);

    await page.goto('/KanbanLocal/#/project/proj-dnd');

    const columns = page.locator('.board-column');
    const todoColumn = columns.nth(0);
    const inProgressColumn = columns.nth(1);
    const doneColumn = columns.nth(2);

    await expect(todoColumn.locator('div.glass-card', { hasText: 'Drag Me Card' })).toBeVisible();
    await expect(doneColumn).toContainText('No tasks');

    const card = todoColumn.locator('div.glass-card', { hasText: 'Drag Me Card' });
    const cardBox = await card.boundingBox();
    const todoBox = await todoColumn.boundingBox();
    const inProgBox = await inProgressColumn.boundingBox();
    const doneBox = await doneColumn.boundingBox();

    expect(cardBox).not.toBeNull();
    expect(todoBox).not.toBeNull();
    expect(inProgBox).not.toBeNull();
    expect(doneBox).not.toBeNull();

    const startX = cardBox!.x + cardBox!.width / 2;
    const startY = cardBox!.y + cardBox!.height / 2;
    const inProgX = inProgBox!.x + inProgBox!.width / 2;
    const doneX = doneBox!.x + doneBox!.width / 2;
    const todoX = todoBox!.x + todoBox!.width / 2;
    const colY = inProgBox!.y + 80;

    // 1. Sweep one continuous drag across all three columns back and forth multiple times
    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 12, startY + 4, { steps: 4 });

    for (let round = 0; round < 3; round++) {
      await page.mouse.move(inProgX, colY, { steps: 10 });
      await page.mouse.move(doneX, colY, { steps: 10 });
      await page.mouse.move(inProgX, colY, { steps: 10 });
      await page.mouse.move(todoX, colY, { steps: 10 });
    }

    await page.mouse.move(doneX, colY, { steps: 10 });
    await page.mouse.up();

    await expect(doneColumn.locator('div.glass-card', { hasText: 'Drag Me Card' })).toBeVisible();

    // 2. Perform multiple sequential drags across columns (including emptying columns)
    const sequentialMoves: Array<{
      title: string;
      source: ReturnType<Page['locator']>;
      targetBox: NonNullable<typeof doneBox>;
    }> = [
      { title: 'Middle Card', source: inProgressColumn, targetBox: doneBox! },
      { title: 'Drag Me Card', source: doneColumn, targetBox: inProgBox! },
      { title: 'Middle Card', source: doneColumn, targetBox: todoBox! },
      { title: 'Drag Me Card', source: inProgressColumn, targetBox: doneBox! },
      { title: 'Drag Me Card', source: doneColumn, targetBox: inProgBox! },
      { title: 'Middle Card', source: todoColumn, targetBox: doneBox! },
    ];

    for (const move of sequentialMoves) {
      const activeCard = move.source.locator('div.glass-card', { hasText: move.title });
      const box = await activeCard.boundingBox();
      expect(box).not.toBeNull();

      await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
      await page.mouse.down();
      await page.mouse.move(box!.x + box!.width / 2 + 10, box!.y + box!.height / 2, { steps: 4 });
      await page.mouse.move(move.targetBox.x + move.targetBox.width / 2, move.targetBox.y + 80, {
        steps: 10,
      });
      await page.mouse.up();
    }

    // Board remains rendered and interactive with zero uncaught React errors
    await expect(page.locator('h2', { hasText: 'DnD Board' })).toBeVisible();
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);

    const persistedTasks = await page.evaluate(() => {
      const raw = localStorage.getItem('kanban-local-storage');
      return raw ? (JSON.parse(raw).state?.tasks as StoredTask[]) : [];
    });
    expect(persistedTasks.find((t) => t.id === 't1')?.status).toBe('IN_PROGRESS');
    expect(persistedTasks.find((t) => t.id === 't4')?.status).toBe('DONE');
  });
});
