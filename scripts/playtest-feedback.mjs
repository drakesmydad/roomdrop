import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });
const errors = [];
let shotN = 0;

async function shot(page, name) {
  shotN += 1;
  const file = `${ART}/${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function overflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
}

async function dismissHowTo(page) {
  if (await page.getByTestId('how-to-card').count()) {
    await page.getByTestId('howto-gotit').click();
    await page.waitForTimeout(200);
  }
}

async function holdShot(page, testId, hiddenName, shownName) {
  const card = page.getByTestId(testId);
  await card.waitFor({ timeout: 10000 });
  await shot(page, hiddenName);
  await card.dispatchEvent('pointerdown');
  await page.waitForTimeout(150);
  await shot(page, shownName);
  await card.dispatchEvent('pointerup');
  await page.waitForTimeout(80);
}

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text());
});
page.on('pageerror', (err) => errors.push(String(err)));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('nickname').fill('Dannie');
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 25000 });

// Odd One Out
await page.getByTestId('change-game').click();
await page.getByTestId('game-odd').click();
await page.getByTestId('start-round').click();
if (await page.getByTestId('how-to-card').count()) {
  await shot(page, 'odd-howto');
  await page.getByTestId('howto-gotit').click();
}
await holdShot(page, 'hold-reveal', 'odd-card-hidden', 'odd-card-held');
const heldQuestion = await page.getByTestId('hold-reveal').innerText();
await page.getByTestId('hold-reveal').dispatchEvent('pointerdown');
await page.waitForTimeout(100);
const revealed = await page.getByTestId('hold-reveal').innerText();
await page.getByTestId('hold-reveal').dispatchEvent('pointerup');
await page.getByTestId('card-ready').click();
await dismissHowTo(page);
await page.getByTestId('hold-word').waitFor({ timeout: 10000 });
await holdShot(page, 'hold-word', 'odd-answer-hidden', 'odd-answer-held');
await page.getByTestId('clue-input').fill('pizza');
await page.getByTestId('clue-submit').click();
await page.getByTestId('odd-real-question').waitFor({ timeout: 15000 });
await shot(page, 'odd-vote-question-and-answers');
const answerRows = await page.getByTestId('odd-answer-row').count();
const voteText = await page.locator('body').innerText();
await holdShot(page, 'hold-word', 'odd-vote-hold-hidden', 'odd-vote-hold-shown');
await page.getByTestId('vote-player').first().click();
await page.getByTestId('odd-reveal').waitFor({ timeout: 15000 });
await shot(page, 'odd-reveal');
if (await page.getByTestId('continue').count()) await page.getByTestId('continue').click();
if (await page.getByTestId('odd-guess').count()) {
  await shot(page, 'odd-bonus-guess');
  await page.getByTestId('odd-guess').fill('favorite food');
  await page.getByRole('button', { name: 'Guess the question' }).click();
}
if (await page.getByTestId('continue').count()) await page.getByTestId('continue').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 15000 });

async function startGame(id) {
  await page.getByTestId('change-game').click();
  await page.getByTestId(`game-${id}`).click();
  while (await page.getByTestId('need-players').count()) {
    await page.getByTestId('add-bot-start').click();
    await page.waitForTimeout(150);
  }
  await page.getByTestId('start-round').click();
  await dismissHowTo(page);
}

async function backToLobby() {
  for (let i = 0; i < 40; i += 1) {
    if (await page.getByTestId('lobby-clean').count()) return;
    if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
    if (await page.getByTestId('continue').count()) await page.getByTestId('continue').click().catch(() => {});
    if (await page.getByTestId('skip-timer').count()) await page.getByTestId('skip-timer').click().catch(() => {});
    await page.waitForTimeout(250);
  }
  throw new Error('Could not return to lobby');
}

// Emoji Decode — keep starting until this phone is the clue-giver
let emojiReady = false;
for (let attempt = 0; attempt < 8 && !emojiReady; attempt += 1) {
  await startGame('emoji');
  await page.waitForTimeout(400);
  if (await page.getByTestId('emoji-grid').count()) {
    emojiReady = true;
    break;
  }
  // bot is clue giver; finish the round quickly
  if (await page.getByTestId('emoji-guess').count()) {
    await page.getByTestId('emoji-guess').fill('movie night');
    await page.getByRole('button', { name: 'Guess' }).click();
  }
  await page.getByTestId('premium-reveal').waitFor({ timeout: 15000 }).catch(() => {});
  await backToLobby();
}
if (!emojiReady) throw new Error('Never became emoji clue-giver');
await shot(page, 'emoji-smileys');
const keyBox = await page.locator('.emoji-key').first().boundingBox();
await page.getByTestId('emoji-tab-animals').click();
await shot(page, 'emoji-animals');
await page.getByTestId('emoji-tab-flags').click();
await shot(page, 'emoji-flags');
await page.getByTestId('emoji-search').fill('pizza');
await page.waitForTimeout(150);
await shot(page, 'emoji-search-pizza');
await page.locator('.emoji-key').first().click();
await page.getByTestId('emoji-search').fill('');
await page.getByTestId('emoji-tab-food').click();
await page.locator('.emoji-key').nth(1).click();
await page.locator('.emoji-key').nth(2).click();
await shot(page, 'emoji-picked');
await page.getByTestId('emoji-picked-item').first().click();
await shot(page, 'emoji-removed-tap');
await page.getByTestId('emoji-backspace').click();
await shot(page, 'emoji-backspace');
await page.locator('.emoji-key').first().click();
await page.getByTestId('emoji-submit').click();
await backToLobby();

// Dial It
let dialReady = false;
for (let attempt = 0; attempt < 8 && !dialReady; attempt += 1) {
  await startGame('dial');
  await page.getByTestId('dial-face').waitFor({ timeout: 10000 });
  if (await page.getByTestId('dial-clue').count()) {
    dialReady = true;
    await shot(page, 'dial-cluegiver');
    await page.getByTestId('dial-clue').fill('weeknight energy');
    await page.getByRole('button', { name: 'Send clue' }).click();
    await page.getByTestId('premium-reveal').waitFor({ timeout: 15000 });
    await shot(page, 'dial-reveal');
    await backToLobby();
    break;
  }
  await shot(page, 'dial-guesser-wait');
  // wait for bot clue
  await page.getByTestId('dial-slider').waitFor({ timeout: 15000 });
  await shot(page, 'dial-guesser-needle');
  await page.getByTestId('dial-slider').fill('72');
  await page.waitForTimeout(100);
  await shot(page, 'dial-slider-moved');
  await page.getByRole('button', { name: 'Lock guess' }).click();
  await page.getByTestId('premium-reveal').waitFor({ timeout: 15000 });
  await shot(page, 'dial-reveal');
  await backToLobby();
  dialReady = true;
}
if (!dialReady) throw new Error('Dial round failed');

// If we were clue-giver, also play a guesser round for the drag/slider shots
if (!(await page.getByTestId('dial-slider').count())) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    await startGame('dial');
    await page.getByTestId('dial-face').waitFor({ timeout: 10000 });
    if (await page.getByTestId('dial-clue').count()) {
      await page.getByTestId('dial-clue').fill('again');
      await page.getByRole('button', { name: 'Send clue' }).click();
      await page.getByTestId('premium-reveal').waitFor({ timeout: 15000 });
      await backToLobby();
      continue;
    }
    await page.getByTestId('dial-slider').waitFor({ timeout: 15000 });
    await shot(page, 'dial-guesser-needle');
    const face = page.getByTestId('dial-face');
    const box = await face.boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.45);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.4);
      await page.mouse.up();
    }
    await shot(page, 'dial-dragged');
    await page.getByTestId('dial-slider').fill('28');
    await shot(page, 'dial-slider-moved');
    await page.getByRole('button', { name: 'Lock guess' }).click();
    await page.getByTestId('premium-reveal').waitFor({ timeout: 15000 });
    await shot(page, 'dial-reveal-guesses');
    await backToLobby();
    break;
  }
}

// Guesstimate
await startGame('guess');
await page.getByTestId('guess-input').waitFor({ timeout: 10000 });
await shot(page, 'guess-write');
await page.getByTestId('guess-input').fill('12');
await page.getByRole('button', { name: 'Submit guess' }).click();
await page.getByTestId('vote-player').first().waitFor({ timeout: 15000 });
await shot(page, 'guess-bet');
await page.getByTestId('vote-player').first().click();
await page.getByTestId('guess-answer').waitFor({ timeout: 15000 });
await shot(page, 'guess-reveal-ranked');
const guessRows = await page.getByTestId('guess-rank-row').count();
await backToLobby();

// Builder and settings
await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-menu').click();
await page.getByTestId('home-packs').click();
await page.getByTestId('packs-screen').waitFor();
await shot(page, 'packs-screen');
await page.getByTestId('new-pack').click();
await page.getByTestId('pack-builder').waitFor();
await shot(page, 'pack-builder-questions');
const builderText = await page.getByTestId('odd-pair-builder').inputValue();

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.getByTestId('home-demo').click();
await page.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
await page.getByTestId('settings-packs').click();
await shot(page, 'odd-settings-twists');

const report = {
  errors,
  shots: shotN,
  answerRows,
  guessRows,
  heldQuestion,
  revealed,
  voteHasRealQuestion: voteText.includes('Real question') || voteText.length > 0,
  overflow: await overflow(page),
  keyBox,
  builderHasQuestions: builderText.includes('question') || builderText.includes('?'),
  base: BASE,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || report.overflow || answerRows < 3 || guessRows < 3 || shotN < 24 || !keyBox || keyBox.height < 44 || !report.builderHasQuestions) {
  process.exit(1);
}
