import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });
const errors = [];

const GAMES = [
  { id: 'odd', shot: null },
  { id: 'fake', shot: null },
  { id: 'hot', shot: null },
  { id: 'spy', shot: '11-spy-hunt' },
  { id: 'sketch', shot: '12-sketch-chain' },
  { id: 'dial', shot: '13-dial-it' },
  { id: 'herd', shot: '14-herd-mind' },
  { id: 'guess', shot: '15-guesstimate' },
  { id: 'truths', shot: '16-two-truths' },
  { id: 'blitz', shot: '17-category-blitz' },
  { id: 'emoji', shot: '18-emoji-decode' },
  { id: 'rank', shot: '19-rank-it' },
  { id: 'night', shot: '20-night-shift' },
];

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

async function shot(page, name) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}

async function clickIf(page, testId) {
  const loc = page.getByTestId(testId);
  if ((await loc.count()) && (await loc.first().isEnabled().catch(() => false))) {
    await loc.first().click({ timeout: 800 }).catch(() => {});
    return true;
  }
  return false;
}

async function playUntilLobby(page, shotName) {
  let captured = false;
  let leftLobby = false;
  for (let i = 0; i < 220; i += 1) {
    if (i % 10 === 0) console.log('loop', i, (await page.locator('body').innerText()).split('\n').slice(3,7).join(' / '));
    if (await page.getByTestId('how-to-card').count()) {
      await page.getByTestId('howto-gotit').click();
      await page.waitForTimeout(200);
      continue;
    }
    if (!(await page.getByTestId('lobby-clean').count())) leftLobby = true;
    if (leftLobby && (await page.getByTestId('lobby-clean').count()) && (await page.getByTestId('start-round').count())) return;
    if (!captured && shotName && ((await page.getByTestId('premium-reveal').count()) || (await page.getByTestId('hold-reveal').count()) || (await page.getByTestId('sketch-canvas').count()) || (await page.getByTestId('dial-slider').count()))) {
      await shot(page, shotName);
      captured = true;
    }
    if (await page.getByTestId('hold-reveal').count()) {
      const card = page.getByTestId('hold-reveal');
      await card.dispatchEvent('pointerdown');
      await page.waitForTimeout(120);
      await card.dispatchEvent('pointerup');
      await clickIf(page, 'card-ready');
    }
    if (await page.getByTestId('clue-input').count()) {
      await page.getByTestId('clue-input').fill('pizza');
      await clickIf(page, 'clue-submit');
    }
    if (await page.getByTestId('fake-input').count()) {
      await page.getByTestId('fake-input').fill('a marching band of raccoons');
      await clickIf(page, 'fake-submit');
    }
    if (await page.getByTestId('fake-answer').count()) {
      const answers = page.getByTestId('fake-answer');
      const n = await answers.count();
      for (let j = 0; j < n; j += 1) {
        if (await answers.nth(j).isEnabled()) {
          await answers.nth(j).click({ timeout: 800 }).catch(() => {});
          break;
        }
      }
      await clickIf(page, 'vote-submit');
    }
    if (await page.getByTestId('vote-player').count()) {
      const votes = page.getByTestId('vote-player');
      const n = await votes.count();
      for (let j = 0; j < n; j += 1) {
        if (await votes.nth(j).isEnabled()) {
          await votes.nth(j).click({ timeout: 800 }).catch(() => {});
          break;
        }
      }
      await clickIf(page, 'vote-submit');
    }
    await clickIf(page, 'skip-timer');
    await clickIf(page, 'spy-ask-player');
    await clickIf(page, 'spy-answered');
    await clickIf(page, 'spy-start-final');
    await clickIf(page, 'spy-nominate');
    await clickIf(page, 'spy-vote-no');
    await clickIf(page, 'sketch-submit');
    await clickIf(page, 'sketch-guess-submit');
    await clickIf(page, 'sketch-next');
    if (await page.getByTestId('sketch-guess').count()) {
      await page.getByTestId('sketch-guess').fill('a weird animal');
      await page.getByRole('button', { name: 'Submit guess' }).click({ timeout: 800 }).catch(() => {});
    }
    if (await page.getByTestId('dial-clue').count()) {
      await page.getByTestId('dial-clue').fill('weeknight energy');
      await page.getByRole('button', { name: 'Send clue' }).click({ timeout: 800 }).catch(() => {});
    }
    if (await page.getByTestId('dial-slider').count()) {
      await page.getByRole('button', { name: 'Lock guess' }).click({ timeout: 800 }).catch(() => {});
    }
    if (await page.getByTestId('herd-input').count()) {
      await page.getByTestId('herd-input').fill('eggs');
      await page.getByRole('button', { name: 'Submit answer' }).click({ timeout: 800 }).catch(() => {});
    }
    if (await page.getByTestId('guess-input').count()) {
      await page.getByTestId('guess-input').fill('10');
      await page.getByRole('button', { name: 'Submit guess' }).click({ timeout: 800 }).catch(() => {});
    }
    if (await page.getByTestId('truth-1').count()) {
      await page.getByTestId('truth-1').fill('I like cereal');
      await page.locator('input[placeholder="Truth 2"]').fill('I own a mug');
      await page.locator('input[placeholder="Lie"]').fill('I raced a kangaroo');
      await clickIf(page, 'truth-submit');
    }
    if (await page.getByTestId('truth-card').count()) {
      const cards = page.getByTestId('truth-card');
      if (await cards.first().isEnabled()) await cards.first().click();
      await clickIf(page, 'vote-submit');
    }
    if (await page.getByTestId('blitz-input').count()) {
      const inputs = page.getByTestId('blitz-input');
      const n = await inputs.count();
      for (let j = 0; j < n; j += 1) await inputs.nth(j).fill('Sunny');
      await page.waitForTimeout(500);
      await clickIf(page, 'skip-timer');
    }
    if (await page.getByTestId('emoji-grid').count()) {
      await page.locator('.emoji-key').first().click({ timeout: 800 }).catch(() => {});
    }
    await clickIf(page, 'emoji-submit');
    if (await page.getByTestId('emoji-guess').count()) {
      await page.getByTestId('emoji-guess').fill('Pizza Party');
      await page.getByRole('button', { name: 'Guess' }).click({ timeout: 800 }).catch(() => {});
    }
    await clickIf(page, 'rank-submit');
    await clickIf(page, 'night-dummy');
    await clickIf(page, 'night-target');
    if (await page.getByTestId('hot-guess').count()) {
      const guesses = page.getByTestId('hot-guess');
      const n = await guesses.count();
      for (let j = 0; j < n; j += 1) {
        if (await guesses.nth(j).isEnabled()) {
          await guesses.nth(j).click({ timeout: 800 }).catch(() => {});
          break;
        }
      }
      await clickIf(page, 'vote-submit');
    }
    await clickIf(page, 'continue');
    if (await page.getByTestId('scoreboard').count()) {
      if (!captured && shotName) await shot(page, shotName);
      await clickIf(page, 'continue');
    }
    await page.waitForTimeout(350);
  }
  throw new Error('Stuck before returning to lobby');
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 25000 });
await page.getByTestId('change-game').click();
await page.getByTestId('game-picker').waitFor();
await shot(page, '10-game-picker');
await page.getByRole('button', { name: 'Close', exact: true }).click();

