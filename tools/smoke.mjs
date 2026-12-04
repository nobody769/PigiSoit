// Opens the web app in a phone-sized browser, clicks through every screen, saves screenshots
// and the browser console (errors, missing texts) to shots/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = path.resolve('web');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8099);

fs.mkdirSync('shots', { recursive: true });
const log = [];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  geolocation: { latitude: 59.3986, longitude: 24.6713 }, permissions: ['geolocation'],
  locale: 'et-EE', timezoneId: 'Europe/Tallinn', colorScheme: 'dark',
});
const page = await ctx.newPage();
page.on('console', m => { if (!/could not be loaded/.test(m.text())) log.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => log.push(`[pageerror] ${e.message}\n${e.stack}`));
page.on('requestfailed', r => log.push(`[requestfailed] ${r.url()} ${r.failure()?.errorText}`));
let n = 0;
const shot = async (name, wait = 1500) => { await page.waitForTimeout(wait); await page.screenshot({ path: `shots/${String(++n).padStart(2, '0')}-${name}.png` }); log.push(`--- shot ${name}`); };
const tab = async i => { await page.locator('nav.tabs button').nth(i).click(); };
const step = async (name, fn) => { try { await fn(); } catch (e) { log.push(`[step failed] ${name}: ${e.message}`); await shot('FAILED-' + name, 200); } };

await page.goto('http://localhost:8099/');
await step('load', async () => { await page.waitForSelector('nav.tabs', { timeout: 30000 }); await shot('lemmikud', 6000); });
await step('otsi', async () => {
  await tab(1); await shot('otsi', 800);
  await page.fill('input[type=search]', 'Kaubamaja'); await shot('otsi-kaubamaja', 800);
  await page.locator('.row').first().click(); await shot('peatus', 4000);
  await page.locator('.bar button.icon').nth(1).click(); // star
  await page.locator('.dep').first().click(); await shot('reis', 1500);
  await page.goBack(); await page.goBack(); await page.waitForTimeout(500);
  await page.locator('.segment button').nth(1).click(); await page.fill('input[type=search]', '36'); await shot('liinid', 600);
  await page.locator('.row').first().click(); await shot('liin', 1000);
  await page.goBack();
});
await step('lemmikud-fav', async () => { await tab(0); await page.waitForTimeout(500); await page.locator('.pages').evaluate(e => e.scrollTo({ left: e.clientWidth })); await shot('lemmik-leht', 4000); });
await step('teekond', async () => {
  await tab(2); await shot('teekond', 800);
  await page.locator('.field input').nth(1).fill('Kristiine keskus'); await page.waitForTimeout(2500); await shot('teekond-soovitused', 200);
  await page.locator('.scroll .row').first().click(); await shot('teekond-tulemused', 12000);
  await page.locator('.card-actions .text-btn').nth(1).click(); // save
  await page.locator('.card-actions .text-btn').first().click(); await shot('vaata', 9000);
  await page.goBack();
  await page.locator('.chips .chip', { hasText: 'Kohal' }).click(); await shot('kohal-kell', 10000);
  await page.locator('.card.walk').click(); await shot('jalgsi', 7000); await page.goBack();
});
await step('salvestatud', async () => {
  await tab(3); await shot('salvestatud', 800);
  await page.locator('.row').first().click(); await shot('salvestatud-reis', 9000);
  await page.locator('.btn').first().click(); await shot('juhendamine', 3000);
  await page.goBack();
});
await step('kaart', async () => { await tab(4); await shot('kaart', 6000); await page.locator('.fab').first().click(); await shot('kaart-mina', 4000); });
await step('seaded', async () => { await tab(0); await page.locator('.bar-actions button').nth(1).click(); await shot('seaded', 800); await page.goBack(); });
await step('teated', async () => { await page.locator('.bar-actions button').nth(0).click(); await shot('teated', 4000); await page.goBack(); });
await step('english', async () => {
  await page.locator('.bar-actions button').nth(1).click(); await page.locator('input[type=radio]').nth(1).check(); await page.goBack(); await tab(2); await shot('english-route', 4000);
});

fs.writeFileSync('shots/console.txt', log.join('\n'));
console.log(log.filter(l => /error|failed|missing/i.test(l)).join('\n') || 'no errors');
await browser.close();
server.close();
