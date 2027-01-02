import { expect, test } from '@playwright/test';

test.describe('FlowForge Visual Workflow Studio E2E', () => {
  test('runs workflow, pauses for human approval, and inspects live trace output', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Visual Workflow Studio' })).toBeVisible();

    await page.getByRole('button', { name: 'Run New Workflow' }).click();

    const approvalDialog = page.getByRole('dialog', { name: 'Human approval required' });
    await expect(approvalDialog).toBeVisible();
    await approvalDialog.getByRole('button', { name: 'Approve & Continue' }).click();

    await expect(page.getByRole('button', { name: 'Run New Workflow' })).toBeEnabled();

    const inspector = page.getByLabel('Live execution trace inspector');
    await inspector.getByRole('button', { name: /Save Report/ }).click();

    await expect(inspector.getByRole('heading', { name: 'Upstream Input' })).toBeVisible();
    await expect(inspector).toContainText('"status": 200');
  });

  test('loads Zod Hallucination Firewall preset and records dead-letter entry', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Load demo preset').selectOption('zod-firewall');

    await page.getByRole('button', { name: 'Run New Workflow' }).click();

    await expect(page.getByRole('alert')).toContainText('Schema contract failed');
    await expect(page.getByLabel('Dead-letter trace')).toContainText('node:ai');
  });

  test('persists edited node label to IndexedDB across page reloads', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Visual Workflow Studio' })).toBeVisible();

    await page.getByRole('button', { name: '+ Add Node' }).click();
    await page.getByLabel('Node Label').fill('Custom Fraud Alert');

    await expect(page.getByRole('status')).toContainText('Saved to IndexedDB');

    await page.reload();

    await expect(page.getByRole('status')).toContainText('Restored from IndexedDB');
    await expect(page.locator('[data-node-id="step-1"]')).toContainText('Custom Fraud Alert');
  });

    test('saves workflow to PostgreSQL in Alpha workspace and isolates it from Beta workspace', async ({
    page,
  }) => {
    await page.goto('/');

    await page.getByLabel('Workflow name').fill('Alpha Billing Guard');
    await page.getByRole('button', { name: 'Save to Postgres' }).click();

    await expect(page.locator('.cloud-pill')).toContainText('Synced to Postgres (ws_alpha)');
    await expect(page.getByLabel('Cloud workflows')).toContainText('Alpha Billing Guard');

    // Switch tenant to ws_beta -> must NOT see ws_alpha's workflow
    await page.getByLabel('Active workspace').selectOption('ws_beta');
    await expect(page.locator('.cloud-pill')).toContainText('saved in ws_beta');
    await expect(page.getByLabel('Cloud workflows')).not.toContainText('Alpha Billing Guard');

    // Switch back to ws_alpha -> workflow is still intact and loadable
    await page.getByLabel('Active workspace').selectOption('ws_alpha');
    await expect(page.getByLabel('Cloud workflows')).toContainText('Alpha Billing Guard');
    await page.getByRole('button', { name: 'Load Cloud' }).click();
    await expect(page.locator('.cloud-pill')).toContainText('Loaded "Alpha Billing Guard"');
  });
});