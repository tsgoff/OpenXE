// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');

const CORE_MODULES = [
  { name: 'Startseite (welcome)', module: 'welcome', path: '/www/index.php?module=welcome&action=start' },
  { name: 'Adressen', module: 'adresse', path: '/www/index.php?module=adresse&action=list' },
  { name: 'Artikel', module: 'artikel', path: '/www/index.php?module=artikel&action=list' },
  { name: 'Angebote', module: 'angebot', path: '/www/index.php?module=angebot&action=list' },
  { name: 'Aufträge', module: 'auftrag', path: '/www/index.php?module=auftrag&action=list' },
  { name: 'Lieferscheine', module: 'lieferschein', path: '/www/index.php?module=lieferschein&action=list' },
  { name: 'Rechnungen', module: 'rechnung', path: '/www/index.php?module=rechnung&action=list' },
  { name: 'Gutschriften', module: 'gutschrift', path: '/www/index.php?module=gutschrift&action=list' },
  { name: 'Bestellungen', module: 'bestellung', path: '/www/index.php?module=bestellung&action=list' },
  { name: 'Verbindlichkeiten', module: 'verbindlichkeit', path: '/www/index.php?module=verbindlichkeit&action=list' },
  { name: 'Produktion', module: 'produktion', path: '/www/index.php?module=produktion&action=list' },
  { name: 'Projekte', module: 'projekt', path: '/www/index.php?module=projekt&action=list' },
  { name: 'Lager', module: 'lager', path: '/www/index.php?module=lager&action=list' },
  { name: 'Zahlungsweisen', module: 'zahlungsweisen', path: '/www/index.php?module=zahlungsweisen&action=list' },
  { name: 'Versandarten', module: 'versandarten', path: '/www/index.php?module=versandarten&action=list' },
  { name: 'Grundeinstellungen', module: 'firmendaten', path: '/www/index.php?module=firmendaten&action=edit' },
  { name: 'Benutzer', module: 'benutzer', path: '/www/index.php?module=benutzer&action=list' },
];

test.describe('Smoke: Core OpenXE modules load cleanly', () => {
  for (const mod of CORE_MODULES) {
    test(`loads ${mod.name} without PHP or JS errors`, async ({ page }) => {
      const pageErrors = trackPageErrors(page);
      const response = await page.goto(mod.path, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, response, pageErrors, mod.name);
      await expect(
        page.locator('body'),
        `${mod.name}: expected body data-module="${mod.module}"`
      ).toHaveAttribute('data-module', mod.module);
    });
  }
});
