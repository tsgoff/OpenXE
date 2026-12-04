// @ts-check
const { test, expect } = require('@playwright/test');
const {
  trackPageErrors,
  assertHealthyOpenXePage,
  assertValidPdfResponse,
} = require('./helpers/assertions');

/**
 * Poll Mailpit API until an email to the given recipient arrives.
 * @param {import('@playwright/test').APIRequestContext} request
 * @param {string} mailpitUrl
 * @param {string} recipientEmail
 */
async function waitForMailpitMessage(request, mailpitUrl, recipientEmail) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const res = await request.get(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${recipientEmail}`)}`
    );
    if (res.status() === 200) {
      const payload = await res.json();
      if (Array.isArray(payload.messages) && payload.messages.length > 0) {
        return payload.messages[0];
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

test.describe('Full E2E sales flow (Kunde -> Artikel -> Auftrag -> Rechnung -> PDF -> Mailpit)', () => {
  test('runs complete order-to-invoice-to-email workflow', async ({ page, request }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const mailpitUrl = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';
    const suffix = Date.now().toString().slice(-6);
    const customerName = `E2E Flow Kunde ${suffix}`;
    const customerEmail = `flow-${suffix}@openxe.local`;
    const articleName = `E2E Flow Artikel ${suffix}`;
    const articleNumber = `FLOW-${suffix}`;

    // 1) Create customer address
    const addrCreateRes = await page.goto('/www/index.php?module=adresse&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, addrCreateRes, pageErrors, 'Flow: Adresse create');

    await page.fill('input[name="name"]', customerName);
    await page.fill('input[name="strasse"]', 'Flowstrasse 10');
    await page.fill('input[name="plz"]', '86150');
    await page.fill('input[name="ort"]', 'Augsburg');
    await page.fill('input[name="email"]', customerEmail);

    const addrSaveBtn = page.locator('input[type="submit"][name="speichern"]:visible').first();
    await Promise.all([
      page.waitForURL(/module=adresse&action=edit.*id=\d+/),
      addrSaveBtn.click(),
    ]);

    const adresseIdMatch = page.url().match(/[?&]id=(\d+)/);
    expect(adresseIdMatch, 'Adresse ID should be present in URL').not.toBeNull();
    const adresseId = adresseIdMatch[1];

    // Assign "Kunde" role so OpenXE generates an official Kundennummer
    const kundeCheckbox = page.locator('input[type="checkbox"][name="kunde"]').first();
    await expect(kundeCheckbox).toBeVisible();
    await kundeCheckbox.check();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submitrolle"]').first().click(),
    ]);

    const addrEditRes = await page.goto(
      `/www/index.php?module=adresse&action=edit&id=${adresseId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, addrEditRes, pageErrors, 'Flow: Adresse edit after Kunde role');

    const kundennummer = (await page.locator('input[name="kundennummer"]').inputValue()).trim();
    expect(kundennummer, 'Customer should have received a Kundennummer').not.toBe('');

    // 2) Create article
    const artCreateRes = await page.goto('/www/index.php?module=artikel&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, artCreateRes, pageErrors, 'Flow: Artikel create');

    await page.fill('input[name="name_de"]', articleName);
    await page.fill('input[name="nummer"]', articleNumber);

    const artSaveBtn = page.locator('input[type="submit"][name="speichern"]:visible').first();
    await Promise.all([
      page.waitForURL(/module=artikel&action=edit.*id=\d+/),
      artSaveBtn.click(),
    ]);

    // 3) Create draft sales order and assign customer via "übernehmen"
    const orderCreateRes = await page.goto(
      '/www/index.php?module=auftrag&action=create&anlegen=1',
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, orderCreateRes, pageErrors, 'Flow: Auftrag create');

    const auftragIdMatch = page.url().match(/[?&]id=(\d+)/);
    expect(auftragIdMatch, 'Auftrag ID should be present in URL').not.toBeNull();
    const auftragId = auftragIdMatch[1];

    await page.fill('input[name="adresse"]', `${kundennummer} ${customerName}`);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('#kundestyle input[type="button"]').first().click(),
    ]);

    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);
    await expect(page.locator('input[name="email"]')).toHaveValue(customerEmail);

    // 4) Add article position to sales order (triggers OpenXE's AJAX ArtikelAjaxWerte lookup)
    const posRes = await page.goto(
      `/www/index.php?module=auftrag&action=positionen&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    expect(posRes && posRes.status()).toBeLessThan(400);

    await page.fill('#artikel', articleNumber);
    await page.locator('#artikel').press('Tab');
    // Wait for selectafterblur() -> ArtikelAjaxWerte to auto-populate #nummer and #artikel
    await expect(page.locator('#nummer')).toHaveValue(articleNumber);

    await page.fill('#menge', '2');
    await page.locator('#menge').press('Tab');
    // Allow selectafterblurmenge() (200ms timer + AJAX) to settle before entering manual price
    await page.waitForTimeout(500);

    await page.fill('#preis', '49,90');
    await expect(page.locator('#nummer')).toHaveValue(articleNumber);

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="ajaxbuchen"]').first().click(),
    ]);

    await expect(page.locator('body')).toContainText(articleName);

    // 5) Release sales order (Freigabe) and verify Auftrag PDF
    const orderReleaseRes = await page.goto(
      `/www/index.php?module=auftrag&action=freigabe&id=${auftragId}&freigabe=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, orderReleaseRes, pageErrors, 'Flow: Auftrag freigabe');
    await expect(page).toHaveURL(new RegExp(`module=auftrag&action=edit.*id=${auftragId}`));

    const orderPdfRes = await page.request.get(
      `/www/index.php?module=auftrag&action=pdf&id=${auftragId}`
    );
    await assertValidPdfResponse(orderPdfRes, `Flow: Auftrag PDF #${auftragId}`);

    // 6) Convert sales order -> invoice (Weiterführen als Rechnung)
    const toInvoiceRes = await page.goto(
      `/www/index.php?module=auftrag&action=rechnung&id=${auftragId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, toInvoiceRes, pageErrors, 'Flow: Auftrag -> Rechnung');
    await expect(page).toHaveURL(/module=rechnung&action=edit.*id=\d+/);

    const rechnungIdMatch = page.url().match(/[?&]id=(\d+)/);
    expect(rechnungIdMatch, 'Rechnung ID should be present in URL').not.toBeNull();
    const rechnungId = rechnungIdMatch[1];

    await expect(page.locator('input[name="name"]')).toHaveValue(customerName);
    await expect(page.locator('input[name="email"]')).toHaveValue(customerEmail);

    // 7) Release invoice (Freigabe) and verify Rechnung PDF
    const invReleaseRes = await page.goto(
      `/www/index.php?module=rechnung&action=freigabe&id=${rechnungId}&freigabe=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, invReleaseRes, pageErrors, 'Flow: Rechnung freigabe');
    await expect(page).toHaveURL(new RegExp(`module=rechnung&action=edit.*id=${rechnungId}`));

    const invPdfRes = await page.request.get(
      `/www/index.php?module=rechnung&action=pdf&id=${rechnungId}`
    );
    await assertValidPdfResponse(invPdfRes, `Flow: Rechnung PDF #${rechnungId}`);

    // 8) Send invoice via E-Mail and verify delivery + PDF attachment in Mailpit
    const sendPageRes = await page.goto(
      `/www/index.php?module=rechnung&action=abschicken&id=${rechnungId}`,
      { waitUntil: 'networkidle' }
    );
    expect(sendPageRes && sendPageRes.status()).toBeLessThan(400);

    const manualToggle = page.locator('#ansprechpartnermanuellverwenden');
    if (await manualToggle.isVisible()) {
      if (!(await manualToggle.isChecked())) {
        await manualToggle.check();
      }
    }
    const manualEmailInput = page.locator('#ansprechpartnermanuell');
    await expect(manualEmailInput).toBeVisible();
    await manualEmailInput.fill(customerEmail);

    // Ensure only "per E-Mail" is selected
    for (const val of ['brief', 'fax', 'telefon', 'sonstiges']) {
      const box = page.locator(`input[name="senden[]"][value="${val}"]`);
      if ((await box.count()) > 0 && (await box.isChecked())) {
        await box.uncheck();
      }
    }
    const emailCheck = page.locator('#emailchecked');
    await expect(emailCheck).toBeVisible();
    await emailCheck.check();

    // Ensure an E-Mail sender account is selected if available
    const emailFrom = page.locator('select[name="email_from"]');
    if ((await emailFrom.count()) > 0) {
      const options = await emailFrom.locator('option').allTextContents();
      const e2eIdx = options.findIndex((o) => o.includes('e2e@openxe.local'));
      if (e2eIdx >= 0) {
        await emailFrom.selectOption({ index: e2eIdx });
      }
    }

    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submit"]').first().click(),
    ]);

    const mailSummary = await waitForMailpitMessage(request, mailpitUrl, customerEmail);
    expect(
      mailSummary,
      `Expected invoice email to ${customerEmail} to arrive in Mailpit`
    ).not.toBeNull();

    const detailRes = await request.get(`${mailpitUrl}/api/v1/message/${mailSummary.ID}`);
    expect(detailRes.status()).toBe(200);
    const detail = await detailRes.json();

    const recipients = (detail.To || []).map((t) => (t.Address || '').toLowerCase());
    expect(recipients).toContain(customerEmail.toLowerCase());

    const attachments = detail.Attachments || [];
    const pdfAttachments = attachments.filter((a) =>
      (a.FileName || '').toLowerCase().endsWith('.pdf')
    );
    expect(
      pdfAttachments.length,
      `Expected at least one .pdf attachment in Mailpit message, got: ${JSON.stringify(attachments)}`
    ).toBeGreaterThanOrEqual(1);
  });
});
