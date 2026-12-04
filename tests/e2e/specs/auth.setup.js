// @ts-check
const fs = require('fs');
const path = require('path');
const { test: setup, expect } = require('@playwright/test');

const authFile = path.join(__dirname, '..', 'playwright', '.auth', 'admin.json');

setup('authenticate as OpenXE admin', async ({ page }) => {
  const username = process.env.OPENXE_ADMIN_USER || 'admin';
  const password = process.env.OPENXE_ADMIN_PASSWORD || 'openxe-e2e-password';

  await page.goto('/www/index.php', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('#frmlogin')).toBeVisible();
  await page.fill('#username', username);
  await page.fill('#password', password);

  await Promise.all([
    page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
    page.click('#frmlogin input[type="submit"]'),
  ]);

  await expect(page.locator('#frmlogin')).toHaveCount(0);
  await expect(page.locator('#header')).toBeVisible();

  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.context().storageState({ path: authFile });
});
