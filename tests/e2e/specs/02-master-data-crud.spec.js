// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');

test.describe('Master data CRUD flows', () => {
  test('creates a new address and persists values after reload', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const customerName = `E2E Testkunde ${suffix}`;
    const customerEmail = `e2e-${suffix}@openxe.local`;

    const createRes = await page.goto('/www/index.php?module=adresse&action=create', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Adresse create');

    await page.fill('input[name="name"]', customerName);
    await page.fill('input[name="strasse"]', 'Testweg 42');
    await page.fill('input[name="plz"]', '86150');
    await page.fill('input[name="ort"]', 'Augsburg');
    await page.fill('input[name="email"]', customerEmail);

    const saveButton = page.locator('input[type="submit"][name="speichern"]:visible').first();
    await expect(saveButton).toBeVisible();

    await Promise.all([
      page.waitForURL(/module=adresse&action=edit.*id=\d+/),
      saveButton.click(),
    ]);

    const editRes = await page.reload({ waitUntil: 'domcontentloaded' });
    await assertHealthyOpenXePage(page, editRes, pageErrors, 'Adresse edit after reload');

    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);
    await expect(page.locator('input[name="ort"]')).toHaveValue('Augsburg');
    await expect(page.locator('input[name="email"]')).toHaveValue(customerEmail);
  });

  test('creates a new article and persists values after reload', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const articleName = `E2E Testartikel ${suffix}`;
    const articleNumber = `E2E-${suffix}`;

    const createRes = await page.goto('/www/index.php?module=artikel&action=create', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Artikel create');

    await page.fill('input[name="name_de"]', articleName);
    await page.fill('input[name="nummer"]', articleNumber);

    const saveButton = page.locator('input[type="submit"][name="speichern"]:visible').first();
    await expect(saveButton).toBeVisible();

    await Promise.all([
      page.waitForURL(/module=artikel&action=edit.*id=\d+/),
      saveButton.click(),
    ]);

    const editRes = await page.reload({ waitUntil: 'domcontentloaded' });
    await assertHealthyOpenXePage(page, editRes, pageErrors, 'Artikel edit after reload');

    await expect(page.locator('input[name="name_de"]')).toHaveValue(articleName);
    await expect(page.locator('input[name="nummer"]')).toHaveValue(articleNumber);
  });
});
