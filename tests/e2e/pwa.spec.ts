import { expect, test } from '@playwright/test';
import { mockServices } from './mocks';

test('appli installable : manifeste, icônes et service worker actif', async ({ page, request }) => {
  await mockServices(page);
  await page.goto('./');
  const mf = await (await request.get('manifest.webmanifest')).json();
  expect(mf.display).toBe('standalone');
  expect(mf.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);
  for (const i of mf.icons) expect((await request.get(i.src)).ok()).toBe(true);
  const sw = await (await request.get('sw.js')).text();
  expect(sw).toMatch(/const VERSION = "trace-[0-9a-f]{12}"/);
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
});

test('l’appli s’ouvre hors ligne une fois installée', async ({ page, context }) => {
  await mockServices(page);
  await page.goto('./');
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('distance')).toBeVisible();
  await context.setOffline(false);
});

test('bandeau « Nouvelle version disponible » : Mettre à jour garde le parcours', async ({ page }) => {
  await mockServices(page);
  await page.goto('./');
  await page.evaluate(() => {
    const t = (window as any).__trace;
    t.route.segments.push({ id: 999, kind: 'free', status: 'ok', geometry: [[49.16, 1.333], [49.17, 1.333]], elev: null });
    t.Pwa.offer(null);
  });
  const banner = page.locator('#updateBanner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Nouvelle version disponible');
  await page.locator('#updateLater').click();
  await expect(banner).toBeHidden();
  await page.evaluate(() => (window as any).__trace.Pwa.offer(null));
  await Promise.all([page.waitForEvent('load'), page.locator('#updateBtn').click()]);
  const saved = await page.evaluate(() => localStorage.getItem('trace.current'));
  expect(saved).toContain('49.17');
});
