// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');

test.describe('Settings and E2E test harness health', () => {
  test('loads Grundeinstellungen (firmendaten) with seeded Mailpit host', async ({ page }) => {
    const pageErrors = trackPageErrors(page);

    const res = await page.goto('/www/index.php?module=firmendaten&action=edit', {
      waitUntil: 'domcontentloaded',
    });
    await assertHealthyOpenXePage(page, res, pageErrors, 'Grundeinstellungen');
    await expect(page.locator('#firmendatenform')).toBeVisible();
  });

  test('Mailpit API is reachable for mail-flow verification', async ({ request }) => {
    const mailpitUrl = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';
    const res = await request.get(`${mailpitUrl}/api/v1/messages`);
    expect(res.status(), 'Mailpit /api/v1/messages should return 200').toBe(200);

    const payload = await res.json();
    expect(typeof payload.total).toBe('number');
  });
});
