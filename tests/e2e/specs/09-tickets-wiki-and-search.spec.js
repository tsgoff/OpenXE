// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');

test.describe('Tickets, Wiki, SuperSearch, and Settings flows', () => {
  test('creates a new ticket and persists subject after reload', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const subject = `E2E Ticket ${suffix}`;

    const createRes = await page.goto('/www/index.php?module=ticket&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Ticket create');

    await page.fill('#betreff', subject);
    await page.fill('#notiz', `Automatisch angelegtes E2E-Ticket (${suffix})`);

    await Promise.all([
      page.waitForURL(/module=ticket&action=edit.*id=\d+/),
      page.locator('button[name="submit"][value="speichern"]').first().click(),
    ]);

    const reloadRes = await page.reload({ waitUntil: 'networkidle' });
    await assertHealthyOpenXePage(page, reloadRes, pageErrors, 'Ticket edit after reload');
    await expect(page.locator('#betreff')).toHaveValue(subject);
  });

  test('creates and loads a new Wiki page without errors', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const wikiPageName = `E2EWiki${suffix}`;

    const createRes = await page.goto(
      `/www/index.php?module=wiki&action=create&cmd=${wikiPageName}`,
      { waitUntil: 'networkidle' }
    );
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Wiki create');
    await expect(page.locator('body')).toContainText(wikiPageName);
  });

  test('SuperSearch builds index and returns results for seeded customer Max Muster', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);

    // Build SuperSearch full index on the fresh seeded database first
    const indexRes = await page.request.post('/www/index.php?module=supersearch&action=settings', {
      form: { cmd: 'run-full-index-task' },
    });
    expect(indexRes.status(), 'SuperSearch full index task should return HTTP 200').toBe(200);
    const indexJson = await indexRes.json();
    expect(indexJson.success, 'SuperSearch full index task should succeed').toBe(true);

    const startRes = await page.goto('/www/index.php?module=welcome&action=start', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, startRes, pageErrors, 'Welcome for SuperSearch');

    const searchInput = page.locator('#supersearch-input');
    await expect(searchInput).toBeVisible();

    const searchResponsePromise = page.waitForResponse(
      (res) => res.url().includes('module=supersearch&action=ajax&cmd=search') && res.status() === 200,
      { timeout: 15_000 }
    );
    await searchInput.click();
    await searchInput.pressSequentially('Max Muster', { delay: 30 });
    const searchRes = await searchResponsePromise;
    expect(searchRes.status()).toBe(200);

    await expect(page.locator('#supersearch-overlay')).toBeVisible();
    await expect(page.locator('#supersearch-overlay')).toContainText('Max Muster');
  });

  test('opens payment method and shipping method creation views cleanly', async ({ page }) => {
    const pageErrors = trackPageErrors(page);

    const payRes = await page.goto('/www/index.php?module=zahlungsweisen&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, payRes, pageErrors, 'Zahlungsweisen create');

    const shipRes = await page.goto('/www/index.php?module=versandarten&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, shipRes, pageErrors, 'Versandarten create');
  });
});