const results = [];
for (const game of GAMES) {
  await page.getByTestId('change-game').click();
  await page.getByTestId(`game-${game.id}`).click();
  while (await page.getByTestId('need-players').count()) {
    await page.getByTestId('add-bot-start').click();
    await page.waitForTimeout(200);
  }
  await page.getByTestId('start-round').click();
  console.log('playing', game.id);
  await playUntilLobby(page, game.shot);
  console.log('done', game.id);
  const over = await overflow(page);
  results.push({ game: game.id, overflow: over, lobby: await page.getByTestId('start-round').count() });
  if (over) throw new Error(`Overflow in ${game.id}`);
}

let peer = 'skipped';
try {
  const host = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await host.goto(BASE, { waitUntil: 'networkidle' });
  await host.getByTestId('nickname').fill('Hosty');
  await host.getByTestId('home-host').click();
  await host.getByTestId('room-code').waitFor({ timeout: 20000 });
  const code = (await host.getByTestId('room-code').innerText()).trim();
  await guest.goto(`${BASE}?room=${code}`, { waitUntil: 'networkidle' });
  await guest.getByTestId('nickname').fill('Guest');
  await guest.getByTestId('home-join').click();
  await guest.getByText('Guest').first().waitFor({ timeout: 15000 });
  await host.getByTestId('add-bot').click();
  await host.getByTestId('change-game').click();
  await host.getByTestId('game-herd').click();
  await host.getByTestId('start-round').click();
  if (await host.getByTestId('how-to-card').count()) await host.getByTestId('howto-gotit').click();
  if (await guest.getByTestId('how-to-card').count()) await guest.getByTestId('howto-gotit').click();
  await host.getByTestId('herd-input').waitFor({ timeout: 10000 });
  await host.getByTestId('herd-input').fill('eggs');
  await host.getByRole('button', { name: 'Submit answer' }).click();
  await guest.getByTestId('herd-input').fill('toast');
  await guest.getByRole('button', { name: 'Submit answer' }).click();
  peer = 'connected';
  await host.close();
  await guest.close();
} catch (err) {
  peer = `PeerJS failed: ${err instanceof Error ? err.message : String(err)}`;
}

const report = { errors, results, peer, overflow: await overflow(page) };
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || report.overflow) process.exit(1);
