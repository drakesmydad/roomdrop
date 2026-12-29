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

async function ink(page, testId) {
  return page.getByTestId(testId).evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 80 || data[i + 1] > 80 || data[i + 2] > 80) count += 1;
    }
    return count;
  });
}

async function drawLine(page, y) {
  const canvas = page.getByTestId('sketch-canvas');
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 24, box.y + y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 24, box.y + y + 30, { steps: 12 });
  await page.mouse.up();
}

const browser = await chromium.launch({ headless: true });
const host = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
const guest = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
const guest2 = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
for (const [page, name] of [[host, 'host'], [guest, 'guest'], [guest2, 'guest2']]) {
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
await host.getByTestId('change-game').click();
await host.getByTestId('game-sketch').click();
const needFour = await host.getByText('Need 4 players').count();
await shot(host, '90-sketch-need-4');
await guest.goto(`${BASE}?room=${code}`, { waitUntil: 'networkidle' });
await guest.getByTestId('nickname').fill('Guest');
await guest.getByTestId('home-join').click();
await guest.getByText('Guest').first().waitFor({ timeout: 15000 });
await host.getByTestId('add-bot').click();
await guest2.goto(`${BASE}?room=${code}`, { waitUntil: 'networkidle' });
await guest2.getByTestId('nickname').fill('Guest Two');
await guest2.getByTestId('home-join').click();
await guest2.getByText('Guest Two').first().waitFor({ timeout: 15000 });
await host.getByTestId('start-round').click();
await dismissHowTo(host);
await dismissHowTo(guest);
await dismissHowTo(guest2);
await host.getByTestId('sketch-canvas').waitFor({ timeout: 10000 });
await guest.getByTestId('sketch-canvas').waitFor({ timeout: 10000 });
await guest2.getByTestId('sketch-canvas').waitFor({ timeout: 10000 });
await drawLine(host, 40);
await drawLine(guest, 90);
await drawLine(guest2, 150);
await shot(host, '91-sketch-host-draw');
await shot(guest, '92-sketch-guest-draw');
await host.getByTestId('sketch-submit').click();
await guest.getByTestId('sketch-submit').click();
await guest2.getByTestId('sketch-submit').click();

await host.getByTestId('sketch-guess-drawing').waitFor({ timeout: 15000 });
await guest.getByTestId('sketch-guess-drawing').waitFor({ timeout: 15000 });
await host.waitForTimeout(300);
const hostSeesGuestDrawing = await ink(host, 'sketch-guess-drawing');
const guestSeesHostDrawing = await ink(guest, 'sketch-guess-drawing');
await shot(host, '93-sketch-host-sees-guest-drawing');
await shot(guest, '94-sketch-guest-sees-host-drawing');

await host.getByTestId('sketch-guess').fill('a bright line');
await guest.getByTestId('sketch-guess').fill('another bright line');
await host.getByTestId('sketch-guess-submit').click();
await guest.getByTestId('sketch-guess-submit').click();
await guest2.getByTestId('sketch-guess').fill('guest two guess');
await guest2.getByTestId('sketch-guess-submit').click();

for (let i = 0; i < 8 && !(await host.getByTestId('sketch-next').count()); i += 1) {
  if ((await host.getByTestId('sketch-submit').count()) && (await host.getByTestId('sketch-submit').isEnabled())) {
    await drawLine(host, 70);
    await host.getByTestId('sketch-submit').click();
  }
  if ((await guest.getByTestId('sketch-submit').count()) && (await guest.getByTestId('sketch-submit').isEnabled())) {
    await drawLine(guest, 110);
    await guest.getByTestId('sketch-submit').click();
  }
  if ((await guest2.getByTestId('sketch-submit').count()) && (await guest2.getByTestId('sketch-submit').isEnabled())) {
    await drawLine(guest2, 150);
    await guest2.getByTestId('sketch-submit').click();
  }
  if ((await host.getByTestId('sketch-guess-submit').count()) && (await host.getByTestId('sketch-guess-submit').isEnabled())) {
    await host.getByTestId('sketch-guess').fill('host guess');
    await host.getByTestId('sketch-guess-submit').click({ timeout: 2000 }).catch(() => {});
  }
  if ((await guest.getByTestId('sketch-guess-submit').count()) && (await guest.getByTestId('sketch-guess-submit').isEnabled())) {
    await guest.getByTestId('sketch-guess').fill('guest guess');
    await guest.getByTestId('sketch-guess-submit').click({ timeout: 2000 }).catch(() => {});
  }
  if ((await guest2.getByTestId('sketch-guess-submit').count()) && (await guest2.getByTestId('sketch-guess-submit').isEnabled())) {
    await guest2.getByTestId('sketch-guess').fill('guest two guess');
    await guest2.getByTestId('sketch-guess-submit').click({ timeout: 2000 }).catch(() => {});
  }
  await host.waitForTimeout(900);
}

await host.getByTestId('sketch-next').waitFor({ timeout: 15000 });
await shot(host, '95-sketch-reveal-prompt');
const guestWaiting = await guest.getByTestId('sketch-wait').count();
await shot(guest, '96-sketch-guest-waiting');

let revealInkHost = 0;
let revealInkGuest = 0;
let sawGuestDrawing = false;
for (let i = 0; i < 24; i += 1) {
  const label = await host.getByTestId('sketch-reveal-current').innerText().catch(() => '');
  if (label.includes('Guest drew') && (await host.getByTestId('sketch-reveal-drawing').count())) {
    revealInkHost = await ink(host, 'sketch-reveal-drawing');
    revealInkGuest = await ink(guest, 'sketch-reveal-drawing');
    sawGuestDrawing = true;
    await shot(host, '97-sketch-reveal-drawing-host');
    await shot(guest, '98-sketch-reveal-drawing-guest');
    break;
  }
  if (!(await host.getByTestId('sketch-next').count())) break;
  await host.getByTestId('sketch-next').click();
  await host.waitForTimeout(250);
}
await host.getByTestId('sketch-next').click();
await host.waitForTimeout(250);
await shot(host, '99-sketch-reveal-next-step');

for (let i = 0; i < 40 && !(await host.getByTestId('vote-player').count()); i += 1) {
  if (await host.getByTestId('sketch-next').count()) await host.getByTestId('sketch-next').click();
  await host.waitForTimeout(150);
}
await shot(host, '100-sketch-vote');

const overflow = await host.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const report = {
  errors,
  needFour: needFour > 0,
  hostSeesGuestDrawing,
  guestSeesHostDrawing,
  guestWaiting: guestWaiting > 0,
  revealInkHost,
  revealInkGuest,
  sawGuestDrawing,
  overflow,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (
  errors.length ||
  overflow ||
  !report.needFour ||
  hostSeesGuestDrawing < 20 ||
  guestSeesHostDrawing < 20 ||
  !report.guestWaiting ||
  revealInkHost < 20 ||
  revealInkGuest < 20 ||
  !sawGuestDrawing
) {
  process.exit(1);
}
