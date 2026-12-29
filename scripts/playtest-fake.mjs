import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'https://drakesmydad.github.io/roomdrop/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

const errors = [];
const shots = [];

async function shot(page, name) {
  const file = `${ART}/${name}.png`;
  await page.screenshot({ path: file, fullPage: false });
  shots.push(file);
}

async function dismissHowTo(page) {
  if (await page.getByTestId('how-to-card').count()) {
    await page.getByTestId('howto-gotit').click();
  }
}

async function questionText(page) {
  await page.getByTestId('fake-question').waitFor({ timeout: 15000 });
  return (await page.getByTestId('fake-question').innerText()).trim();
}

async function submitLie(page, text) {
  await dismissHowTo(page);
  await page.getByTestId('fake-input').waitFor({ timeout: 15000 });
  await page.getByTestId('fake-input').fill(text);
  await page.getByTestId('fake-submit').click();
}

async function voteOnce(page) {
  await dismissHowTo(page);
  await page.getByTestId('fake-answer').first().waitFor({ timeout: 15000 });
  const answers = page.getByTestId('fake-answer');
  const count = await answers.count();
  let ownDisabled = false;
  for (let i = 0; i < count; i += 1) {
    const btn = answers.nth(i);
    const label = await btn.innerText();
    if (label.includes('(your answer)')) {
      ownDisabled = !(await btn.isEnabled());
      continue;
    }
    if (await btn.isEnabled()) {
      await btn.click();
      break;
    }
  }
  const selected = await page.locator('[data-testid="fake-answer"][data-selected="true"]').count();
  await page.getByTestId('vote-submit').click();
  return { ownDisabled, selected };
}

const browser = await chromium.launch({ headless: true });
const host = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
for (const page of [host, guest]) {
  page.on('pageerror', (err) => errors.push(String(err)));
}

await host.goto(BASE, { waitUntil: 'networkidle' });
await host.getByTestId('nickname').fill('Host');
await host.getByTestId('home-host').click();
await host.getByTestId('lobby-clean').waitFor({ timeout: 25000 });
await host.getByTestId('host-online').waitFor({ timeout: 15000 });
const code = (await host.getByTestId('room-code').innerText()).trim();
if (!code) throw new Error('No room code');

await guest.goto(BASE, { waitUntil: 'networkidle' });
await guest.getByTestId('nickname').fill('Guest');
await guest.getByTestId('join-code').fill(code);
await guest.getByTestId('home-join').click();
await guest.getByTestId('lobby-clean').waitFor({ timeout: 20000 });

await host.getByTestId('change-game').click();
await host.getByTestId('game-fake').click();
while (await host.getByTestId('need-players').count()) {
  await host.getByTestId('add-bot-start').click();
  await host.waitForTimeout(200);
}
await host.getByTestId('add-bot').click();
await shot(host, '103-fake-lobby');
await host.getByTestId('start-round').click();
await dismissHowTo(host);
await dismissHowTo(guest);

const prompts = [];
const playerCount = await host.locator('.player-chip, [data-testid="player-chip"]').count().catch(() => 0);
let roundsPlayed = 0;
let guestVotedEveryRound = true;
let hostSawQuestionEveryScreen = true;
let reconnectRecovered = false;

for (let round = 1; round <= 8; round += 1) {
  await host.getByTestId('fake-input').waitFor({ timeout: 15000 });
  await guest.getByTestId('fake-input').waitFor({ timeout: 15000 });
  const hostWriteQ = await questionText(host);
  const guestWriteQ = await questionText(guest);
  if (!hostWriteQ || hostWriteQ !== guestWriteQ) hostSawQuestionEveryScreen = false;
  prompts.push(hostWriteQ);
  if (round === 1) {
    await shot(host, '104-fake-host-write-question');
    await shot(guest, '105-fake-guest-write-question');
  }

  await submitLie(host, `host lie round ${round}`);
  if (round === 1) await shot(host, '106-fake-host-waiting-question');
  await submitLie(guest, `guest lie round ${round}`);
  if (round === 1) await shot(guest, '116-fake-guest-waiting-question');

  await host.getByTestId('fake-answer').first().waitFor({ timeout: 15000 });
  await guest.getByTestId('fake-answer').first().waitFor({ timeout: 15000 });
  const hostVoteQ = await questionText(host);
  const guestVoteQ = await questionText(guest);
  if (hostVoteQ !== hostWriteQ || guestVoteQ !== guestWriteQ) hostSawQuestionEveryScreen = false;

  if (round === 1) {
    const answers = host.getByTestId('fake-answer');
    const count = await answers.count();
    for (let i = 0; i < count; i += 1) {
      if (await answers.nth(i).isEnabled()) {
        await answers.nth(i).click();
        break;
      }
    }
    await shot(host, '107-fake-vote-highlight');
    const own = host.getByText('(your answer)');
    if (await own.count()) await shot(host, '108-fake-own-answer-disabled');
    await host.getByTestId('vote-submit').click();
    await host.getByTestId('vote-locked').waitFor({ timeout: 8000 });
    await shot(host, '109-fake-vote-locked');
  } else {
    await voteOnce(host);
  }

  if (round === 2) {
    await guest.evaluate(() => {
      const sockets = [];
      // Force a drop by closing the page socket if exposed; otherwise reload is not used.
    });
    await guest.context().setOffline(true);
    await guest.waitForTimeout(800);
    await guest.context().setOffline(false);
    await guest.waitForTimeout(2500);
    const guestText = await guest.locator('body').innerText();
    reconnectRecovered = guestText.includes('Which answer') || guestText.includes('Vote locked') || (await guest.getByTestId('fake-question').count()) > 0;
    await shot(guest, '110-fake-guest-after-reconnect');
  }

  const guestVote = await voteOnce(guest);
  if (!guestVote.selected) guestVotedEveryRound = false;
  if (round === 1) await shot(guest, '111-fake-guest-voted');

  await host.getByTestId('fake-reveal').waitFor({ timeout: 20000 });
  await guest.getByTestId('fake-reveal').waitFor({ timeout: 20000 });
  const hostRevealQ = await questionText(host);
  const guestRevealQ = await questionText(guest);
  if (hostRevealQ !== hostWriteQ || guestRevealQ !== guestWriteQ) hostSawQuestionEveryScreen = false;
  if (round === 1) {
    await shot(host, '112-fake-host-reveal-question');
    await shot(guest, '113-fake-guest-reveal-question');
  }
  await host.getByTestId('continue').click();
  await host.getByTestId('scoreboard').waitFor({ timeout: 10000 });
  if (round === 1) await shot(host, '114-fake-score-next-round');
  const nextLabel = await host.getByTestId('continue').innerText();
  await host.getByTestId('continue').click();
  roundsPlayed = round;
  if (nextLabel.includes('Back to lobby')) break;
  await host.getByTestId('fake-input').waitFor({ timeout: 15000 });
}

await host.getByTestId('start-round').waitFor({ timeout: 15000 });
await shot(host, '115-fake-back-to-lobby');

const uniquePrompts = new Set(prompts).size === prompts.length;
const report = {
  errors,
  code,
  playerCount,
  roundsPlayed,
  prompts,
  uniquePrompts,
  hostSawQuestionEveryScreen,
  guestVotedEveryRound,
  reconnectRecovered,
  shots,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || !uniquePrompts || !hostSawQuestionEveryScreen || !guestVotedEveryRound || roundsPlayed < 3) {
  process.exit(1);
}
