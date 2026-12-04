// @ts-check
const { expect } = require('@playwright/test');

const PHP_FATAL_PATTERN =
  /(?:<b>\s*)?(?:PHP\s+)?(?:Fatal error|Parse error)\s*(?:<\/b>)?\s*:|Uncaught\s+(?:Error|TypeError|ArgumentCountError|DivisionByZeroError|ValueError|Exception|mysqli_sql_exception)\s*:|SQLSTATE\[[0-9A-Z]+\]/i;

// Known upstream OpenXE 1.13 JS race/iframe bug (wizard.js referencing global Vue without vue.min.js)
const KNOWN_UPSTREAM_JS_ERRORS = [/^Vue is not defined$/];

/**
 * Collect uncaught browser page errors during a test (excluding known upstream noise).
 * @param {import('@playwright/test').Page} page
 * @returns {string[]}
 */
function trackPageErrors(page) {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (err) => {
    const msg = err.message || String(err);
    if (KNOWN_UPSTREAM_JS_ERRORS.some((pattern) => pattern.test(msg))) {
      return;
    }
    errors.push(msg);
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
    page.locator('#header'),
    `${label}: authenticated app shell (#header) should be visible`
  ).toBeVisible();

  // Inspect visible body text (not inline <script> literals like "JSON parse error")
  const bodyText = await page.locator('body').innerText();
  const fatalMatch = bodyText.match(PHP_FATAL_PATTERN);
  const snippet = fatalMatch
    ? bodyText.slice(Math.max(0, (fatalMatch.index || 0) - 40), (fatalMatch.index || 0) + 120).replace(/\s+/g, ' ')
    : '';
  expect(
    fatalMatch,
    `${label}: detected PHP/SQL error in page output: "${snippet}"`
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
  const contentDisposition = (response.headers()['content-disposition'] || '').toLowerCase();
  const isPdfDownloadHeader =
    contentType.includes('application/pdf') ||
    ((contentType.includes('application/x-download') ||
      contentType.includes('application/octet-stream') ||
      contentType.includes('application/force-download')) &&
      contentDisposition.includes('.pdf'));
  expect(
    isPdfDownloadHeader,
    `${label}: expected PDF Content-Type or .pdf download attachment, got content-type="${contentType}", content-disposition="${contentDisposition}"`
  ).toBe(true);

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
