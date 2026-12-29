import { chromium } from 'playwright';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const errors = [];
const browser = await chromium.launch({ headless: true });

async function open(name) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    // Prove rooms work without WebRTC.
    window.RTCPeerConnection = undefined;
  });
  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${name}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${name}: ${err}`));
  return page;
}

const home = await open('home');
await home.goto(BASE, { waitUntil: 'networkidle' });
const avatarCount = await home.locator('.avatar-pick').count();
const hasCat = await home.getByRole('button', { name: '🐱' }).count();
const homeOverflow = await home.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

const host = await open('host');
const guestCode = await open('guest-code');
const guestLink = await open('guest-link');

await host.goto(BASE, { waitUntil: 'networkidle' });
await host.getByTestId('nickname').fill('Hosty');
await host.getByRole('button', { name: '🐱' }).click();
await host.getByTestId('home-host').click();
await host.getByTestId('room-code').waitFor({ timeout: 20000 });
const code = (await host.getByTestId('room-code').innerText()).trim();
await host.getByTestId('host-online').waitFor();

await guestCode.goto(BASE, { waitUntil: 'networkidle' });
await guestCode.getByTestId('nickname').fill('Codey');
await guestCode.getByTestId('join-code').fill(code);
await guestCode.getByTestId('home-join').click();
await guestCode.getByText('Codey').waitFor({ timeout: 20000 });

await guestLink.goto(`${BASE}?room=${code}`, { waitUntil: 'networkidle' });
await guestLink.getByTestId('nickname').fill('Linky');
await guestLink.getByTestId('home-join').click();
await guestLink.getByText('Linky').waitFor({ timeout: 20000 });
await host.getByText('Codey').waitFor({ timeout: 10000 });
await host.getByText('Linky').waitFor({ timeout: 10000 });

await host.getByTestId('change-game').click();
await host.getByTestId('game-hot').click();
await host.getByTestId('start-round').click();
for (const page of [host, guestCode, guestLink]) {
  await page.getByTestId('vote-player').first().waitFor({ timeout: 10000 }).catch(() => {});
  if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
}

await host.locator('[data-testid="vote-player"]:not([disabled])').first().click();
await host.getByTestId('vote-submit').click();
await guestCode.locator('[data-testid="vote-player"]:not([disabled])').first().click();
await guestCode.getByTestId('vote-submit').click();
await guestLink.locator('[data-testid="vote-player"]:not([disabled])').first().click();
await guestLink.getByTestId('vote-submit').click();
await host.getByTestId('hot-reveal').waitFor({ timeout: 15000 });

const wrong = await open('wrong');
await wrong.goto(BASE, { waitUntil: 'networkidle' });
await wrong.getByTestId('join-code').fill('ZZZZ');
await wrong.getByTestId('home-join').click();
await wrong.getByTestId('join-connecting').waitFor({ timeout: 5000 });
await wrong.getByTestId('join-error').waitFor({ timeout: 20000 });
const wrongText = await wrong.getByTestId('join-error').innerText();

const report = {
  errors,
  code,
  avatarCount,
  hasCat,
  homeOverflow,
  hotReveal: await host.getByTestId('hot-reveal').count(),
  wrongText,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || homeOverflow || avatarCount < 24 || !hasCat || !report.hotReveal || !wrongText.includes('No room')) process.exit(1);
