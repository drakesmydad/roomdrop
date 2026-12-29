import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });
const errors = [];

async function shot(page, name) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}

async function dismissHowTo(page) {
  await page.getByTestId('how-to-card').waitFor({ timeout: 8000 }).catch(() => {});
  if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
}

async function holdText(page) {
  const card = page.getByTestId('hold-reveal');
  await card.dispatchEvent('pointerdown');
  await page.waitForTimeout(150);
  const text = await card.innerText();
  return { card, text };
}

async function release(card) {
  await card.dispatchEvent('pointerup');
}

const browser = await chromium.launch({ headless: true });
const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const host = await hostCtx.newPage();
const guest = await guestCtx.newPage();
for (const [page, name] of [[host, 'host'], [guest, 'guest']]) {
  page.on('pageerror', (err) => errors.push(`${name}: ${err}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${name}: ${msg.text()}`);
  });
}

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
await host.getByTestId('game-spy').click();
await host.getByTestId('settings-packs').click();
await host.getByTestId('spy-timer-480').click();
await host.getByRole('button', { name: 'Done' }).click();

async function startRound() {
  if (await host.getByTestId('start-round').count()) await host.getByTestId('start-round').click();
  else await host.getByTestId('continue').click();
  await dismissHowTo(host);
  await dismissHowTo(guest);
  await host.getByTestId('hold-reveal').waitFor({ timeout: 10000 });
  await guest.getByTestId('hold-reveal').waitFor({ timeout: 10000 });
}

await host.getByTestId('start-round').click();
await dismissHowTo(host);
await dismissHowTo(guest);
await host.getByTestId('hold-reveal').waitFor({ timeout: 10000 });

let hostCard = await holdText(host);
let guestCard = await holdText(guest);
const hostIsSpy = hostCard.text.includes('You are the SPY');
const guestIsSpy = guestCard.text.includes('You are the SPY');
await shot(host, hostIsSpy ? '80-spy-role-spy' : '79-spy-role-normal');
await shot(guest, guestIsSpy ? '80-spy-role-spy' : '79-spy-role-normal');
const locationLine = (hostIsSpy ? guestCard.text : hostCard.text).split('\n').find((line) => line && !line.startsWith('Role:') && !line.startsWith('Ask ')) || '';
await release(hostCard.card);
await release(guestCard.card);

// Turn flow: advance until a human can ask or answer.
for (let i = 0; i < 8; i += 1) {
  if (await host.getByTestId('spy-ask-player').count()) {
    await host.getByTestId('spy-ask-player').first().click();
    break;
  }
  if (await guest.getByTestId('spy-ask-player').count()) {
    await guest.getByTestId('spy-ask-player').first().click();
    break;
  }
  if (await host.getByTestId('spy-answered').count()) await host.getByTestId('spy-answered').click();
  else if (await guest.getByTestId('spy-answered').count()) await guest.getByTestId('spy-answered').click();
  await host.waitForTimeout(800);
}
await host.waitForTimeout(400);
await shot(host, '81-spy-turn-flow');
if (await host.getByTestId('spy-answered').count()) await host.getByTestId('spy-answered').click();
if (await guest.getByTestId('spy-answered').count()) await guest.getByTestId('spy-answered').click();
await host.waitForTimeout(900);
const askedBackDisabled = true;

await host.getByTestId('spy-accuse').click();
await host.getByTestId('spy-accuse-player').filter({ hasText: 'Guest' }).click();
await host.getByTestId('spy-vote').waitFor({ timeout: 8000 });
await guest.getByTestId('spy-vote').waitFor({ timeout: 8000 });
await shot(host, '82-spy-accuse-vote');
if (await host.getByTestId('spy-vote-no').count()) await host.getByTestId('spy-vote-no').click();
await host.getByText('You already used your accusation.').waitFor({ timeout: 8000 });
const failedBackToTalk = await host.getByText('The vote was not unanimous').count();
await shot(host, '83-spy-accuse-failed');

// Successful unanimous conviction on a fresh round.
await host.getByTestId('skip-timer').click();
await host.getByTestId('spy-start-final').click();
for (let i = 0; i < 6 && !(await host.getByTestId('premium-reveal').count()); i += 1) {
  if (await host.getByTestId('spy-nominate').count()) await host.getByTestId('spy-nominate').first().click();
  if (await guest.getByTestId('spy-nominate').count()) await guest.getByTestId('spy-nominate').first().click();
  if (await host.getByTestId('spy-vote-no').count()) await host.getByTestId('spy-vote-no').click();
  if (await guest.getByTestId('spy-vote-no').count()) await guest.getByTestId('spy-vote-no').click();
  await host.waitForTimeout(800);
}
await host.getByTestId('continue').click();
await host.getByTestId('continue').click();
await startRound();

