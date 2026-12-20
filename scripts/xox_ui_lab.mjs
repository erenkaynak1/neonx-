import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const base = process.env.NEON_XOX_URL || 'http://127.0.0.1:4173/side-games/football-xox/index.html';
const timeout = Number(process.env.NEON_BOT_TIMEOUT || 45000);
const outDir = path.resolve('artifacts/xox-ui-lab');
await fs.mkdir(outDir, { recursive: true });

const report = { ok: false, base, diagnostics: null, pickerRow: null, error: null };
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(timeout);

try {
  await page.goto(base, { waitUntil: 'domcontentloaded', timeout });
  await page.waitForSelector('body[data-ct-screen="menu"]', { timeout });

  report.diagnostics = await page.evaluate(() => window.NX_XOX_DATA_INTEGRITY || null);
  if (!report.diagnostics) throw new Error('NX_XOX_DATA_INTEGRITY diagnostics missing');
  // The supplement only counts links the base pool still lacks, so this falls as the pool improves
  // (372 players in Dec 2026, 357 once Wikidata club names matched, 27 once transfers without a senior
  // match were dropped by xox-club-rejections.json). Same floor as test_xox_data_integrity.py.
  if (Number(report.diagnostics.enrichedPlayers || 0) < 20) {
    throw new Error(`Expected at least 20 enriched XOX players, got ${report.diagnostics.enrichedPlayers}`);
  }
  if (Number(report.diagnostics.addedClubLinks || 0) < 20) {
    throw new Error(`Expected at least 20 restored club links, got ${report.diagnostics.addedClubLinks}`);
  }

  await page.getByRole('button', { name: 'TEK TELEFON' }).click();
  await page.waitForSelector('body[data-ct-screen="game"] .cell:not(:disabled)', { timeout });
  await page.locator('.cell:not(:disabled)').first().click();
  await page.waitForSelector('#pickerModal .field', { timeout });
  await page.locator('#pickerModal .field').fill('Arda Güler');
  await page.waitForSelector('#pickerModal .result', { timeout });
  const arda = page.locator('#pickerModal .result').filter({ hasText: 'Arda Güler' }).first();
  await arda.waitFor({ state: 'visible', timeout });
  // Country flags were removed from XOX (5475731), so the picker row is checked as plain text.
  report.pickerRow = (await arda.innerText()).trim();

  await page.screenshot({ path: path.join(outDir, 'xox-picker-pass.png'), fullPage: true });
  report.ok = true;
} catch (error) {
  report.error = String(error?.stack || error);
  await page.screenshot({ path: path.join(outDir, 'xox-picker-fail.png'), fullPage: true }).catch(() => {});
  throw error;
} finally {
  await fs.writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2), 'utf8');
  await browser.close();
}

console.log(JSON.stringify(report, null, 2));
