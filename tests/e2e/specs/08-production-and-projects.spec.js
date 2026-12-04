// @ts-check
const { test, expect } = require('@playwright/test');
const {
  trackPageErrors,
  assertHealthyOpenXePage,
  assertValidPdfResponse,
} = require('./helpers/assertions');

test.describe('Projects and Production flows', () => {
  test('creates a new project (Projekt) and persists values after reload', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-4);
    const projectName = `E2E Projekt ${suffix}`;
    const projectAbbr = `E2E${suffix}`;

    // Step 1: choose "neues Projekt anlegen" (default checked) and advance
    const createRes = await page.goto('/www/index.php?module=projekt&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Projekt create step 1');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="schritt2"]').first().click(),
    ]);

    // Step 3: fill project details and submit
    await expect(page.locator('input[name="name"]')).toBeVisible();
    await page.fill('input[name="name"]', projectName);
    await page.locator('#manuell').check();
    await page.fill('input[name="abkuerzung"]', projectAbbr);

    await Promise.all([
      page.waitForURL(/module=projekt&action=uebersicht.*id=\d+/),
      page.locator('input[type="submit"][name="schritt3"]').first().click(),
    ]);

    const reloadRes = await page.reload({ waitUntil: 'networkidle' });
    await assertHealthyOpenXePage(page, reloadRes, pageErrors, 'Projekt reload');
    await expect(page.locator('input[name="name"]')).toHaveValue(projectName);
    await expect(page.locator('input[name="abkuerzung"]')).toHaveValue(projectAbbr);
  });

  test('creates production order, plans BOM 700012, adds position (F04948), releases, and generates PDF', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const prodLabel = `E2E Produktion ${suffix}`;

    // 1) Create new Produktion
    const createRes = await page.goto('/www/index.php?module=produktion&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Produktion create');

    await page.fill('input[name="internebezeichnung"]', prodLabel);
    await Promise.all([
      page.waitForURL(/module=produktion&action=edit.*id=\d+/),
      page.locator('button[name="submit"][value="speichern"]').first().click(),
    ]);

    const prodIdMatch = page.url().match(/[?&]id=(\d+)/);
    expect(prodIdMatch, 'Produktion ID should be present in URL').not.toBeNull();
    const produktionId = prodIdMatch[1];

    // 2) Switch to Tab 2 (Produktion) and plan seeded BOM article 700012 (qty 2)
    await page.locator('a[href="#tabs-2"]').click();
    await expect(page.locator('#artikel_planen')).toBeVisible();
    await page.fill('#artikel_planen', '700012 Handsteuergerät Bausatz');
    await page.fill('#artikel_planen_menge', '2');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('button[name="submit"][value="planen"]').first().click(),
    ]);
    await expect(page.locator('body')).toContainText('Planung angelegt');

    // 3) Switch to Tab 3 (Positionen) and add extra component via produktion_position (verifies F04948 live!)
    await page.locator('a[href="#tabs-3"]').click();
    await expect(page.locator('#tabs-3 #artikel')).toBeVisible();
    await page.fill('#tabs-3 #artikel', '700011 Verschlußklammer VSK 10');
    await page.fill('#tabs-3 #menge', '2');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('#tabs-3 button[name="submit"][value="hinzufuegen"]').click(),
    ]);

    await assertHealthyOpenXePage(page, await page.reload({ waitUntil: 'networkidle' }), pageErrors, 'Produktion after position add');

    // 4) Release Produktion (Freigeben) and verify PDF generation
    await page.locator('a[href="#tabs-1"]').click();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('#tabs-1 button[name="submit"][value="freigeben"]').first().click(),
    ]);

    const pdfRes = await page.request.get(
      `/www/index.php?module=produktion&action=pdf&id=${produktionId}`
    );
    await assertValidPdfResponse(pdfRes, `Produktion PDF #${produktionId}`);
  });
});
