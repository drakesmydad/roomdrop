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
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}

async function dismissHowTo(page, capture = false) {
  if (await page.getByTestId('how-to-card').count()) {
    if (capture) await shot(page, '03-how-to-play');
    await page.getByTestId('howto-gotit').click();
  }
}

async function playOdd(page) {
  await page.getByTestId('start-round').click();
  await waitFor(page, '[data-testid="how-to-card"]');
  await dismissHowTo(page, true);
  await waitFor(page, '[data-testid="hold-reveal"]');
  const card = page.getByTestId('hold-reveal');
  await card.dispatchEvent('pointerdown');
  await page.waitForTimeout(350);
  await shot(page, '04-odd-one-out-guided');
  await card.dispatchEvent('pointerup');
  await page.getByTestId('card-ready').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('vote-player').count()) break;
    if (await page.getByTestId('clue-input').count()) {
      await page.getByTestId('clue-input').fill('pizza');
      await page.getByTestId('clue-submit').click();
    }
    await page.waitForTimeout(500);
  }

  await waitFor(page, '[data-testid="vote-player"]');
  await page.locator('[data-testid="vote-player"]:not([disabled])').first().click();
  await page.getByTestId('vote-submit').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('odd-reveal').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="odd-reveal"]');
  await page.getByTestId('continue').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('scoreboard').count()) break;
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
  await page.getByTestId('change-game').click();
  await waitFor(page, '[data-testid="game-picker"]');
  await page.getByTestId('game-fake').click();
  await page.getByTestId('start-round').click();
  await dismissHowTo(page);
  for (let round = 0; round < 8; round += 1) {
    await waitFor(page, '[data-testid="fake-question"]');
    await waitFor(page, '[data-testid="fake-input"]');
    await page.getByTestId('give-lie').click();
    await page.getByTestId('fake-input').fill(`the marching band starts grilling ${round}`);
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
    await page.getByTestId('vote-submit').click();

    for (let i = 0; i < 25; i += 1) {
      if (await page.getByTestId('fake-reveal').count()) break;
      await page.waitForTimeout(400);
    }
    await waitFor(page, '[data-testid="fake-reveal"]');
    if (round === 0) await shot(page, '05-fake-it-reveal-clean');
    await page.getByTestId('continue').click();
    await waitFor(page, '[data-testid="scoreboard"]');
    await page.getByTestId('continue').click();
    if (await page.getByTestId('start-round').count()) break;
  }
  await waitFor(page, '[data-testid="start-round"]');
}

async function playHot(page) {
  await page.getByTestId('change-game').click();
  await page.getByTestId('game-hot').click();
  await page.getByTestId('start-round').click();
  await dismissHowTo(page);
  await waitFor(page, '[data-testid="vote-player"]');
  await page.locator('[data-testid="vote-player"]:not([disabled])').first().click();
  await page.getByTestId('vote-submit').click();
  for (let i = 0; i < 25; i += 1) {
    if (await page.getByTestId('hot-reveal').count()) break;
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="hot-reveal"]');
  await shot(page, '06-hot-seat-reveal');
  await page.getByTestId('continue').click();

  for (let i = 0; i < 20; i += 1) {
    if (await page.getByTestId('scoreboard').count()) break;
    if (await page.getByTestId('hot-guess').count()) {
      await page.getByTestId('hot-guess').first().click();
      await page.getByTestId('vote-submit').click();
    }
    await page.waitForTimeout(400);
  }
  await waitFor(page, '[data-testid="scoreboard"]');
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await waitFor(page, '[data-testid="home-screen"]');
const homeOverflow = await overflow(page);
await shot(page, '01-home');

await page.getByTestId('home-demo').click();
await waitFor(page, '[data-testid="lobby-clean"]', 25000);
await waitFor(page, '[data-testid="qr-code"]');
await page.waitForTimeout(400);
const lobbyOverflow = await overflow(page);
const lobbyHasToggleWall = await page.getByText('Decoy Word').count();
await shot(page, '02-lobby-clean');

await page.getByTestId('change-game').click();
await waitFor(page, '[data-testid="game-picker"]');
await page.getByRole('button', { name: 'Close' }).click();
await page.getByTestId('settings-packs').click();
await waitFor(page, '[data-testid="settings-sheet"]');
await page.getByRole('button', { name: 'Done' }).click();

await playOdd(page);
await playFake(page);
await playHot(page);

const finalOverflow = await overflow(page);
const result = {
  errors,
  homeOverflow,
  lobbyOverflow,
  finalOverflow,
  lobbyHasToggleWall,
  screenshots: fs.readdirSync(ART).filter((name) => name.endsWith('.png')),
};
console.log(JSON.stringify(result, null, 2));
await browser.close();
if (errors.length || homeOverflow.overflow || lobbyOverflow.overflow || finalOverflow.overflow || lobbyHasToggleWall) {
  process.exit(1);
}
