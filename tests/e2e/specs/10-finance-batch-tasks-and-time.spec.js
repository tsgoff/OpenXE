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

test.describe('Finance, Batch/MHD Warehouse, Tasks, and Time Tracking flows', () => {
  test('marks invoice as paid and unpaid, and loads Mahnwesen and Kontoauszüge cleanly', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const customerName = `E2E Finance Kunde ${suffix}`;
    const articleName = `E2E Finance Artikel ${suffix}`;
    const articleNumber = `FIN-${suffix}`;

    const customer = await createAddress(page, pageErrors, {
      name: customerName,
      email: `finance-${suffix}@openxe.local`,
      role: 'kunde',
    });
    await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
    });

    // Create & release invoice
    const invCreateRes = await page.goto(
      '/www/index.php?module=rechnung&action=create&anlegen=1',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, invCreateRes, pageErrors, 'Rechnung create');
    await expect(page).toHaveURL(/module=rechnung&action=edit.*id=\d+/);
    const rechnungId = page.url().match(/[?&]id=(\d+)/)[1];

    await page.fill('input[name="adresse"]', `${customer.kundennummer} ${customerName}`);
    await clickUebernehmenAndWait(
      page,
      page.locator('input[type="button"][value="übernehmen"]').first()
    );

    await addDocumentPosition(page, 'rechnung', rechnungId, {
      articleNumber,
      articleName,
      qty: '1',
      price: '100,00',
    });

    const relRes = await page.goto(
      `/www/index.php?module=rechnung&action=freigabe&id=${rechnungId}&freigabe=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, relRes, pageErrors, 'Rechnung freigabe');

    // Verify Mahnwesen (dunning) and Kontoauszüge (bank statements) modules load cleanly
    for (const view of [
      { name: 'Mahnwesen Liste', url: '/www/index.php?module=mahnwesen&action=list' },
      { name: 'Mahnwesen Stufen', url: '/www/index.php?module=mahnwesen&action=stufe_list' },
      { name: 'Kontoauszüge', url: '/www/index.php?module=kontoauszuege&action=list' },
    ]) {
      const res = await page.goto(view.url, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, res, pageErrors, view.name);
    }

    // Mark invoice manually as paid -> verify payment status switches to bezahlt
    const markPaidRes = await page.goto(
      `/www/index.php?module=rechnung&action=manuellbezahltmarkiert&id=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, markPaidRes, pageErrors, 'Rechnung manuell bezahlt');
    expect(
      await page.locator('option[value="manuellbezahltentfernen"]').count(),
      'Paid invoice should offer manuellbezahltentfernen action'
    ).toBeGreaterThanOrEqual(1);

    // Reverse manual paid -> verify payment status switches back to offen
    const unmarkPaidRes = await page.goto(
      `/www/index.php?module=rechnung&action=manuellbezahltentfernen&id=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, unmarkPaidRes, pageErrors, 'Rechnung bezahlt entfernen');
    expect(
      await page.locator('option[value="manuellbezahltmarkiert"]').count(),
      'Unpaid invoice should offer manuellbezahltmarkiert action again'
    ).toBeGreaterThanOrEqual(1);
  });

  test('books stock in with Charge and MHD and verifies batch/expiry inventory', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const articleName = `E2E ChargeMHD Artikel ${suffix}`;
    const articleNumber = `CHG-${suffix}`;
    const batchCode = `LOT-${suffix}`;
    const expiryDate = '31.12.2028';

    const article = await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
      lagerartikel: true,
      chargenverwaltung: '2',
      mindesthaltbarkeitsdatum: true,
    });

    // Step 1: enter quantity & article number
    const inRes = await page.goto('/www/index.php?module=lager&action=bucheneinlagern', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, inRes, pageErrors, 'Lager Einlagern Charge/MHD step 1');

    await page.fill('#menge', '5');
    await page.fill('#nummer', articleNumber);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    // Step 2: fill MHD, Charge, and Regal and submit
    await expect(page.locator('#regal')).toBeVisible();
    await expect(page.locator('#charge')).toBeVisible();
    await expect(page.locator('#mhd')).toBeVisible();
    await page.fill('#mhd', expiryDate);
    await page.fill('#charge', batchCode);
    await page.fill('#regal', 'Lagerplatz1');

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    // Verify warehouse tab shows stock + Lagerplatz1 and Chargen tab loads cleanly
    const stockRes = await page.goto(
      `/www/index.php?module=artikel&action=lager&id=${article.id}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, stockRes, pageErrors, 'Artikel Lager after Charge/MHD');
    await expect(page.locator('body')).toContainText('Lagerplatz1');
    await expect(page.locator('body')).toContainText('5');

    const mhdRes = await page.goto(
      `/www/index.php?module=artikel&action=mindesthaltbarkeitsdatum&id=${article.id}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, mhdRes, pageErrors, 'Artikel MHD/Charge tab');
    await expect(page.locator('body')).toContainText(batchCode);
    await expect(page.locator('body')).toContainText(expiryDate);
    await expect(page.locator('body')).not.toContainText('zu wenig vorhanden');
  });

  test('creates a task (Aufgabe), persists after reload, generates PDF, and completes it', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const taskTitle = `E2E Aufgabe ${suffix}`;

    const createRes = await page.goto('/www/index.php?module=aufgaben&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Aufgabe create');

    await page.fill('input[name="aufgabe"]', taskTitle);

    await Promise.all([
      page.waitForURL(/module=aufgaben&action=edit.*id=\d+/),
      page.locator('input[type="submit"][value="Speichern"]:visible').first().click(),
    ]);
    const taskId = page.url().match(/[?&]id=(\d+)/)[1];

    // Verify task persisted via OpenXE's Aufgaben JSON API (HandleTaskGetAction)
    const getRes = await page.request.post('/www/index.php?module=aufgaben&action=edit&cmd=get', {
      form: { id: taskId },
    });
    expect(getRes.status(), 'Aufgabe cmd=get should return HTTP 200').toBe(200);
    const taskData = await getRes.json();
    expect(taskData.aufgabe).toBe(taskTitle);

    const pdfRes = await page.request.get('/www/index.php?module=aufgaben&action=pdf');
    await assertValidPdfResponse(pdfRes, 'Aufgaben PDF');

    const doneRes = await page.goto(
      `/www/index.php?module=aufgaben&action=abschluss&id=${taskId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, doneRes, pageErrors, 'Aufgabe Abschluss');
  });

  test('books time tracking entry (Zeiterfassung) and loads Wareneingang views cleanly', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const activity = `E2E Zeiteintrag ${suffix}`;

    // Switch Zeiterfassung to Formular view and book a 1-hour entry
    const formRes = await page.goto(
      '/www/index.php?module=zeiterfassung&action=create&cmd=formularansicht',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, formRes, pageErrors, 'Zeiterfassung Formularansicht');

    const formTab = page.locator('#tabs-1');
    await expect(formTab.locator('#aufgabe')).toBeVisible();
    // Avoid jQuery UI timepicker focus/blur resetting bisZeit to 00:00: set vonZeit and use OpenXE's "1 Std" button
    await formTab.locator('#vonZeit').evaluate((el) => {
      el.value = '10:00';
    });
    await formTab.locator('input[type="button"][value="1 Std"]').first().click();
    await expect(formTab.locator('#bisZeit')).toHaveValue('11:00');
    await formTab.locator('#aufgabe').fill(activity);

    const [bookRes] = await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      formTab.locator('input[type="submit"][name="ok"]').first().click(),
    ]);
    await assertHealthyOpenXePage(page, bookRes, pageErrors, 'Zeiterfassung after booking');
    await expect(page.locator('body')).toContainText('Zeit erfolgreich gebucht');

    // Verify Wareneingang overview & Paketannahme views load cleanly
    for (const view of [
      { name: 'Wareneingang Liste', url: '/www/index.php?module=wareneingang&action=list' },
      {
        name: 'Wareneingang Paketannahme',
        url: '/www/index.php?module=wareneingang&action=paketannahme',
      },
    ]) {
      const res = await page.goto(view.url, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, res, pageErrors, view.name);
    }
  });
});
