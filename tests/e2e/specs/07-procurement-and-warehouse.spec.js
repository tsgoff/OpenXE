// @ts-check
const { test, expect } = require('@playwright/test');
const {
  trackPageErrors,
  assertHealthyOpenXePage,
  assertValidPdfResponse,
} = require('./helpers/assertions');
const {
  createAddress,
  createArticle,
  addDocumentPosition,
  clickUebernehmenAndWait,
} = require('./helpers/openxe');

test.describe('Procurement, Warehouse, and Liabilities flows', () => {
  test('creates supplier, purchase order (Bestellung) with PDF, and liability (Verbindlichkeit)', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const supplierName = `E2E Lieferant ${suffix}`;
    const supplierEmail = `supplier-${suffix}@openxe.local`;
    const articleName = `E2E EK-Artikel ${suffix}`;
    const articleNumber = `EK-${suffix}`;
    const invoiceRef = `RE-LIEF-${suffix}`;

    // 1) Create Supplier with Lieferant role + Stock Article
    const supplier = await createAddress(page, pageErrors, {
      name: supplierName,
      email: supplierEmail,
      role: 'lieferant',
    });
    await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
      lagerartikel: true,
    });

    // 2) Create Bestellung, assign supplier, add position, release, check PDF
    const poCreateRes = await page.goto(
      '/www/index.php?module=bestellung&action=create&anlegen=1',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, poCreateRes, pageErrors, 'Bestellung create');
    await expect(page).toHaveURL(/module=bestellung&action=edit.*id=\d+/);
    const bestellungId = page.url().match(/[?&]id=(\d+)/)[1];

    await page.fill('input[name="adresse"]', `${supplier.lieferantennummer} ${supplierName}`);
    await clickUebernehmenAndWait(
      page,
      page.locator('input[type="button"][value="übernehmen"]').first()
    );
    await expect(page.locator('input[name="name"]')).toHaveValue(supplierName);

    await addDocumentPosition(page, 'bestellung', bestellungId, {
      articleNumber,
      articleName,
      qty: '5',
      price: '12,50',
    });

    const poRelRes = await page.goto(
      `/www/index.php?module=bestellung&action=freigabe&id=${bestellungId}&freigabe=${bestellungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, poRelRes, pageErrors, 'Bestellung freigabe');

    const poPdfRes = await page.request.get(
      `/www/index.php?module=bestellung&action=pdf&id=${bestellungId}`
    );
    await assertValidPdfResponse(poPdfRes, `Bestellung PDF #${bestellungId}`);

    // 3) Create Verbindlichkeit (incoming supplier invoice) and verify reload persistence
    const liabCreateRes = await page.goto('/www/index.php?module=verbindlichkeit&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, liabCreateRes, pageErrors, 'Verbindlichkeit create');

    await page.fill('#adresse', `${supplier.lieferantennummer} ${supplierName}`);
    await page.fill('#rechnung', invoiceRef);
    await page.fill('#rechnungsdatum', '01.04.2026');
    await page.fill('#eingangsdatum', '01.04.2026');
    await page.fill('#betrag', '119.00');

    await Promise.all([
      page.waitForURL(/module=verbindlichkeit&action=edit.*id=\d+/),
      page.locator('button[name="submit"][value="speichern"]').first().click(),
    ]);

    const liabReloadRes = await page.reload({ waitUntil: 'networkidle' });
    await assertHealthyOpenXePage(page, liabReloadRes, pageErrors, 'Verbindlichkeit reload');
    await expect(page.locator('#rechnung')).toHaveValue(invoiceRef);
  });

  test('books stock in (Einlagern) and out (Auslagern) on Lagerplatz1 and verifies inventory', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const articleName = `E2E Lagerartikel ${suffix}`;
    const articleNumber = `LAG-${suffix}`;

    const article = await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
      lagerartikel: true,
    });

    // 1) Einlagern: book +10 units onto Lagerplatz1 (2-step OpenXE wizard)
    const inRes = await page.goto('/www/index.php?module=lager&action=bucheneinlagern', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, inRes, pageErrors, 'Lager Einlagern step 1');

    await page.fill('#menge', '10');
    await page.fill('#nummer', articleNumber);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    // Step 2: select Lagerplatz1 and confirm booking
    await expect(page.locator('#regal')).toBeVisible();
    await page.fill('#regal', 'Lagerplatz1');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    // Verify stock level shows 10 on article warehouse tab
    const stockAfterIn = await page.goto(
      `/www/index.php?module=artikel&action=lager&id=${article.id}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, stockAfterIn, pageErrors, 'Artikel Lager after Einlagern');
    await expect(page.locator('body')).toContainText('Lagerplatz1');
    await expect(page.locator('body')).toContainText('10');

    // 2) Auslagern: book -4 units from Lagerplatz1
    const outRes = await page.goto('/www/index.php?module=lager&action=buchenauslagern', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, outRes, pageErrors, 'Lager Auslagern step 1');

    await page.fill('#menge', '4');
    await page.fill('#nummer', articleNumber);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    await expect(page.locator('#regal')).toBeVisible();
    await page.fill('#regal', 'Lagerplatz1');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    // Verify remaining stock is 6
    const stockAfterOut = await page.goto(
      `/www/index.php?module=artikel&action=lager&id=${article.id}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, stockAfterOut, pageErrors, 'Artikel Lager after Auslagern');
    await expect(page.locator('body')).toContainText('Lagerplatz1');
    await expect(page.locator('body')).toContainText('6');
  });
});
