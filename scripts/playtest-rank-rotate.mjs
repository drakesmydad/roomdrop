import { chromium } from 'playwright';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const errors = [];
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
await page.getByTestId('change-game').click();
await page.getByTestId('game-rank').click();

const rankers = [];
for (let round = 0; round < 4; round += 1) {
  await page.getByTestId('start-round').click();
  for (let i = 0; i < 40; i += 1) {
    if (await page.getByTestId('how-to-card').count()) {
      await page.getByTestId('howto-gotit').click();
      continue;
    }
    if (await page.getByTestId('rank-submit').count()) await page.getByTestId('rank-submit').click();
    if (await page.getByTestId('rank-real').count()) break;
    await page.waitForTimeout(250);
  }
  const heading = await page.getByTestId('rank-real').innerText();
  rankers.push(heading.split('\n').find((line) => line.includes('real ranking')) ?? heading);
  await page.getByTestId('continue').click();
  await page.getByTestId('scoreboard').waitFor();
  await page.getByTestId('continue').click();
  await page.getByTestId('start-round').waitFor();
}

const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const unique = new Set(rankers);
console.log(JSON.stringify({ rankers, unique: unique.size, errors, overflow }, null, 2));
await browser.close();
if (errors.length || overflow || unique.size !== 4) process.exit(1);