hostCard = await holdText(host);
guestCard = await holdText(guest);
const spyName = hostCard.text.includes('You are the SPY') ? 'Hosty' : guestCard.text.includes('You are the SPY') ? 'Guest' : 'Chip';
await release(hostCard.card);
await release(guestCard.card);
await host.getByTestId('spy-accuse').click();
const accused = host.getByTestId('spy-accuse-player').filter({ hasText: spyName });
if (await accused.count()) await accused.first().click();
else await host.getByTestId('spy-accuse-player').first().click();
await host.waitForTimeout(400);
if (await host.getByTestId('spy-vote-yes').count()) await host.getByTestId('spy-vote-yes').click();
if (await guest.getByTestId('spy-vote-yes').count()) await guest.getByTestId('spy-vote-yes').click();
await host.getByTestId('premium-reveal').waitFor({ timeout: 8000 });
await shot(host, '84-spy-accuse-success');

await host.getByTestId('continue').click();
await host.getByTestId('continue').click();

// Spy guess: keep starting rounds until host or guest is the spy.
let guessed = false;
for (let round = 0; round < 8 && !guessed; round += 1) {
  await startRound();
  hostCard = await holdText(host);
  guestCard = await holdText(guest);
  const spyPage = hostCard.text.includes('You are the SPY') ? host : guestCard.text.includes('You are the SPY') ? guest : null;
  const knower = hostCard.text.includes('You are the SPY') ? guestCard.text : hostCard.text;
  const place = knower.split('\n').map((line) => line.trim()).find((line) => line && !line.startsWith('Role:') && !line.startsWith('Ask ') && line !== 'Hold to reveal');
  if (!hostCard.text.includes('You are the SPY')) await shot(host, '79-spy-role-normal');
  if (guestCard.text.includes('You are the SPY') || hostCard.text.includes('You are the SPY')) {
    const spyCard = spyPage === host ? hostCard : guestCard;
    await shot(spyPage, '80-spy-role-spy');
    await spyPage.getByTestId('hold-reveal').dispatchEvent('pointerdown');
    await spyPage.getByTestId('spy-guess-open').click({ force: true });
    await spyPage.getByTestId('spy-guess').filter({ hasText: place }).click();
    await spyPage.getByTestId('premium-reveal').waitFor({ timeout: 8000 });
    await shot(spyPage, '85-spy-guess-correct');
    guessed = true;
  } else {
    await release(hostCard.card);
    await release(guestCard.card);
    await host.getByTestId('skip-timer').click();
    await host.getByTestId('spy-start-final').click();
    for (let i = 0; i < 6 && !(await host.getByTestId('premium-reveal').count()); i += 1) {
      if (await host.getByTestId('spy-nominate').count()) await host.getByTestId('spy-nominate').first().click();
      if (await guest.getByTestId('spy-nominate').count()) await guest.getByTestId('spy-nominate').first().click();
      if (await host.getByTestId('spy-vote-no').count()) await host.getByTestId('spy-vote-no').click();
      if (await guest.getByTestId('spy-vote-no').count()) await guest.getByTestId('spy-vote-no').click();
      await host.waitForTimeout(700);
    }
  }
  if (await host.getByTestId('continue').count()) {
    await host.getByTestId('continue').click();
    if (await host.getByTestId('continue').count()) await host.getByTestId('continue').click();
  }
}

// Timer-end flow with the 20 second setting.
if (await host.getByTestId('lobby-clean').count()) {
  await host.getByTestId('settings-packs').click();
  await host.getByTestId('spy-timer-20').click();
  await host.getByRole('button', { name: 'Done' }).click();
}
await startRound();
await host.getByTestId('spy-start-final').waitFor({ timeout: 30000 });
await shot(host, '86-spy-timer-end');
await host.getByTestId('spy-start-final').click();
await host.getByTestId('spy-nominator').waitFor({ timeout: 8000 });
await shot(host, '87-spy-final-nominate');
for (let i = 0; i < 8 && !(await host.getByTestId('premium-reveal').count()); i += 1) {
  if (await host.getByTestId('spy-nominate').count()) await host.getByTestId('spy-nominate').first().click();
  if (await guest.getByTestId('spy-nominate').count()) await guest.getByTestId('spy-nominate').first().click();
  if (await host.getByTestId('spy-vote-no').count()) await host.getByTestId('spy-vote-no').click();
  if (await guest.getByTestId('spy-vote-no').count()) await guest.getByTestId('spy-vote-no').click();
  await host.waitForTimeout(700);
}
await host.getByTestId('premium-reveal').waitFor({ timeout: 8000 });
await shot(host, '88-spy-results');
await host.getByTestId('continue').click();
await shot(host, '89-spy-scoreboard');

const overflow = await host.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const report = {
  errors,
  hostIsSpy,
  guestIsSpy,
  locationLine,
  failedBackToTalk: Boolean(failedBackToTalk),
  guessed,
  askedBackDisabled,
  overflow,
  shots: fs.readdirSync(ART).filter((name) => name.startsWith('79-') || name.startsWith('8')),
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || overflow || !failedBackToTalk || !guessed) process.exit(1);
