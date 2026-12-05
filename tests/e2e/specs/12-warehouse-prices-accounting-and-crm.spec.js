// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');
const {
  createAddress,
  createArticle,
  addDocumentPosition,
  clickUebernehmenAndWait,
} = require('./helpers/openxe');

test.describe('Warehouse Transfer, Supplier Credit Notes, Document Copy/UndoStorno, Accounting & CRM', () => {
  test('creates a 2nd storage bin, transfers stock (Schnellumlagern), and creates a supplier credit note', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const targetBin = `E2EBIN${suffix}`;
    const articleName = `E2E Transfer Artikel ${suffix}`;
    const articleNumber = `TRF-${suffix}`;
    const supplierName = `E2E Lieferant LG ${suffix}`;
    const creditRef = `LG-${suffix}`;

    // 1) Create a 2nd storage bin inside Warehouse #1 (form lives in Tab 2)
    const binPageRes = await page.goto('/www/index.php?module=lager&action=platz&id=1', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, binPageRes, pageErrors, 'Lager Platz create');
    await page.locator('a[href="#tabs-2"]').click();
    await expect(page.locator('#kurzbezeichnung')).toBeVisible();
    await page.fill('#kurzbezeichnung', targetBin);
    const [binSaveRes] = await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="speichern"]:visible').first().click(),
    ]);
    await assertHealthyOpenXePage(page, binSaveRes, pageErrors, 'Lager Platz after save');

    // 2) Create stock article and book +8 units into Lagerplatz1
    const article = await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
      lagerartikel: true,
    });

    const inRes = await page.goto('/www/index.php?module=lager&action=bucheneinlagern', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, inRes, pageErrors, 'Einlagern before transfer');
    await page.fill('#menge', '8');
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

    // 3) Transfer 5 units to the newly created storage bin via Schnellumlagern
    const trfRes = await page.goto('/www/index.php?module=lager&action=schnellumlagern', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, trfRes, pageErrors, 'Lager Schnellumlagern');
    await page.fill('#menge', '5');
    await page.fill('#nummer', articleNumber);
    await page.fill('#ziellager', targetBin);
    const [trfDoneRes] = await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);
    await assertHealthyOpenXePage(page, trfDoneRes, pageErrors, 'Lager Schnellumlagern result');
    await expect(page.locator('body')).toContainText('wurde 5 mal umgelagert');

    const stockRes = await page.goto(
      `/www/index.php?module=artikel&action=lager&id=${article.id}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, stockRes, pageErrors, 'Artikel Lager after transfer');
    await expect(page.locator('body')).toContainText(targetBin);

    // 4) Create Supplier Credit Note (Lieferantengutschrift) + verify Bestellvorschlag view
    const supplier = await createAddress(page, pageErrors, {
      name: supplierName,
      email: `lg-${suffix}@openxe.local`,
      role: 'lieferant',
    });

    const lgCreateRes = await page.goto(
      '/www/index.php?module=lieferantengutschrift&action=create',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, lgCreateRes, pageErrors, 'Lieferantengutschrift create');
    await page.fill('#adresse', `${supplier.lieferantennummer} ${supplierName}`);
    await page.fill('#rechnung', creditRef);
    await page.fill('#rechnungsdatum', '01.04.2026');
    await page.fill('#betrag', '50.00');

    await Promise.all([
      page.waitForURL(/module=lieferantengutschrift&action=edit.*id=\d+/),
      page.locator('button[name="submit"][value="speichern"]').first().click(),
    ]);
    const lgReload = await page.reload({ waitUntil: 'networkidle' });
    await assertHealthyOpenXePage(page, lgReload, pageErrors, 'Lieferantengutschrift reload');
    await expect(page.locator('#rechnung')).toHaveValue(creditRef);

    const bvRes = await page.goto('/www/index.php?module=bestellvorschlag&action=list', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, bvRes, pageErrors, 'Bestellvorschlag list');
  });

  test('copies sales order, checks article price tabs, and tests invoice undo-storno', async ({
    page,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const customerName = `E2E CopyStorno Kunde ${suffix}`;
    const articleName = `E2E CopyStorno Artikel ${suffix}`;
    const articleNumber = `CPY-${suffix}`;

    const customer = await createAddress(page, pageErrors, {
      name: customerName,
      email: `cpy-${suffix}@openxe.local`,
      role: 'kunde',
    });
    const article = await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
    });

    // Verify sales & purchase price tabs on article load cleanly
    for (const tab of ['verkauf', 'einkauf']) {
      const res = await page.goto(
        `/www/index.php?module=artikel&action=${tab}&id=${article.id}`,
        { waitUntil: 'networkidle' }
      );
      await assertHealthyOpenXePage(page, res, pageErrors, `Artikel ${tab} tab`);
    }

    // Create sales order with customer + position, then copy it (auftrag&action=copy)
    const ordRes = await page.goto('/www/index.php?module=auftrag&action=create&anlegen=1', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, ordRes, pageErrors, 'Auftrag create for copy');
    const auftragId = page.url().match(/[?&]id=(\d+)/)[1];

    await page.fill('input[name="adresse"]', `${customer.kundennummer} ${customerName}`);
    await clickUebernehmenAndWait(
      page,
      page.locator('input[type="button"][value="übernehmen"]').first()
    );
    await addDocumentPosition(page, 'auftrag', auftragId, {
      articleNumber,
      articleName,
      qty: '2',
      price: '33,00',
    });

    const copyRes = await page.goto(
      `/www/index.php?module=auftrag&action=copy&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, copyRes, pageErrors, 'Auftrag copy');
    await expect(page).toHaveURL(/module=auftrag&action=edit.*id=\d+/);
    const copiedId = page.url().match(/[?&]id=(\d+)/)[1];
    expect(copiedId, 'Copied order should receive a new distinct ID').not.toBe(auftragId);
    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);

    // Convert original order -> invoice -> release -> undo-storno check
    const invRes = await page.goto(
      `/www/index.php?module=auftrag&action=rechnung&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, invRes, pageErrors, 'Auftrag -> Rechnung');
    const rechnungId = page.url().match(/[?&]id=(\d+)/)[1];

    const relRes = await page.goto(
      `/www/index.php?module=rechnung&action=freigabe&id=${rechnungId}&freigabe=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, relRes, pageErrors, 'Rechnung freigabe');

    const undoRes = await page.goto(
      `/www/index.php?module=rechnung&action=undostorno&id=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, undoRes, pageErrors, 'Rechnung undostorno');
    await expect(page).toHaveURL(new RegExp(`module=rechnung&action=edit.*id=${rechnungId}`));
  });

  test('creates a Cost Center (Kostenstelle) and loads accounting/controlling views cleanly', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-5);
    const costCenterNr = `KST${suffix}`;
    const costCenterDesc = `E2E Kostenstelle ${suffix}`;

    const createRes = await page.goto('/www/index.php?module=kostenstellen&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Kostenstelle create');

    await page.locator('input[name="nummer"]:visible').first().fill(costCenterNr);
    await page.locator('input[name="beschreibung"]:visible').first().fill(costCenterDesc);

    const [saveRes] = await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]:visible').first().click(),
    ]);
    await expect(page).toHaveURL(/module=kostenstellen&action=list/);
    await assertHealthyOpenXePage(page, saveRes, pageErrors, 'Kostenstelle list after create');
    await expect(page.locator('body')).toContainText('erfolgreich angelegt');

    for (const view of [
      { name: 'Buchhaltungsexport', url: '/www/index.php?module=exportbuchhaltung&action=list' },
      { name: 'Zahlungsverkehr', url: '/www/index.php?module=zahlungsverkehr&action=list' },
      { name: 'Rechnungslauf', url: '/www/index.php?module=rechnungslauf&action=list' },
      { name: 'Konten', url: '/www/index.php?module=konten&action=list' },
    ]) {
      const res = await page.goto(view.url, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, res, pageErrors, view.name);
    }
  });

  test('creates a calendar event, toggles Stechuhr (clock in/out), and loads reports & templates', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const eventTitle = `E2E Termin ${suffix}`;

    // 1) Open Kalender and create an event via OpenXE's calendar POST endpoint
    const calRes = await page.goto('/www/index.php?module=kalender&action=list', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, calRes, pageErrors, 'Kalender list');

    const createEventRes = await page.request.post(
      '/www/index.php?module=kalender&action=list',
      {
        form: {
          mode: 'new',
          submitForm: '1',
          noRedirect: '1',
          titel: eventTitle,
          datum: '15.05.2026',
          datum_bis: '15.05.2026',
          von: '10:00',
          bis: '11:00',
          public: '1',
          beschreibung: `E2E Kalender Event ${suffix}`,
        },
      }
    );
    expect(createEventRes.status(), 'Kalender event creation should return < 400').toBeLessThan(400);

    // Query calendar JSON feed for May 2026 and verify our new event is returned
    const startTs = Math.floor(new Date('2026-05-01T00:00:00Z').getTime() / 1000);
    const endTs = Math.floor(new Date('2026-05-31T23:59:59Z').getTime() / 1000);
    const feedRes = await page.request.get(
      `/www/index.php?module=kalender&action=data&start=${startTs}&end=${endTs}`
    );
    expect(feedRes.status(), 'Kalender data feed should return HTTP 200').toBe(200);
    const feedBody = await feedRes.text();
    expect(feedBody).toContain(eventTitle);

    // 2) Stechuhr (Clock In -> Clock Out)
    const inClockRes = await page.goto(
      '/www/index.php?module=stechuhr&action=change&cmd=kommen&smodule=welcome&saction=start',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, inClockRes, pageErrors, 'Stechuhr kommen');

    const outClockRes = await page.goto(
      '/www/index.php?module=stechuhr&action=change&cmd=gehen&smodule=welcome&saction=start',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, outClockRes, pageErrors, 'Stechuhr gehen');

    // 3) Reports, Import & Export templates
    for (const view of [
      { name: 'Berichte', url: '/www/index.php?module=berichte&action=list' },
      { name: 'Importvorlagen', url: '/www/index.php?module=importvorlage&action=list' },
      { name: 'Exportvorlagen', url: '/www/index.php?module=exportvorlage&action=list' },
    ]) {
      const res = await page.goto(view.url, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, res, pageErrors, view.name);
    }
  });
});
