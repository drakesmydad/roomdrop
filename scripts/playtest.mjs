import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

const errors = [];

async function waitFor(page, selector, timeout = 20000) {
  await page.waitForSelector(selector, { timeout });
}

async function overflow(page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      overflow: doc.scrollWidth > doc.clientWidth + 1,
    };
  });
}

async function shot(page, name) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: true });
}

async function clickIf(page, selector) {
  const el = page.locator(selector).first();
  if (await el.count()) {
    await el.click({ timeout: 3000 }).catch(() => {});
    return true;
  }
  return false;
}

async function playOdd(page) {
  await page.getByTestId('game-odd').click();
  await page.getByTestId('start-round').click();
  await waitFor(page, '[data-testid="hold-reveal"]');
  const card = page.getByTestId('hold-reveal');
  await card.dispatchEvent('pointerdown');
  await page.waitForTimeout(400);
  await shot(page, '02-odd-one-out-role');
  await card.dispatchEvent('pointerup');
  await page.getByTestId('card-ready').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('vote-player').count()) break;
    if (await page.getByTestId('clue-input').count()) {
      await page.getByTestId('clue-input').fill('classic');
      await page.getByTestId('clue-submit').click();
    }
    await page.waitForTimeout(500);
  }

  await waitFor(page, '[data-testid="vote-player"]');
  await shot(page, '03-odd-one-out-vote');
  await page.getByTestId('vote-player').first().click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('odd-reveal').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="odd-reveal"]');
  await page.getByTestId('continue').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('scoreboard').count()) break;
    if (await page.getByTestId('odd-guess').count()) {
      await page.getByTestId('odd-guess').fill('Pizza');
      await page.getByRole('button', { name: 'Steal the round' }).click();
    }
    if (await page.getByRole('button', { name: 'Skip guess' }).count()) {
      await page.getByRole('button', { name: 'Skip guess' }).click();
    }
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="scoreboard"]');
  await page.getByTestId('continue').click();
  await waitFor(page, '[data-testid="start-round"]');
}

async function playFake(page) {
  await page.getByTestId('game-fake').click();
  await page.getByTestId('start-round').click();
  await waitFor(page, '[data-testid="fake-input"]');
  await page.getByTestId('give-lie').click();
  await page.getByTestId('fake-input').fill('playtest lie ' + Date.now());
  await page.getByTestId('fake-submit').click();

  for (let i = 0; i < 25; i += 1) {
    if (await page.getByTestId('fake-answer').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="fake-answer"]');
  const answers = page.getByTestId('fake-answer');
  const count = await answers.count();
  for (let i = 0; i < count; i += 1) {
    if (await answers.nth(i).isEnabled()) {
      await answers.nth(i).click();
      break;
    }
  }

  for (let i = 0; i < 25; i += 1) {
    if (await page.getByTestId('fake-reveal').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="fake-reveal"]');
  await shot(page, '04-fake-it-reveal');
  await page.getByTestId('continue').click();
  await waitFor(page, '[data-testid="scoreboard"]');
  await page.getByTestId('continue').click();
  await waitFor(page, '[data-testid="start-round"]');
}

async function playHot(page) {
  await page.getByTestId('game-hot').click();
  await page.getByTestId('start-round').click();
  await waitFor(page, '[data-testid="vote-player"]');
  await page.getByTestId('vote-player').first().click();
  for (let i = 0; i < 25; i += 1) {
    if (await page.getByTestId('hot-reveal').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="hot-reveal"]');
  await shot(page, '05-hot-seat-reveal');
  await page.getByTestId('continue').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('scoreboard').count()) break;
    if (await page.getByTestId('hot-guess').count()) {
      await page.getByTestId('hot-guess').first().click();
    }
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="scoreboard"]');
  await page.getByTestId('end-night').click();
  await waitFor(page, '[data-testid="awards"]');
  await shot(page, '06-awards');
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-demo').click();
await waitFor(page, '[data-testid="qr-code"]', 25000);
await page.waitForTimeout(500);
const lobbyOverflow = await overflow(page);
await shot(page, '01-lobby-qr');

await playOdd(page);
await playFake(page);
await playHot(page);

await page.getByRole('button', { name: 'Back to lobby' }).click();
await page.getByRole('button', { name: 'Leave' }).click();
await page.getByTestId('home-packs').click();
await page.getByTestId('new-pack').click();
await waitFor(page, '[data-testid="pack-builder"]');
await shot(page, '07-custom-packs');

const finalOverflow = await overflow(page);
const result = {
  errors,
  lobbyOverflow,
  finalOverflow,
  screenshots: fs.readdirSync(ART).filter((name) => name.endsWith('.png')),
};
console.log(JSON.stringify(result, null, 2));
await browser.close();
if (errors.length || lobbyOverflow.overflow || finalOverflow.overflow) process.exit(1);
