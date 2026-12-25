import { chromium } from 'playwright';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const errors = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
await page.getByTestId('change-game').click();
await page.getByTestId('game-rank').click();
await page.getByTestId('start-round').click();
if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();

for (let i = 0; i < 40; i += 1) {
  if (await page.getByTestId('how-to-card').count()) {
    await page.getByTestId('howto-gotit').click();
    continue;
  }
  if (await page.getByTestId('rank-submit').count()) {
    await page.getByTestId('rank-submit').click();
  }
  if (await page.getByTestId('rank-real').count()) break;
  await page.waitForTimeout(300);
}

await page.getByTestId('rank-real').waitFor({ timeout: 10000 });
const cards = page.getByTestId('rank-guess-card');
const cardCount = await cards.count();
const hits = await page.getByTestId('rank-hit').count();
const misses = await page.getByTestId('rank-miss').count();
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

// Scroll so the real ranking and at least two guess cards are in view if possible.
await page.getByTestId('rank-real').scrollIntoViewIfNeeded();
await page.screenshot({ path: '/opt/cursor/artifacts/21-rank-it-reveal.png', fullPage: true });

const report = { errors, cardCount, hits, misses, overflow };
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || overflow || cardCount < 2 || hits < 1 || misses < 1) process.exit(1);
