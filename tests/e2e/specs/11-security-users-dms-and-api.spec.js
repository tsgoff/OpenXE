// @ts-check
const { test, expect } = require('@playwright/test');
const { trackPageErrors, assertHealthyOpenXePage } = require('./helpers/assertions');
const { createAddress } = require('./helpers/openxe');

test.describe('Security, Users (RBAC), DMS Upload/Download, API Accounts, and System Health', () => {
  test('creates a non-admin user, logs in isolated, and verifies restricted admin module is blocked', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const addrName = `E2E User Adresse ${suffix}`;
    const username = `e2euser${suffix}`;
    const userPass = `E2ePass!${suffix}`;

    // 1) Create a unique address first (OpenXE requires each user to reference a unique address)
    const userAddr = await createAddress(page, pageErrors, {
      name: addrName,
      email: `user-${suffix}@openxe.local`,
    });

    // 2) Admin creates a new non-admin user (no admin privileges)
    const createRes = await page.goto('/www/index.php?module=benutzer&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Benutzer create');

    await page.locator('input[name="username[]"]:visible').first().fill(username);
    await page.fill('input[name="adresse"]', `${userAddr.id} ${addrName}`);
    await page.fill('input[name="description"]', `E2E Standard User ${suffix}`);
    const activBox = page.locator('input[type="checkbox"][name="activ"]').first();
    if (!(await activBox.isChecked())) {
      await activBox.check();
    }
    await page.fill('input[name="password"]', userPass);
    await page.fill('input[name="repassword"]', userPass);

    await Promise.all([
      page.waitForURL(/module=benutzer&action=edit.*id=\d+/),
      page.locator('input[type="submit"][name="submituser"]:visible').first().click(),
    ]);

    // 2) Open fresh unauthenticated browser context and log in as the non-admin user
    const userContext = await browser.newContext({
      baseURL: page.url().match(/^https?:\/\/[^/]+/)[0],
      storageState: { cookies: [], origins: [] },
    });
    const userPage = await userContext.newPage();
    try {
      const loginRes = await userPage.goto('/www/index.php?module=welcome&action=login', {
        waitUntil: 'networkidle',
      });
      expect(loginRes && loginRes.status()).toBeLessThan(400);

      await userPage.fill('input[name="username"]', username);
      await userPage.fill('input[name="password"]', userPass);
      await Promise.all([
        userPage.waitForNavigation({ waitUntil: 'networkidle' }),
        userPage.locator('#frmlogin input[type="submit"], #frmlogin button[type="submit"]').first().click(),
      ]);

      // Verify non-admin user is logged in (login form gone)
      await expect(userPage.locator('#frmlogin')).toHaveCount(0);

      // 3) Attempt to open admin-only Grundeinstellungen (firmendaten) -> must be denied
      await userPage.goto('/www/index.php?module=firmendaten&action=edit', {
        waitUntil: 'networkidle',
      });
      await expect(
        userPage.locator('#firmendatenform'),
        'Non-admin user must NOT be able to access Grundeinstellungen (#firmendatenform)'
      ).toHaveCount(0);
    } finally {
      await userContext.close();
    }
  });

  test('uploads a file into DMS (dateien) and downloads exact payload back', async ({ page }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const fileTitle = `E2E DMS Dokument ${suffix}`;
    const payload = `OPENXE-E2E-DMS-PAYLOAD-${suffix}\nLine2-OK\n`;

    const createRes = await page.goto('/www/index.php?module=dateien&action=create', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, createRes, pageErrors, 'Dateien create');

    await page.locator('input[type="file"][name="upload"]').setInputFiles({
      name: `e2e-dms-${suffix}.txt`,
      mimeType: 'text/plain',
      buffer: Buffer.from(payload, 'utf8'),
    });
    await page.fill('input[name="titel"]', fileTitle);
    await page.selectOption('select[name="objekt"]', 'Artikel');
    await page.fill('input[name="subjekt"]', 'datenblatt');
    await page.fill('input[name="nummer"]', '12');

    await Promise.all([
      page.waitForURL(/module=dateien&action=edit.*id=\d+/),
      page.locator('input[type="submit"][name="speichern"]:visible').first().click(),
    ]);
    const fileId = page.url().match(/[?&]id=(\d+)/)[1];

    // Download the uploaded file back via DateienSend and verify exact byte/text integrity
    const dlRes = await page.request.get(
      `/www/index.php?module=dateien&action=send&id=${fileId}`
    );
    expect(dlRes.status(), 'DMS download should return HTTP 200').toBe(200);
    const downloadedText = await dlRes.text();
    expect(downloadedText).toBe(payload);
  });

  test('creates an API account via AJAX and loads System Health & Prozessstarter cleanly', async ({
    page,
  }) => {
    const pageErrors = trackPageErrors(page);
    const suffix = Date.now().toString().slice(-6);
    const apiName = `E2E API Account ${suffix}`;

    const listRes = await page.goto('/www/index.php?module=api_account&action=list', {
      waitUntil: 'networkidle',
    });
    await assertHealthyOpenXePage(page, listRes, pageErrors, 'API Account list');

    const saveRes = await page.request.post(
      '/www/index.php?module=api_account&action=list&cmd=save',
      {
        form: {
          id: '0',
          bezeichnung: apiName,
          aktiv: '1',
          remotedomain: 'http://127.0.0.1:8081',
          initkey: `e2e-init-key-${suffix}`,
          'api_permissions[artikel_list]': 'true',
        },
      }
    );
    expect(saveRes.status(), 'API account save should return HTTP 200').toBe(200);

    const reloadRes = await page.reload({ waitUntil: 'networkidle' });
    await assertHealthyOpenXePage(page, reloadRes, pageErrors, 'API Account list after save');
    await expect(page.locator('body')).toContainText(apiName);

    // System diagnostics & cronjob runner views
    for (const view of [
      { name: 'System Health', url: '/www/index.php?module=systemhealth&action=list' },
      { name: 'Prozessstarter', url: '/www/index.php?module=prozessstarter&action=list' },
    ]) {
      const res = await page.goto(view.url, { waitUntil: 'networkidle' });
      await assertHealthyOpenXePage(page, res, pageErrors, view.name);
    }
  });
});
