import { chromium } from 'playwright';

const BASE = process.env.PLAYTEST_URL || 'http://127.0.0.1:4173/';
const errors = [];
const browser = await chromium.launch({ headless: true });

function watch(page, name) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`${name}: ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`${name}: ${err}`));
}

async function hostRoom(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByTestId('nickname').fill('Hosty');
  await page.getByTestId('home-host').click();
  await page.getByTestId('room-code').waitFor({ timeout: 20000 });
  return (await page.getByTestId('room-code').innerText()).trim();
}

// Failure path: missing room should show connecting, then error, never a blank screen.
const fail = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
watch(fail, 'fail');
await fail.goto(BASE, { waitUntil: 'networkidle' });
await fail.getByTestId('join-code').fill('ZZZZ');
await fail.getByTestId('home-join').click();
await fail.getByTestId('join-connecting').waitFor({ timeout: 5000 });
await fail.screenshot({ path: '/opt/cursor/artifacts/22-join-connecting.png' });
await fail.getByTestId('join-error').waitFor({ timeout: 20000 });
const failText = await fail.getByTestId('join-error').innerText();
await fail.screenshot({ path: '/opt/cursor/artifacts/23-join-error.png' });

// Block PeerJS entirely and confirm the guest still gets a visible error.
const blocked = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(blocked, 'blocked');
await blocked.route('**/*peerjs*', (route) => route.abort());
await blocked.goto(BASE, { waitUntil: 'networkidle' });
await blocked.getByTestId('join-code').fill('ABCD');
await blocked.getByTestId('home-join').click();
await blocked.getByTestId('join-connecting').waitFor({ timeout: 5000 });
await blocked.getByTestId('join-error').waitFor({ timeout: 20000 });
const blockedText = await blocked.locator('body').innerText();

// Real joins by code and by link.
const host = await browser.newPage({ viewport: { width: 390, height: 844 } });
const guestCode = await browser.newPage({ viewport: { width: 390, height: 844 } });
const guestLink = await browser.newPage({ viewport: { width: 390, height: 844 } });
watch(host, 'host');
watch(guestCode, 'guestCode');
watch(guestLink, 'guestLink');
const code = await hostRoom(host);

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

const overflow = await fail.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
const report = {
  errors,
  failText,
  blockedHasError: blockedText.includes('Couldn’t join') || blockedText.includes('Could not') || blockedText.includes('No room'),
  codeJoin: await guestCode.getByText('Waiting for the host').count(),
  linkJoin: await guestLink.getByText('Waiting for the host').count(),
  overflow,
};
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (errors.length || overflow || !report.blockedHasError || !report.codeJoin || !report.linkJoin) process.exit(1);
