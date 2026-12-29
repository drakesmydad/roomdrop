import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });
const errors = [];

async function shot(page, name) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}

const browser = await chromium.launch({ headless: true });
const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const host = await hostCtx.newPage();
const guest = await guestCtx.newPage();
for (const [page, name] of [[host, 'host'], [guest, 'guest']]) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${name}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${name}: ${err}`));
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
await host.getByTestId('game-blitz').click();
await host.getByTestId('start-round').click();
for (const page of [host, guest]) {
  await page.getByTestId('how-to-card').waitFor({ timeout: 8000 }).catch(() => {});
  if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
}

await host.getByTestId('blitz-input').first().waitFor({ timeout: 10000 });
const letter = ((await host.locator('h3').innerText()).match(/Letter\s+(\w)/) || [])[1] || 'S';
const hostInputs = host.getByTestId('blitz-input');
const guestInputs = guest.getByTestId('blitz-input');
await hostInputs.nth(0).fill(`${letter} ${letter} ${letter}`);
await hostInputs.nth(1).fill(`${letter}apple`);
await guestInputs.nth(0).fill(`${letter}uest`);
await host.waitForTimeout(700);
await shot(host, '71-blitz-autosave');

// Drop the guest connection and confirm typed answers come back after reconnect.
await guestCtx.setOffline(true);
await guest.waitForTimeout(1200);
await guestCtx.setOffline(false);
await guest.getByTestId('blitz-input').first().waitFor({ timeout: 15000 });
await guest.waitForTimeout(1500);
const restored = await guest.getByTestId('blitz-input').first().inputValue();
if (await guest.getByTestId('how-to-card').count()) await guest.getByTestId('howto-gotit').click();
await shot(guest, '72-blitz-reconnect');

await host.getByTestId('skip-timer').click();
await host.getByTestId('premium-reveal').waitFor({ timeout: 10000 });
await guest.getByTestId('premium-reveal').waitFor({ timeout: 10000 });
if (await guest.getByTestId('how-to-card').count()) await guest.getByTestId('howto-gotit').click();
await shot(host, '73-blitz-review-host');
await shot(guest, '74-blitz-review-guest');

const hostLabel = await host.getByTestId('premium-reveal').innerText();
const guestCanToggle = await guest.getByTestId('blitz-answer').first().isEnabled();
const bonus = await host.getByTestId('blitz-bonus').count();

const before = await host.getByTestId('blitz-player-card').first().innerText();
await host.getByTestId('blitz-answer').first().click();
await host.waitForTimeout(300);
const afterThrow = await host.getByTestId('blitz-answer').first().getAttribute('class');
const guestSeesStrike = await guest.locator('.struck').count();
await shot(host, '75-blitz-thrown-out');
await host.getByTestId('blitz-answer').first().click();
await host.waitForTimeout(300);
await shot(host, '76-blitz-restored');

await host.getByTestId('continue').click();
await host.getByText('Scores are locked').waitFor({ timeout: 8000 });
await shot(host, '77-blitz-scores-locked');

const overflow = await host.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const report = {
  errors,
  letter,
  restored,
  hostLabelHasThrowOut: hostLabel.includes('Host: tap an answer to throw it out'),
  guestCanToggle,
  bonus,
  thrownClass: afterThrow,
  guestSeesStrike,
  before,
  overflow,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (
  errors.length ||
  overflow ||
  !restored ||
  !report.hostLabelHasThrowOut ||
  guestCanToggle ||
  bonus < 1 ||
  !String(afterThrow).includes('blitz-out') ||
  guestSeesStrike < 1
) {
  process.exit(1);
}
