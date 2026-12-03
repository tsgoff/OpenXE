// @ts-check
const { expect } = require('@playwright/test');

const PHP_FATAL_PATTERN =
  /\b(Fatal error|Parse error|Uncaught (?:Error|TypeError|ArgumentCountError|DivisionByZeroError|ValueError|Exception)|SQLSTATE\[)/i;

/**
 * Collect uncaught browser page errors during a test.
 * @param {import('@playwright/test').Page} page
 * @returns {string[]}
 */
function trackPageErrors(page) {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (err) => {
    errors.push(err.message || String(err));
  });
  return errors;
}

/**
 * Verify that an authenticated OpenXE page loaded cleanly without PHP or JS fatal errors.
 * @param {import('@playwright/test').Page} page
 * @param {import('@playwright/test').Response | null} response
 * @param {string[]} pageErrors
 * @param {string} label
 */
async function assertHealthyOpenXePage(page, response, pageErrors, label) {
  expect(response, `${label}: HTTP response should exist`).not.toBeNull();
  const status = response.status();
  expect(status, `${label}: HTTP status should be < 400 (got ${status})`).toBeLessThan(400);

  await expect(
    page.locator('#frmlogin'),
    `${label}: session unexpectedly redirected back to login page`
  ).toHaveCount(0);

  await expect(
    page.locator('#mainmenu'),
    `${label}: authenticated navigation shell (#mainmenu) should be present`
  ).toBeVisible();

  const html = await page.content();
  const fatalMatch = html.match(PHP_FATAL_PATTERN);
  expect(
    fatalMatch,
    `${label}: detected PHP/SQL error in HTML output: ${fatalMatch ? fatalMatch[0] : ''}`
  ).toBeNull();

  expect(
    pageErrors,
    `${label}: uncaught JS pageerror(s): ${pageErrors.join(' | ')}`
  ).toEqual([]);
}

/**
 * Verify that a PDF endpoint returned a valid PDF binary.
 * @param {import('@playwright/test').APIResponse} response
 * @param {string} label
 */
async function assertValidPdfResponse(response, label) {
  expect(response.status(), `${label}: PDF endpoint HTTP status`).toBe(200);
  const contentType = (response.headers()['content-type'] || '').toLowerCase();
  expect(
    contentType,
    `${label}: expected application/pdf Content-Type, got "${contentType}"`
  ).toContain('application/pdf');

  const body = await response.body();
  expect(body.length, `${label}: PDF payload should not be empty`).toBeGreaterThan(500);
  expect(
    body.subarray(0, 5).toString('ascii'),
    `${label}: PDF must start with %PDF- magic header`
  ).toBe('%PDF-');
}

module.exports = {
  trackPageErrors,
  assertHealthyOpenXePage,
  assertValidPdfResponse,
};
