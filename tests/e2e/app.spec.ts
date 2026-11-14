import { expect, type Page, test } from '@playwright/test';
import { drawStroke, mockServices } from './mocks';

const distance = (p: Page) => p.getByTestId('distance');
const up = (p: Page) => p.getByTestId('up');

async function open(page: Page, opts = {}) {
  const calls = await mockServices(page, opts);
  await page.goto('./');
  await expect(page.locator('.leaflet-container')).toBeVisible();
  return calls;
}

/** Coordonnées écran d'un trait vertical au milieu de la carte. */
function strokeCoords(page: Page, dx = 0): [[number, number], [number, number]] {
  const v = page.viewportSize()!;
  const x = v.width / 2 + dx;
  return [[x, v.height * 0.62], [x, v.height * 0.3]];
}

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    try { if (!sessionStorage.getItem('keep')) localStorage.clear(); } catch { /* rien */ }
  });
});

test('ouverture : carte, compteurs à zéro, mode Doigt actif', async ({ page }) => {
  await open(page);
  await expect(distance(page)).toHaveText('0 m');
  await expect(page.locator('[data-mode="draw"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('#undo')).toBeDisabled();
});

test('tracé au doigt collé aux chemins : km et D+ affichés', async ({ page }) => {
  const calls = await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(distance(page)).not.toHaveText('0 m');
  await expect(up(page)).toHaveText(/^\d+ m$/);
  expect(Number((await up(page).textContent())!.replace(/\D/g, ''))).toBeGreaterThan(0); // on monte vers le nord
  expect(calls.valhalla.map((c) => c.action)).toEqual(['trace_route']);
  expect(calls.ign).toBeGreaterThan(0);
});

test('annuler et effacer', async ({ page }) => {
  await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(distance(page)).not.toHaveText('0 m');
  await page.locator('#undo').click();
  await expect(distance(page)).toHaveText('0 m');
  await drawStroke(page, a, b);
  await expect(distance(page)).not.toHaveText('0 m');
  await page.locator('#clear').click();
  await expect(distance(page)).toHaveText('0 m');
});

test('mode points puis boucle retour au départ', async ({ page }) => {
  const calls = await open(page);
  await page.locator('[data-mode="points"]').click();
  const v = page.viewportSize()!;
  await page.mouse.click(v.width * 0.3, v.height * 0.6);
  await page.mouse.click(v.width * 0.7, v.height * 0.55);
  await page.mouse.click(v.width * 0.5, v.height * 0.3);
  await expect(distance(page)).not.toHaveText('0 m');
  await expect(page.locator('#loop')).toBeEnabled();
  await page.locator('#loop').click();
  await expect.poll(() => page.evaluate(() => (window as any).__trace.route.isLoop())).toBe(true);
  await expect(page.locator('#loop')).toBeDisabled();
  await expect.poll(() => calls.valhalla.filter((c) => c.action === 'route').length, { timeout: 8000 }).toBe(3);
  await expect(page.locator('#busy')).toBeHidden({ timeout: 8000 });
});

test('limite d’une requête par seconde vers Valhalla', async ({ page }) => {
  const calls = await open(page);
  const [a, b] = strokeCoords(page, -60);
  await drawStroke(page, a, b, 10);
  await drawStroke(page, b, [b[0] + 120, b[1]], 10);
  await expect.poll(() => calls.valhalla.length, { timeout: 8000 }).toBe(2);
  expect(calls.valhalla[1].at - calls.valhalla[0].at).toBeGreaterThanOrEqual(1000);
});

test('Valhalla en panne : secours BRouter', async ({ page }) => {
  const calls = await open(page, { valhalla: 'down' });
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(page.locator('#toast')).toContainText('BRouter', { timeout: 10000 });
  await expect(distance(page)).not.toHaveText('0 m');
  expect(calls.brouter).toBe(1);
});

test('tous les services en panne : tronçon en ligne droite, message clair', async ({ page }) => {
  await open(page, { valhalla: 'down', brouter: 'down' });
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(page.locator('#toast')).toContainText('ligne droite', { timeout: 10000 });
  await expect(distance(page)).not.toHaveText('0 m');
});

test('altitude IGN en panne : dénivelé marqué indisponible', async ({ page }) => {
  await open(page, { ign: 'down' });
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(up(page)).toHaveText('—');
  await expect(distance(page)).not.toHaveText('0 m');
});

test('tracé libre (aimant coupé) : aucun appel aux services de chemins', async ({ page }) => {
  const calls = await open(page);
  await page.locator('#magnet').click();
  await expect(page.locator('#magnet')).toHaveAttribute('aria-pressed', 'false');
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(distance(page)).not.toHaveText('0 m');
  expect(calls.valhalla).toHaveLength(0);
});

test('export GPX avec altitude', async ({ page }) => {
  await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(up(page)).toHaveText(/^\d+ m$/);
  await page.evaluate(() => { (navigator as any).canShare = undefined; });
  await page.locator('#moreBtn').click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#exportBtn').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.gpx$/);
  const xml = await (await dl.createReadStream()).toArray().then((c) => Buffer.concat(c).toString('utf8'));
  expect(xml).toContain('<trkpt');
  expect(xml).toContain('<ele>');
});

test('le parcours en cours survit au rechargement', async ({ page }) => {
  await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(up(page)).toHaveText(/^\d+ m$/);
  const before = await distance(page).textContent();
  await page.evaluate(() => sessionStorage.setItem('keep', '1'));
  await page.reload();
  await expect(distance(page)).toHaveText(before!);
});

test('enregistrer puis rouvrir un parcours', async ({ page }) => {
  await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(up(page)).toHaveText(/^\d+ m$/);
  const before = await distance(page).textContent();
  await page.locator('#moreBtn').click();
  await page.locator('#saveBtn').click();
  await page.locator('#saveName').fill('Boucle test');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await page.locator('#clear').click();
  await expect(distance(page)).toHaveText('0 m');
  await page.locator('#moreBtn').click();
  await page.locator('#listBtn').click();
  await expect(page.locator('#savedList')).toContainText('Boucle test');
  await page.locator('#savedList').getByRole('button', { name: 'Ouvrir' }).click();
  await expect(distance(page)).toHaveText(before!);
});

test('profil d’altitude affiché', async ({ page }) => {
  await open(page);
  const [a, b] = strokeCoords(page);
  await drawStroke(page, a, b);
  await expect(up(page)).toHaveText(/^\d+ m$/);
  await page.locator('#moreBtn').click();
  await page.locator('#profileBtn').click();
  await expect(page.getByTestId('profile').locator('svg')).toBeVisible();
});

test('changer de fond de carte', async ({ page }) => {
  await open(page);
  await page.locator('#layersBtn').click();
  await page.getByRole('radio', { name: 'Photos aériennes' }).click();
  await expect(page.locator('.leaflet-tile-pane img').first()).toHaveAttribute('src', /ORTHOIMAGERY/);
});
