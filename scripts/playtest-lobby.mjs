import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

const VIEWPORTS = [
  { name: '390x844', width: 390, height: 844 },
  { name: '390x664', width: 390, height: 664 },
  { name: '375x667', width: 375, height: 667 },
];

let shotN = Number(process.env.SHOT_START || 30);
const errors = [];
const checks = [];

async function shot(page, name) {
  shotN += 1;
  const file = `${ART}/${shotN}-${name}.png`;
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

function boxesOverlap(a, b) {
  return !(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1);
}

async function inspectLobby(page, label) {
  const ids = ['change-game', 'settings-packs', 'lobby-howto', 'start-round', 'need-players', 'add-bot-start'];
  const found = {};
  for (const id of ids) {
    const loc = page.getByTestId(id);
    if (await loc.count()) found[id] = await loc.first().boundingBox();
  }
  const pairs = [
    ['change-game', 'settings-packs'],
    ['change-game', 'lobby-howto'],
    ['settings-packs', 'lobby-howto'],
    ['lobby-howto', 'start-round'],
    ['need-players', 'lobby-howto'],
    ['need-players', 'start-round'],
    ['add-bot-start', 'start-round'],
  ];
  const overlaps = [];
  for (const [left, right] of pairs) {
    if (found[left] && found[right] && boxesOverlap(found[left], found[right])) overlaps.push(`${left}/${right}`);
  }

  const scroll = await page.evaluate(() => {
    const root = document.documentElement;
    const before = window.scrollY;
    window.scrollTo(0, root.scrollHeight);
    const after = window.scrollY;
    const canScroll = root.scrollHeight > root.clientHeight + 2;
    window.scrollTo(0, before);
    return {
      canScroll,
      scrolled: after > before || !canScroll,
      overflowX: root.scrollWidth > root.clientWidth + 1,
      scrollHeight: root.scrollHeight,
      clientHeight: root.clientHeight,
    };
  });

  // Buttons must be reachable: scroll each into view and confirm it is the top element at its center.
  const hittable = {};
  for (const id of ['change-game', 'settings-packs', 'lobby-howto', 'start-round']) {
    const loc = page.getByTestId(id);
    if (!(await loc.count())) continue;
    await loc.first().scrollIntoViewIfNeeded();
    hittable[id] = await loc.first().evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return Boolean(top && (el === top || el.contains(top)));
    });
  }

  const result = { label, overlaps, scroll, hittable, found: Object.keys(found) };
  checks.push(result);
  const badHit = Object.entries(hittable).some(([, ok]) => !ok);
  if (overlaps.length || scroll.overflowX || !scroll.scrolled || badHit) {
    throw new Error(`Lobby layout failed: ${JSON.stringify(result)}`);
  }
}

const browser = await chromium.launch({ headless: true });

for (const viewport of VIEWPORTS) {
  const hostContext = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const guestContext = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  for (const [page, name] of [[host, 'host'], [guest, 'guest']]) {
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${viewport.name} ${name}: ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`${viewport.name} ${name}: ${err}`));
  }

  await host.goto(BASE, { waitUntil: 'networkidle' });
  await host.getByTestId('nickname').fill('Hosty');
  await host.getByTestId('home-host').click();
  await host.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
  await host.getByTestId('need-players').waitFor();
  await shot(host, `host-1p-${viewport.name}`);
  await host.getByTestId('start-round').scrollIntoViewIfNeeded();
  await shot(host, `host-1p-start-${viewport.name}`);
  await host.evaluate(() => window.scrollTo(0, 0));
  await inspectLobby(host, `host-1p-${viewport.name}`);

  const code = (await host.getByTestId('room-code').innerText()).trim();
  await guest.goto(`${BASE}?room=${code}`, { waitUntil: 'networkidle' });
  await guest.getByTestId('nickname').fill('Guest');
  await guest.getByTestId('home-join').click();
  await guest.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
  await shot(guest, `guest-${viewport.name}`);
  await inspectLobby(guest, `guest-${viewport.name}`);

  for (let i = 0; i < 8; i += 1) {
    const count = Number(((await host.locator('body').innerText()).match(/(\d+) in room/) || [])[1] || 0);
    if (count >= 6) break;
    await host.getByTestId('add-bot').click();
    await host.waitForTimeout(150);
  }
  await host.getByText(/[6-9] in room|[1-9]\d in room/).waitFor({ timeout: 8000 });
  await shot(host, `host-6p-${viewport.name}`);
  await host.getByTestId('start-round').scrollIntoViewIfNeeded();
  await shot(host, `host-6p-start-${viewport.name}`);
  await host.evaluate(() => window.scrollTo(0, 0));
  await inspectLobby(host, `host-6p-${viewport.name}`);

  // Odd One Out now goes vote -> reveal, with no bonus guess.
  await host.getByTestId('start-round').scrollIntoViewIfNeeded();
  await host.getByTestId('start-round').click();
  await host.getByTestId('how-to-card').waitFor({ timeout: 8000 }).catch(() => {});
  if (await host.getByTestId('how-to-card').count()) await host.getByTestId('howto-gotit').click();
  await guest.getByTestId('how-to-card').waitFor({ timeout: 8000 }).catch(() => {});
  if (await guest.getByTestId('how-to-card').count()) await guest.getByTestId('howto-gotit').click();
  const hold = host.getByTestId('hold-reveal');
  await hold.dispatchEvent('pointerdown');
  await hold.dispatchEvent('pointerup');
  await host.getByTestId('card-ready').click();
  const guestHold = guest.getByTestId('hold-reveal');
  await guestHold.waitFor({ timeout: 10000 });
  await guestHold.dispatchEvent('pointerdown');
  await guestHold.dispatchEvent('pointerup');
  await guest.getByTestId('card-ready').click();
  await host.getByTestId('clue-input').waitFor({ timeout: 10000 });
  await host.getByTestId('clue-input').fill('pizza');
  await host.getByTestId('clue-submit').click();
  await guest.getByTestId('clue-input').fill('torta');
  await guest.getByTestId('clue-submit').click();
  await host.getByTestId('odd-real-question').waitFor({ timeout: 15000 });
  await host.locator('[data-testid="vote-player"]:not([disabled])').first().click();
  await host.getByTestId('vote-submit').click();
  await guest.locator('[data-testid="vote-player"]:not([disabled])').first().click();
  await guest.getByTestId('vote-submit').click();
  await host.getByTestId('odd-reveal').waitFor({ timeout: 15000 });
  await shot(host, `odd-reveal-${viewport.name}`);
  if (await host.getByTestId('odd-guess').count()) throw new Error('Bonus guess screen is still present');
  await host.getByTestId('continue').click();
  await host.getByTestId('scoreboard').waitFor({ timeout: 10000 });
  if (viewport.name === '390x844') await shot(host, 'odd-score-no-bonus');

  await hostContext.close();
  await guestContext.close();
}

await browser.close();
const report = { errors, shots: shotN - 30, checks: checks.map((item) => ({ label: item.label, overlaps: item.overlaps, hittable: item.hittable, scroll: item.scroll })) };
console.log(JSON.stringify(report, null, 2));
if (errors.length || shotN - 30 < 10) process.exit(1);
