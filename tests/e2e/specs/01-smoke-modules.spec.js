// @ts-check
const { test } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');

const CORE_MODULES = [
  { name: 'Startseite (welcome)', path: '/index.php?module=welcome&action=start' },
  { name: 'Adressen', path: '/index.php?module=adresse&action=list' },
  { name: 'Artikel', path: '/index.php?module=artikel&action=list' },
  { name: 'Angebote', path: '/index.php?module=angebot&action=list' },
  { name: 'Aufträge', path: '/index.php?module=auftrag&action=list' },
  { name: 'Lieferscheine', path: '/index.php?module=lieferschein&action=list' },
  { name: 'Rechnungen', path: '/index.php?module=rechnung&action=list' },
  { name: 'Gutschriften', path: '/index.php?module=gutschrift&action=list' },
  { name: 'Bestellungen', path: '/index.php?module=bestellung&action=list' },
  { name: 'Verbindlichkeiten', path: '/index.php?module=verbindlichkeit&action=list' },
  { name: 'Produktion', path: '/index.php?module=produktion&action=list' },
  { name: 'Projekte', path: '/index.php?module=projekt&action=list' },
  { name: 'Lager', path: '/index.php?module=lager&action=list' },
  { name: 'Zahlungsweisen', path: '/index.php?module=zahlungsweisen&action=list' },
  { name: 'Versandarten', path: '/index.php?module=versandarten&action=list' },
  { name: 'Grundeinstellungen', path: '/index.php?module=firmendaten&action=edit' },
  { name: 'Benutzer', path: '/index.php?module=benutzer&action=list' },
];

test.describe('Smoke: Core OpenXE modules load cleanly', () => {
  for (const mod of CORE_MODULES) {
    test(`loads ${mod.name} without PHP or JS errors`, async ({ page }) => {
      const pageErrors = trackPageErrors(page);
      const response = await page.goto(mod.path, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, response, pageErrors, mod.name);
    });
  }
});
