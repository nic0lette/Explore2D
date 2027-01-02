import path from 'node:path';
import { expect, test } from '@playwright/test';
import { createStaticServer } from '../../server.js';

const DIST_DIR = path.resolve('dist');
let server;
let baseUrl;

test.beforeAll(async () => {
  server = createStaticServer(DIST_DIR);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}/Explore2D/`;
});

test.afterAll(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('boots cleanly with zero errors and renders live canvas pixels', async ({ page }) => {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#title-overlay')).toBeVisible();
  await expect(page.locator('#game-canvas')).toBeVisible();
  await page.waitForTimeout(250);

  const nonUniform = await page.evaluate(() => {
    const c = document.getElementById('game-canvas');
    if (!(c instanceof HTMLCanvasElement)) return false;
    const ctx = c.getContext('2d');
    if (!ctx) return false;
    const data = ctx.getImageData(0, 0, Math.min(200, c.width), Math.min(200, c.height)).data;
    const firstR = data[0];
    const firstG = data[1];
    const firstB = data[2];
    for (let i = 4; i < data.length; i += 40) {
      if (data[i] !== firstR || data[i + 1] !== firstG || data[i + 2] !== firstB) return true;
    }
    return false;
  });
  expect(nonUniform).toBe(true);
  expect(errors).toEqual([]);
});

test('title save slots, gameplay entry, modals, focus trap, Escape, Confirm stack, and toast z-index', async ({
  page
}) => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('[role="radio"]')).toHaveCount(3);

  await page.locator('#btn-play-cozy').click();
  await expect(page.locator('#title-overlay')).toBeHidden();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#phase-badge')).toBeVisible();
  await expect(page.locator('#inv-strip')).toBeVisible();

  // Craft modal + focus trap + Escape
  await page.locator('#btn-craft').click();
  const craftDialog = page.locator('#craft-sheet [role="dialog"]');
  await expect(craftDialog).toBeVisible();
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const dlg = document.querySelector('#craft-sheet [role="dialog"]');
      return Boolean(dlg?.contains(document.activeElement));
    });
    expect(inside).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(craftDialog).toBeHidden();

  // Map & Journal
  await page.locator('#btn-map').click();
  await expect(page.locator('#map-modal [role="dialog"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#map-modal')).toBeHidden();

  await page.locator('#btn-journal').click();
  await expect(page.locator('#journal-modal [role="dialog"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#journal-modal')).toBeHidden();

  // Settings -> Reset controls toast z-index above modal -> Confirm stack pop back to Settings
  await page.locator('#btn-settings').click();
  const settingsDialog = page.locator('#settings-modal [role="dialog"]');
  await expect(settingsDialog).toBeVisible();

  await page.locator('#btn-reset-controls').click();
  const toast = page.locator('#toast');
  await expect(toast).toBeVisible();
  const zCheck = await page.evaluate(() => {
    const t = document.getElementById('toast');
    const b = document.querySelector('.modal-backdrop');
    const tz = t ? Number(getComputedStyle(t).zIndex) : 0;
    const bz = b ? Number(getComputedStyle(b).zIndex) : 0;
    return { tz, bz };
  });
  expect(zCheck.tz).toBeGreaterThan(zCheck.bz);

  await page.locator('#btn-new-world').click();
  const confirmDialog = page.locator('#confirm-modal [role="alertdialog"]');
  await expect(confirmDialog).toBeVisible();
  await page.locator('#btn-confirm-cancel').click();
  await expect(confirmDialog).toBeHidden();
  await expect(settingsDialog).toBeVisible();
});

test('mobile landscape 667x375 scrolls title cleanly and avoids HUD overlap', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  const titleOverlay = page.locator('#title-overlay');
  await expect(titleOverlay).toBeVisible();

  const titleMetrics = await page.evaluate(() => {
    const ov = document.getElementById('title-overlay');
    const card = ov?.querySelector('.title-card');
    if (!ov || !card) return null;
    const cardRect = card.getBoundingClientRect();
    return {
      scrollable: ov.scrollHeight >= ov.clientHeight,
      topNotClipped: cardRect.top >= 0
    };
  });
  expect(titleMetrics).not.toBeNull();
  expect(titleMetrics.scrollable).toBe(true);
  expect(titleMetrics.topNotClipped).toBe(true);

  await page.locator('#btn-play-cozy').click();
  await expect(page.locator('#hud')).toBeVisible();

  const overlap = await page.evaluate(() => {
    const inv = document.getElementById('inv-strip')?.getBoundingClientRect();
    const act = document.getElementById('action-cluster')?.getBoundingClientRect();
    if (!inv || !act) return true;
    const sepX = inv.right <= act.left || act.right <= inv.left;
    const sepY = inv.bottom <= act.top || act.bottom <= inv.top;
    return !(sepX || sepY);
  });
  expect(overlap).toBe(false);
});

test('service worker registers and app shell reloads offline', async ({ page, context }) => {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg?.active);
  });
  expect(swReady).toBe(true);

  // Reload once while online so SW takes control
  await page.reload({ waitUntil: 'networkidle' });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#title-overlay')).toBeVisible();
  await expect(page.locator('#game-canvas')).toBeVisible();
  await context.setOffline(false);
});

test('walking to Rowan enables Talk button and opens dialogue via click and keyboard E', async ({ page }) => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('#seed-input').fill('e2e-rowan');
  await page.locator('#btn-play-cozy').click();
  await expect(page.locator('#title-overlay')).toBeHidden();

  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(550);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowDown');

  const actionBtn = page.locator('#btn-action');
  await expect(actionBtn).toBeVisible();
  await expect(actionBtn).toContainText('Talk');

  await actionBtn.click();
  const dialogueModal = page.locator('#dialogue-modal [role="dialog"]');
  await expect(dialogueModal).toBeVisible();
  await expect(page.locator('#dialogue-speaker')).toContainText('Rowan');

  await page.keyboard.press('Escape');
  await expect(dialogueModal).toBeHidden();

  await page.keyboard.press('KeyE');
  await expect(dialogueModal).toBeVisible();
  await expect(page.locator('#dialogue-speaker')).toContainText('Rowan');
});

test('closing Map or Craft does not trap Enter or block arrow-key movement', async ({ page }) => {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('#seed-input').fill('e2e-rowan');
  await page.locator('#btn-play-cozy').click();
  await expect(page.locator('#title-overlay')).toBeHidden();

  // Click Map, close via button, press Enter -> Map must NOT reopen
  await page.locator('#btn-map').click();
  const mapDialog = page.locator('#map-modal [role="dialog"]');
  await expect(mapDialog).toBeVisible();
  await page.locator('#btn-close-map').click();
  await expect(mapDialog).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(mapDialog).toBeHidden();

  // Click Craft, close via Escape, walk to Rowan with arrow keys, press Enter -> talks to Rowan (Craft must NOT reopen)
  await page.locator('#btn-craft').click();
  const craftDialog = page.locator('#craft-sheet [role="dialog"]');
  await expect(craftDialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(craftDialog).toBeHidden();

  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowDown');
  await page.waitForTimeout(550);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.up('ArrowDown');

  const actionBtn = page.locator('#btn-action');
  await expect(actionBtn).toBeVisible();
  await expect(actionBtn).toContainText('Talk');

  await page.keyboard.press('Enter');
  await expect(craftDialog).toBeHidden();
  await expect(page.locator('#dialogue-modal [role="dialog"]')).toBeVisible();
  await expect(page.locator('#dialogue-speaker')).toContainText('Rowan');
});
