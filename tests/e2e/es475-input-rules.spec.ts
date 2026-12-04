import { test, expect, _electron as electron, ElectronApplication, Page } from '@playwright/test';

/**
 * ES-475: the input and error rules, in real Electron windows (needs Vite :5177 + backend :3001).
 *  - a bad value is refused or explained next to the box, and Save does not send it;
 *  - a report whose server cannot be reached shows "Could not load <report>" with Try again, not a blank screen.
 */
let app: ElectronApplication; let main: Page;
test.describe.configure({ mode: 'serial' });
test.setTimeout(240000);

const openWindow = async (route: string): Promise<Page> => {
  await main.evaluate((r) => (window as any).electronAPI.openNewWindow(r), route);
  let page: Page | undefined;
  await expect.poll(() => { page = app.windows().find(w => !w.isClosed() && w.url().includes(route)); return !!page; }, { timeout: 60000 }).toBe(true);
  const p = page!;
  await p.waitForLoadState('domcontentloaded').catch(() => undefined);
  await p.waitForTimeout(4000);
  return p;
};
const closeRoute = async (route: string) => {
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().forEach(w => { try { if (w.webContents.getURL().includes(u)) w.close(); } catch { /* gone */ } }); }, route);
  await new Promise(r => setTimeout(r, 500));
};

test.beforeAll(async () => {
  test.setTimeout(240000);
  app = await electron.launch({ args: ['.'], env: { ...process.env, IS_DEV: 'true' } });
  const login = await app.firstWindow();
  await login.waitForSelector('input', { timeout: 120000 });
  await login.locator('input').first().fill(process.env.FIBE_USER || 'AdminDanish');
  await login.locator('input[type=password]').fill(process.env.FIBE_PASS || 'SuperAdmin@2026');
  await login.locator('button[type=submit]').click();
  await expect.poll(() => app.windows().find(p => !p.isClosed() && p.url() && !/#\/login|devtools/.test(p.url()))?.url() ?? '', { timeout: 120000 }).not.toBe('');
  main = app.windows().find(p => !p.isClosed() && p.url() && !/#\/login|devtools/.test(p.url()))!;
  await main.waitForTimeout(3000);
});
test.afterAll(async () => { await app?.close().catch(() => undefined); });

test('Member Balance Transfer: credit limit refuses letters and shows the maximum', async () => {
  const route = '/transaction/member-balance-transfer';
  const p = await openWindow(route);
  const limit = p.locator('#mbt-limit');
  await limit.fill('abc');
  await expect(limit).toHaveValue('');
  await limit.fill('1000000000');
  await expect(p.getByRole('alert').filter({ hasText: /cannot be more than 99,99,99,999\.99/ })).toBeVisible();
  await expect(limit).toHaveClass(/is-invalid/);
  await expect(p.getByRole('button', { name: /^Post/ })).toBeDisabled();
  await limit.fill('250000.5');
  await expect(p.getByRole('alert')).toHaveCount(0);
  await closeRoute(route);
});

test('Receipt voucher: an amount row refuses letters, shows the maximum, and Save stays off', async () => {
  const route = '/transaction/receipt-payment/receipt';
  const p = await openWindow(route);
  await p.getByRole('button', { name: /add row|^add$/i }).first().click();
  const amount = p.getByLabel('Amount').first();
  await amount.fill('12abc');
  await expect(amount).toHaveValue('12');
  await amount.fill('1000000000');
  await expect(p.getByRole('alert').filter({ hasText: /cannot be more than/ })).toBeVisible();
  await expect(p.getByRole('button', { name: /^Save/ }).first()).toBeDisabled();
  const narration = p.locator('#rc-narr');
  await narration.fill('n'.repeat(150));
  expect((await narration.inputValue()).length).toBe(100);
  await closeRoute(route);
});

test('Loan Sanction: a bad rate is explained and Sanction is off (when a case is pending)', async () => {
  const route = '/loan-sanction';
  const p = await openWindow(route);
  const cases = p.locator('.ant-select').first();
  await cases.click();
  const option = p.locator('.ant-select-item-option').first();
  test.skip(!(await option.count()), 'no pending loan case in this database');
  await option.click();
  const rate = p.locator('#ls-rate');
  await rate.fill('150');
  await expect(p.getByRole('alert').filter({ hasText: /Rate cannot be more than 100/ })).toBeVisible();
  await expect(p.getByRole('button', { name: /^Sanction$/ }).first()).toBeDisabled();
  await p.locator('#ls-inst').fill('9.5x');
  await expect(p.locator('#ls-inst')).toHaveValue('95');
  await closeRoute(route);
});

test('Bank Detail Ledger: server unreachable shows "Could not load" with Try again, not a blank report', async () => {
  const route = '/reports/monthly/bank-detail-ledger';
  const p = await openWindow(route);
  await p.route('**/api/**', r => r.abort('connectionrefused'));
  await p.getByRole('button', { name: /^Generate$/ }).first().click();
  const panel = p.getByTestId('report-error');
  await expect(panel).toBeVisible({ timeout: 20000 });
  await expect(panel).toContainText('Could not load Bank Detail Ledger');
  await expect(panel).toContainText('Cannot reach the server');
  await expect(panel).not.toContainText(/Failed to fetch|HTTP \d{3}/);
  await expect(panel.getByRole('button', { name: /Try again/ })).toBeVisible();
  await p.unroute('**/api/**');
  await closeRoute(route);
});
