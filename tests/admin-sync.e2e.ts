import { expect, type Browser } from '@playwright/test';
import { test } from './fixtures';

const baseURL = 'http://localhost:4173';

async function operators(browser: Browser) {
	const [a, b] = await Promise.all(
		[0, 1].map(async () => (await browser.newContext({ baseURL })).newPage())
	);
	return { a, b };
}

async function createTeam(page: Awaited<ReturnType<typeof operators>>['a'], name: string) {
	await page.goto('/admin/teams?new=1');
	await page.getByRole('textbox', { name: 'Team name', exact: true }).fill(name);
	await page.getByRole('textbox', { name: 'Team tag' }).fill(name.slice(0, 3).toUpperCase());
	await page.getByRole('button', { name: 'Create team' }).click();
	await expect(page).toHaveURL(/\/admin\/teams\?edit=/);
	return page.url();
}

async function rename(page: Awaited<ReturnType<typeof operators>>['a'], name: string) {
	await page.getByRole('textbox', { name: 'Team name', exact: true }).fill(name);
	await page.getByRole('button', { name: 'Save team' }).click();
	await expect(page.getByRole('table')).toContainText(name);
}

test('a plain form keeps unsaved input and its revision while another operator saves', async ({
	browser
}) => {
	const { a, b } = await operators(browser);
	const editor = await createTeam(a, 'Sync Original');
	await b.goto(editor);
	const name = b.getByRole('textbox', { name: 'Team name', exact: true });
	const revision = b.locator('form[action$="?/save"] input[name=revision]');
	const before = await revision.inputValue();
	await name.fill('Typed by B');

	await rename(a, 'Renamed by A');

	await expect(
		b.getByRole('status').filter({ hasText: 'Another operator saved changes' })
	).toBeVisible();
	await expect(name).toHaveValue('Typed by B');
	expect(await revision.inputValue()).toBe(before);
	await b.getByRole('button', { name: 'Save team' }).click();
	await expect(b.getByRole('alert')).toContainText(/changed|operator|revision/i);
});

test('Load latest replaces a deferred plain form with the newest saved data', async ({
	browser
}) => {
	const { a, b } = await operators(browser);
	const editor = await createTeam(a, 'Load Original');
	await b.goto(editor);
	await b.getByRole('textbox', { name: 'Team name', exact: true }).fill('Typed by B');
	await rename(a, 'Load Renamed');

	await b.getByRole('button', { name: 'Load latest' }).click();
	await expect(b.getByRole('textbox', { name: 'Team name', exact: true })).toHaveValue(
		'Load Renamed'
	);
	await expect(b.getByRole('table')).toContainText('Load Renamed');
	await expect(
		b.getByRole('status').filter({ hasText: 'Another operator saved changes' })
	).toHaveCount(0);
});

test('a clean page shows another operator saved player without a reload', async ({ browser }) => {
	const { a, b } = await operators(browser);
	await b.goto('/admin/players');
	await b.getByRole('searchbox', { name: 'Search players' }).fill('SyncNova');
	let loads = 0;
	b.on('load', () => loads++);
	await a.goto('/admin/players?new=1');
	await a.getByRole('textbox', { name: 'In-game / display name' }).fill('SyncNova');
	await a.getByRole('textbox', { name: 'Full name' }).fill('S. Nova');
	await a.getByRole('button', { name: 'Save player' }).click();
	await expect(a).toHaveURL(/\/admin\/players\?edit=/);
	await expect(b.getByRole('table')).toContainText('SyncNova');
	expect(loads).toBe(0);
});
