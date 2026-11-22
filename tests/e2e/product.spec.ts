import { test, expect, type Page } from '@playwright/test';
const password = 'Correct synthetic password 123';
async function navigate(page: Page, view: string) {
  await page.goto('/app/' + view);
  await expect(page.locator('main h1')).toBeVisible();
}
async function demo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore the live demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
}
async function createIssue(page: Page, title: string) {
  await navigate(page, 'board');
  await page.getByRole('button', { name: 'New issue', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Issue title', { exact: true }).fill(title);
  await dialog.getByLabel('Team', { exact: true }).selectOption({ label: 'Product Engineering' });
  await dialog
    .getByLabel('Issue description')
    .fill('Synthetic acceptance criteria: persistence, permissions and useful feedback.');
  await dialog.getByLabel('Story points').selectOption('3');
  await dialog.getByLabel('Issue assignee').selectOption({ label: 'Sam Rivera' });
  await dialog.getByLabel('Issue project').selectOption({ label: 'Customer portal' });
  await dialog.getByLabel('Issue cycle').selectOption({ label: 'Cycle 23' });
  await dialog.getByRole('button', { name: 'feature', exact: true }).click();
  await dialog.getByRole('button', { name: 'Create issue', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  const data = await (await page.request.get('/api/data')).json();
  return data.issues.find((i: { title: string }) => i.title === title) as {
    id: string;
    key: string;
    version: number;
    status: string;
  };
}
async function register(page: Page, email: string, name = 'Synthetic member') {
  await page.goto('/register');
  await page.getByLabel('Your name').fill(name);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
}
test('all product views, command navigation, themes and responsive layout', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await demo(page);
  for (const view of [
    'issues',
    'backlog',
    'my-issues',
    'projects',
    'roadmap',
    'cycles',
    'analytics',
    'capacity',
    'inbox',
    'settings',
  ])
    await navigate(page, view);
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('textbox', { name: 'Search workspace pages' }).fill('Board');
  await page.getByRole('dialog').getByRole('link', { name: 'Board', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Use light theme' }).click();
  if (info.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    await page
      .getByRole('navigation', { name: 'Workspace navigation' })
      .getByRole('link', { name: 'Projects', exact: true })
      .click();
    await expect(page.locator('main h1')).toContainText('Projects');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  expect(errors).toEqual([]);
  await navigate(page, 'board');
  await page.screenshot({
    path: `public/screenshots/${info.project.name}-board.png`,
    fullPage: true,
    animations: 'disabled',
  });
});
test('issues persist with subtasks, comments, attachments, edits and scoped deletion', async ({
  page,
}) => {
  await demo(page);
  const issue = await createIssue(page, 'E2E collaboration flow');
  expect(issue.id).toBeTruthy();
  await page
    .getByRole('button', { name: `Open ${issue.key}: E2E collaboration flow`, exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog
    .getByRole('textbox', { name: 'Write a comment' })
    .fill('Synthetic review: the edge cases are covered.');
  await dialog.getByRole('button', { name: 'Post comment' }).click();
  await expect(
    dialog.getByText('Synthetic review: the edge cases are covered.', { exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole('textbox', { name: 'Subtask title' })
    .fill('Break down integration checks');
  await dialog.getByRole('button', { name: 'Add subtask' }).click();
  await expect(dialog.getByRole('button', { name: /Break down integration checks/ })).toBeVisible();
  await dialog.getByLabel('Issue attachment').setInputFiles({
    name: 'synthetic-note.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Synthetic attachment for the issue workflow.'),
  });
  const file = dialog.getByRole('link', { name: /synthetic-note.txt/ });
  await expect(file).toBeVisible();
  const download = page.waitForEvent('download');
  await file.click();
  expect((await download).suggestedFilename()).toBe('synthetic-note.txt');
  await dialog.getByLabel('Issue status').selectOption('IN_REVIEW');
  await dialog.getByRole('button', { name: 'Save issue', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await page.reload();
  const stored = await (await page.request.get('/api/issues/' + issue.id)).json();
  expect(stored.issue.status).toBe('IN_REVIEW');
  expect(stored.comments).toHaveLength(1);
  expect(stored.attachments).toHaveLength(1);
  expect(stored.subtasks).toHaveLength(1);
  await navigate(page, 'issues');
  await page.getByRole('textbox', { name: 'Search issues' }).fill('E2E collaboration flow');
  await expect(page.getByRole('list', { name: 'Issues' }).getByRole('listitem')).toHaveCount(1);
  await page
    .getByRole('button', { name: `Open ${issue.key}: E2E collaboration flow`, exact: true })
    .click();
  await dialog.getByRole('button', { name: 'Delete issue', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Delete this issue?', exact: true })
    .getByRole('button', { name: 'Delete permanently' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await page.request.get('/api/issues/' + issue.id)).status()).toBe(404);
  expect((await page.request.get('/api/issues/' + stored.subtasks[0].id)).status()).toBe(404);
  expect((await page.request.get('/api/attachments/' + stored.attachments[0].id)).status()).toBe(
    404,
  );
});
test('board transitions persist and stale edits cannot overwrite concurrent changes', async ({
  page,
}, info) => {
  await demo(page);
  const issue = await createIssue(page, 'E2E board versioning');
  const card = page.locator(`[data-issue-id="${issue.id}"]`);
  if (info.project.name === 'desktop') {
    const moved = page.waitForResponse(
      (r) => r.url().endsWith('/api/actions') && r.request().method() === 'POST',
    );
    await card.dragTo(page.locator('[data-status="IN_PROGRESS"]'));
    expect((await moved).ok()).toBe(true);
    await expect(page.locator('[data-status="IN_PROGRESS"]')).toContainText('E2E board versioning');
  } else {
    await card.getByRole('button').click();
    await page.getByRole('dialog').getByLabel('Issue status').selectOption('IN_PROGRESS');
    await page.getByRole('dialog').getByRole('button', { name: 'Save issue', exact: true }).click();
  }
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let stored = await (await page.request.get('/api/issues/' + issue.id)).json();
  expect(stored.issue.status).toBe('IN_PROGRESS');
  await card.getByRole('button').click();
  await expect(page.getByRole('dialog').getByLabel('Issue title')).toHaveValue(
    'E2E board versioning',
  );
  const external = await page.request.post('/api/actions', {
    data: { action: 'issue.move', id: issue.id, version: stored.issue.version, status: 'TODO' },
  });
  expect(external.ok()).toBe(true);
  await page.getByRole('dialog').getByLabel('Issue status').selectOption('IN_REVIEW');
  await page.getByRole('dialog').getByRole('button', { name: 'Save issue', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('changed elsewhere');
  await page.getByRole('dialog').getByRole('button', { name: 'Reload latest' }).click();
  await expect(page.getByRole('dialog').getByLabel('Issue status')).toHaveValue('TODO');
  await page.getByRole('dialog').getByLabel('Issue status').selectOption('IN_REVIEW');
  await page.getByRole('dialog').getByRole('button', { name: 'Save issue', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  stored = await (await page.request.get('/api/issues/' + issue.id)).json();
  expect(stored.issue.status).toBe('IN_REVIEW');
  await page.reload();
  await expect(page.locator('[data-status="IN_REVIEW"]')).toContainText('E2E board versioning');
});
test('teams, projects, milestones and sprint start/completion form a real planning workflow', async ({
  page,
}) => {
  await demo(page);
  await navigate(page, 'settings');
  await page.getByRole('button', { name: 'Create team', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Team name').fill('E2E Operations');
  await page.getByRole('dialog').getByLabel('Issue key prefix').fill('OPS');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('E2E Operations', { exact: true }).first()).toBeVisible();
  await navigate(page, 'projects');
  await page.getByRole('button', { name: 'New project' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Team', { exact: true }).selectOption({ label: 'E2E Operations' });
  await dialog.getByLabel('Project name').fill('Reliable integrations');
  await dialog.getByLabel('Description', { exact: true }).fill('A synthetic engineering outcome.');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: 'Reliable integrations', exact: true }).click();
  await page.getByRole('button', { name: 'Add milestone' }).click();
  await page.getByRole('dialog').getByLabel('Milestone name').fill('Release gate');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Release gate', { exact: true })).toBeVisible();
  await navigate(page, 'cycles');
  await page.getByRole('button', { name: 'Plan cycle', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Team', { exact: true }).selectOption({ label: 'E2E Operations' });
  await dialog.getByLabel('Cycle name').fill('Reliability sprint');
  await dialog.getByLabel('Cycle goal').fill('Ship the integration release gate');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  let cycle = page
    .locator('.cycle-card')
    .filter({ has: page.getByRole('heading', { name: /Reliability sprint/ }) });
  await cycle.getByRole('button', { name: 'Start cycle', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(cycle.locator('.pill')).toHaveText('active');
  await cycle.getByRole('button', { name: 'Complete cycle', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  cycle = page
    .locator('.cycle-card')
    .filter({ has: page.getByRole('heading', { name: /Reliability sprint/ }) });
  await expect(cycle.locator('.pill')).toHaveText('completed');
  await navigate(page, 'analytics');
  await page.getByText('View velocity data', { exact: true }).click();
  await expect(page.getByRole('row', { name: /Reliability sprint/ })).toBeVisible();
});
test('private invitation acceptance enforces read-only roles and cross-workspace boundaries', async ({
  page,
  browser,
}) => {
  const ownerEmail = `owner-${crypto.randomUUID()}@example.test`;
  const viewerEmail = `viewer-${crypto.randomUUID()}@example.test`;
  await register(page, ownerEmail, 'Synthetic owner');
  await page.getByRole('button', { name: 'Create team', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Team name').fill('Private engineering');
  await page.getByRole('dialog').getByLabel('Issue key prefix').fill('PRV');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await navigate(page, 'settings');
  await page.getByRole('button', { name: 'Invite a teammate', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Recipient email').fill(viewerEmail);
  await page.getByRole('dialog').getByLabel('Workspace role').selectOption('VIEWER');
  await page.getByRole('dialog').getByRole('button', { name: 'Create invitation link' }).click();
  const invitation = await page.getByRole('dialog').getByLabel('Invitation link').inputValue();
  expect(invitation).toContain('/invite/');
  const other = await browser.newContext();
  const invited = await other.newPage();
  await invited.goto(invitation);
  await expect(invited).toHaveURL(/sign-in\?invite=/);
  await invited.getByRole('link', { name: 'Create a workspace', exact: true }).click();
  await invited.getByLabel('Your name').fill('Synthetic viewer');
  await invited.getByLabel('Email address').fill(viewerEmail);
  await invited.getByLabel('Password', { exact: true }).fill(password);
  await invited.getByRole('button', { name: 'Create workspace', exact: true }).click();
  await invited.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(invited.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
  const viewer = await (await invited.request.get('/api/data')).json();
  expect(viewer.actor.role).toBe('VIEWER');
  const denied = await invited.request.post('/api/actions', {
    data: {
      action: 'issue.create',
      teamId: viewer.teams[0].id,
      title: 'Not allowed',
      status: 'TODO',
    },
  });
  expect(denied.status()).toBe(403);
  await expect(invited.getByRole('button', { name: 'New issue', exact: true })).toHaveCount(0);
  const outsider = await browser.newContext();
  expect((await outsider.request.get('http://127.0.0.1:3202/api/data')).status()).toBe(401);
  await outsider.close();
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
  await navigate(page, 'settings');
  const row = page.locator('.members-list>div').filter({ hasText: 'Synthetic viewer' });
  await row.getByRole('button', { name: 'Manage', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Workspace role').selectOption('MEMBER');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await invited.reload();
  await expect(invited.getByRole('button', { name: 'New issue', exact: true })).toBeVisible();
  expect((await (await invited.request.get('/api/data')).json()).actor.role).toBe('MEMBER');
  await other.close();
});
test('capacity, notifications and demo reset save scoped changes', async ({ page }) => {
  await demo(page);
  await navigate(page, 'inbox');
  await page.getByRole('button', { name: 'Mark read', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Mark read', exact: true })).toHaveCount(0);
  await navigate(page, 'capacity');
  await page.getByRole('button', { name: 'Set capacity', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Team', { exact: true }).selectOption({ label: 'Product Engineering' });
  await dialog.getByLabel('Workspace member').selectOption({ label: 'Alex Morgan' });
  await dialog.getByLabel('Points per cycle').fill('5');
  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const data = await (await page.request.get('/api/data')).json();
  const team = data.teams.find((t: { name: string }) => t.name === 'Product Engineering');
  expect(
    team.members.find((m: { membershipId: string }) => m.membershipId === data.actor.memberId)
      .capacity,
  ).toBe(5);
  const originalWorkspace = data.workspace.id;
  await navigate(page, 'settings');
  await page.getByRole('button', { name: 'Reset demo', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('restored');
  const reset = await (await page.request.get('/api/data')).json();
  expect(reset.workspace.id).toBe(originalWorkspace);
  expect(reset.issues).toHaveLength(48);
  expect(reset.projects).toHaveLength(3);
});
test('real login, logout, session persistence and CSRF protection', async ({ page }) => {
  const email = `auth-${crypto.randomUUID()}@example.test`;
  await register(page, email);
  await expect(page.locator('.demo-banner')).toHaveCount(0);
  expect(
    (await page.request.post('/api/actions', { data: { action: 'demo.reset' } })).status(),
  ).toBe(403);
  expect(
    (
      await page.request.post('/api/actions', {
        headers: { origin: 'https://untrusted.example' },
        data: { action: 'workspace.update', name: 'Intruder' },
      })
    ).status(),
  ).toBe(403);
  await page.request.post('/api/auth/logout', { data: {} });
  await page.goto('/app/board');
  await expect(page).toHaveURL(/sign-in/);
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Product board', exact: true })).toBeVisible();
});
