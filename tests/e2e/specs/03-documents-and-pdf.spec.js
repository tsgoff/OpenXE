// @ts-check
const { test, expect } = require('@playwright/test');
const {
  trackPageErrors,
  assertHealthyOpenXePage,
  assertValidPdfResponse,
} = require('./helpers/assertions');

test.describe('Documents and PDF generation (sample dataset)', () => {
  test('opens seeded sales order (Auftrag #1) and generates valid PDF', async ({ page }) => {
    const pageErrors = trackPageErrors(page);

    const editRes = await page.goto('/www/index.php?module=auftrag&action=edit&id=1', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, editRes, pageErrors, 'Auftrag edit #1');
    await expect(page.locator('body')).toContainText('200000');

    const pdfRes = await page.request.get('/www/index.php?module=auftrag&action=pdf&id=1');
    await assertValidPdfResponse(pdfRes, 'Auftrag PDF #1');
  });

  test('opens seeded invoice (Rechnung #1) and generates valid PDF', async ({ page }) => {
    const pageErrors = trackPageErrors(page);

    const editRes = await page.goto('/www/index.php?module=rechnung&action=edit&id=1', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, editRes, pageErrors, 'Rechnung edit #1');
    await expect(page.locator('body')).toContainText('400000');

    const pdfRes = await page.request.get('/www/index.php?module=rechnung&action=pdf&id=1');
    await assertValidPdfResponse(pdfRes, 'Rechnung PDF #1');
  });

  test('creates a new draft sales order without errors', async ({ page }) => {
    const pageErrors = trackPageErrors(page);

    const createRes = await page.goto('/www/index.php?module=auftrag&action=create&anlegen=1', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Auftrag create');
    await expect(page).toHaveURL(/module=auftrag&action=edit&id=\d+/);
  });
});
