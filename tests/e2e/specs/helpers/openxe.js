// @ts-check
const { expect } = require('@playwright/test');
const { assertHealthyOpenXePage } = require('./assertions');

/**
 * Create a new OpenXE address via UI and optionally assign Kunde or Lieferant role.
 * @param {import('@playwright/test').Page} page
 * @param {string[]} pageErrors
 * @param {{ name: string, email: string, strasse?: string, plz?: string, ort?: string, role?: 'kunde' | 'lieferant' }} opts
 */
async function createAddress(page, pageErrors, opts) {
  const createRes = await page.goto('/www/index.php?module=adresse&action=create', {
    waitUntil: 'networkidle',
  });
  await assertHealthyOpenXePage(page, createRes, pageErrors, `Adresse create (${opts.name})`);

  await page.fill('input[name="name"]', opts.name);
  await page.fill('input[name="strasse"]', opts.strasse || 'Testweg 10');
  await page.fill('input[name="plz"]', opts.plz || '86150');
  await page.fill('input[name="ort"]', opts.ort || 'Augsburg');
  await page.fill('input[name="email"]', opts.email);

  const saveBtn = page.locator('input[type="submit"][name="speichern"]:visible').first();
  await Promise.all([
    page.waitForURL(/module=adresse&action=edit.*id=\d+/),
    saveBtn.click(),
  ]);

  const idMatch = page.url().match(/[?&]id=(\d+)/);
  expect(idMatch, 'Adresse ID should be present in URL').not.toBeNull();
  const id = idMatch[1];

  let kundennummer = '';
  let lieferantennummer = '';

  if (opts.role) {
    const roleBox = page.locator(`input[type="checkbox"][name="${opts.role}"]`).first();
    await expect(roleBox).toBeVisible();
    await roleBox.check();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.locator('input[type="submit"][name="submitrolle"]').first().click(),
    ]);

    const editRes = await page.goto(`/www/index.php?module=adresse&action=edit&id=${id}`, {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, editRes, pageErrors, `Adresse edit after ${opts.role} role`);

    if (opts.role === 'kunde') {
      kundennummer = (await page.locator('input[name="kundennummer"]').inputValue()).trim();
      expect(kundennummer, 'Customer should have received a Kundennummer').not.toBe('');
    } else if (opts.role === 'lieferant') {
      lieferantennummer = (await page.locator('input[name="lieferantennummer"]').inputValue()).trim();
      expect(lieferantennummer, 'Supplier should have received a Lieferantennummer').not.toBe('');
    }
  }

  return { id, kundennummer, lieferantennummer };
}

/**
 * Create a new OpenXE article via UI.
 * @param {import('@playwright/test').Page} page
 * @param {string[]} pageErrors
 * @param {{ name: string, number: string, lagerartikel?: boolean, stueckliste?: boolean, chargenverwaltung?: string, mindesthaltbarkeitsdatum?: boolean }} opts
 */
async function createArticle(page, pageErrors, opts) {
  const createRes = await page.goto('/www/index.php?module=artikel&action=create', {
    waitUntil: 'networkidle',
  });
  await assertHealthyOpenXePage(page, createRes, pageErrors, `Artikel create (${opts.number})`);

  await page.fill('input[name="name_de"]', opts.name);
  await page.fill('input[name="nummer"]', opts.number);

  if (opts.lagerartikel) {
    const lagerBox = page.locator('input[type="checkbox"][name="lagerartikel"]').first();
    if ((await lagerBox.count()) > 0 && !(await lagerBox.isChecked())) {
      await lagerBox.check();
    }
  }

  if (opts.stueckliste) {
    const bomBox = page.locator('input[type="checkbox"][name="stueckliste"]').first();
    if ((await bomBox.count()) > 0 && !(await bomBox.isChecked())) {
      await bomBox.check();
    }
  }

  if (opts.chargenverwaltung) {
    await page.selectOption('select[name="chargenverwaltung"]', opts.chargenverwaltung);
  }

  if (opts.mindesthaltbarkeitsdatum) {
    const mhdBox = page.locator('input[type="checkbox"][name="mindesthaltbarkeitsdatum"]').first();
    if ((await mhdBox.count()) > 0 && !(await mhdBox.isChecked())) {
      await mhdBox.check();
    }
  }

  const saveBtn = page.locator('input[type="submit"][name="speichern"]:visible').first();
  await Promise.all([
    page.waitForURL(/module=artikel&action=edit.*id=\d+/),
    saveBtn.click(),
  ]);

  const idMatch = page.url().match(/[?&]id=(\d+)/);
  expect(idMatch, 'Artikel ID should be present in URL').not.toBeNull();

  return { id: idMatch[1], name: opts.name, number: opts.number };
}

/**
 * Add an article position to an OpenXE document (angebot, auftrag, bestellung, rechnung, gutschrift)
 * using OpenXE's real AJAX ArtikelAjaxWerte lookup + ajaxbuchen submit.
 * @param {import('@playwright/test').Page} page
 * @param {string} moduleName
 * @param {string} docId
 * @param {{ articleNumber: string, articleName: string, qty?: string, price?: string }} opts
 */
async function addDocumentPosition(page, moduleName, docId, opts) {
  const posRes = await page.goto(
    `/www/index.php?module=${moduleName}&action=positionen&id=${docId}`,
    { waitUntil: 'networkidle' }
  );
  expect(posRes && posRes.status()).toBeLessThan(400);

  await page.fill('#artikel', opts.articleNumber);
  await page.locator('#artikel').press('Tab');
  await expect(page.locator('#nummer')).toHaveValue(opts.articleNumber);

  await page.fill('#menge', opts.qty || '1');
  await page.locator('#menge').press('Tab');
  await page.waitForTimeout(500);

  if (opts.price !== undefined) {
    const preisInput = page.locator('#preis');
    if ((await preisInput.count()) > 0 && (await preisInput.isVisible())) {
      await preisInput.fill(opts.price);
    }
  }

  await expect(page.locator('#nummer')).toHaveValue(opts.articleNumber);

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'networkidle' }),
    page.locator('input[type="submit"][name="ajaxbuchen"]').first().click(),
  ]);

  await expect(page.locator('body')).toContainText(opts.articleName);
}

/**
 * Accept any JS confirm() dialog triggered by OpenXE's "übernehmen" button and click it.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Locator} buttonLocator
 */
async function clickUebernehmenAndWait(page, buttonLocator) {
  const dialogHandler = (dialog) => dialog.accept().catch(() => {});
  page.on('dialog', dialogHandler);
  try {
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      buttonLocator.click(),
    ]);
  } finally {
    page.off('dialog', dialogHandler);
  }
}

module.exports = {
  createAddress,
  createArticle,
  addDocumentPosition,
  clickUebernehmenAndWait,
};
