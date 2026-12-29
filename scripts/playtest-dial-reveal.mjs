import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });
const errors = [];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('nickname').fill('Dannie');
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
await page.getByTestId('change-game').click();
await page.getByTestId('game-dial').click();
while (await page.getByTestId('need-players').count()) {
  await page.getByTestId('add-bot-start').click();
  await page.waitForTimeout(150);
}

let revealed = false;
for (let attempt = 0; attempt < 8 && !revealed; attempt += 1) {
  if (attempt > 0) {
    await page.getByTestId('change-game').click();
    await page.getByTestId('game-dial').click();
  }
  await page.getByTestId('start-round').click();
  if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
  await page.getByTestId('dial-face').waitFor({ timeout: 10000 });
  if (await page.getByTestId('dial-clue').count()) {
    await page.getByTestId('dial-clue').fill('somewhere in the middle');
    await page.getByRole('button', { name: 'Send clue' }).click();
  } else {
    await page.getByTestId('dial-slider').waitFor({ timeout: 15000 });
    await page.getByTestId('dial-slider').fill('64');
    await page.getByRole('button', { name: 'Lock guess' }).click();
  }
  await page.getByTestId('dial-guess-row').first().waitFor({ timeout: 15000 });
  revealed = true;
}

const rows = page.getByTestId('dial-guess-row');
const count = await rows.count();
const colors = [];
for (let i = 0; i < count; i += 1) {
  colors.push(await rows.nth(i).getByTestId('dial-guess-dot').evaluate((el) => getComputedStyle(el).backgroundColor));
}
const targetColor = await page.getByTestId('dial-target-row').locator('.dial-dot').evaluate((el) => getComputedStyle(el).backgroundColor);
const text = await page.getByTestId('premium-reveal').innerText();
const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
await page.screenshot({ path: `${ART}/70-dial-reveal-colors.png`, fullPage: false });

const report = { errors, count, colors, unique: new Set(colors).size, targetColor, text, overflow };
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || overflow || count < 3 || new Set(colors).size !== count || !text.includes('Target was')) process.exit(1);
