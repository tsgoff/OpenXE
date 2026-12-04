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

test.describe('Quote-to-Delivery-and-CreditNote flow (Angebot -> Auftrag -> Lieferschein -> Rechnung -> Gutschrift)', () => {
  test('converts quote to order, delivery note, invoice, and credit note with valid PDFs', async ({
    page,
  }) => {
    test.setTimeout(150_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const customerName = `E2E Quote Kunde ${suffix}`;
    const customerEmail = `quote-${suffix}@openxe.local`;
    const articleName = `E2E Quote Artikel ${suffix}`;
    const articleNumber = `QTE-${suffix}`;

    // 1) Master data: Customer + Stock Article (lagerartikel required for Lieferschein)
    const customer = await createAddress(page, pageErrors, {
      name: customerName,
      email: customerEmail,
      role: 'kunde',
    });
    await createArticle(page, pageErrors, {
      name: articleName,
      number: articleNumber,
      lagerartikel: true,
    });

    // 2) Create Angebot, assign customer, add position, release, check PDF
    const quoteCreateRes = await page.goto(
      '/www/index.php?module=angebot&action=create&anlegen=1',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, quoteCreateRes, pageErrors, 'Angebot create');
    await expect(page).toHaveURL(/module=angebot&action=edit.*id=\d+/);
    const angebotId = page.url().match(/[?&]id=(\d+)/)[1];

    await page.fill('input[name="adresse"]', `${customer.kundennummer} ${customerName}`);
    await clickUebernehmenAndWait(
      page,
      page.locator('input[type="button"][value="übernehmen"]').first()
    );
    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);

    await addDocumentPosition(page, 'angebot', angebotId, {
      articleNumber,
      articleName,
      qty: '3',
      price: '25,00',
    });

    const quoteRelRes = await page.goto(
      `/www/index.php?module=angebot&action=freigabe&id=${angebotId}&freigabe=${angebotId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, quoteRelRes, pageErrors, 'Angebot freigabe');

    const quotePdfRes = await page.request.get(
      `/www/index.php?module=angebot&action=pdf&id=${angebotId}`
    );
    await assertValidPdfResponse(quotePdfRes, `Angebot PDF #${angebotId}`);

    // 3) Convert Angebot -> Auftrag, verify customer carried over, release Auftrag
    const toOrderRes = await page.goto(
      `/www/index.php?module=angebot&action=auftrag&id=${angebotId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, toOrderRes, pageErrors, 'Angebot -> Auftrag');
    await expect(page).toHaveURL(/module=auftrag&action=edit.*id=\d+/);
    const auftragId = page.url().match(/[?&]id=(\d+)/)[1];
    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);

    const orderRelRes = await page.goto(
      `/www/index.php?module=auftrag&action=freigabe&id=${auftragId}&freigabe=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, orderRelRes, pageErrors, 'Auftrag freigabe');

    // 4) Convert Auftrag -> Lieferschein, release Lieferschein, check PDF
    const toDeliveryRes = await page.goto(
      `/www/index.php?module=auftrag&action=lieferschein&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, toDeliveryRes, pageErrors, 'Auftrag -> Lieferschein');
    await expect(page).toHaveURL(/module=lieferschein&action=edit.*id=\d+/);
    const lieferscheinId = page.url().match(/[?&]id=(\d+)/)[1];
    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);

    const delRelRes = await page.goto(
      `/www/index.php?module=lieferschein&action=freigabe&id=${lieferscheinId}&freigabe=${lieferscheinId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, delRelRes, pageErrors, 'Lieferschein freigabe');

    const delPdfRes = await page.request.get(
      `/www/index.php?module=lieferschein&action=pdf&id=${lieferscheinId}`
    );
    await assertValidPdfResponse(delPdfRes, `Lieferschein PDF #${lieferscheinId}`);

    // 5) Convert Auftrag -> Rechnung, release Rechnung
    const toInvRes = await page.goto(
      `/www/index.php?module=auftrag&action=rechnung&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, toInvRes, pageErrors, 'Auftrag -> Rechnung');
    await expect(page).toHaveURL(/module=rechnung&action=edit.*id=\d+/);
    const rechnungId = page.url().match(/[?&]id=(\d+)/)[1];

    const invRelRes = await page.goto(
      `/www/index.php?module=rechnung&action=freigabe&id=${rechnungId}&freigabe=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, invRelRes, pageErrors, 'Rechnung freigabe');

    // 6) Convert Rechnung -> Gutschrift (Storno/Credit Note), release Gutschrift, check PDF
    const toCreditRes = await page.goto(
      `/www/index.php?module=rechnung&action=gutschrift&id=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, toCreditRes, pageErrors, 'Rechnung -> Gutschrift');
    await expect(page).toHaveURL(/module=gutschrift&action=edit.*id=\d+/);
    const gutschriftId = page.url().match(/[?&]id=(\d+)/)[1];
    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);

    const creditRelRes = await page.goto(
      `/www/index.php?module=gutschrift&action=freigabe&id=${gutschriftId}&freigabe=${gutschriftId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, creditRelRes, pageErrors, 'Gutschrift freigabe');

    const creditPdfRes = await page.request.get(
      `/www/index.php?module=gutschrift&action=pdf&id=${gutschriftId}`
    );
    await assertValidPdfResponse(creditPdfRes, `Gutschrift PDF #${gutschriftId}`);
  });
});
