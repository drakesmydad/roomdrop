import { chromium } from 'playwright';
import fs from 'node:fs';

const BASE = 'https://drakesmydad.github.io/roomdrop/';
const ART = '/opt/cursor/artifacts';
fs.mkdirSync(ART, { recursive: true });

async function shot(page, name) {
  await page.screenshot({ path: `${ART}/${name}.png`, fullPage: false });
}
async function howTo(page) {
  await page.getByTestId('how-to-card').waitFor({ timeout: 4000 }).catch(() => {});
  if (await page.getByTestId('how-to-card').count()) await page.getByTestId('howto-gotit').click();
}
async function ink(page, testId) {
  return page.getByTestId(testId).evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 230 || data[i + 1] < 230 || data[i + 2] < 220) count += 1;
    }
    return count;
  });
}

async function run(width, height, prefix) {
  const browser = await chromium.launch({ headless: true });
  const host = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  const guest = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true })).newPage();
  await host.goto(BASE, { waitUntil: 'networkidle' });
  await host.getByTestId('nickname').fill('Host');
  await host.getByTestId('home-host').click();
  await host.getByTestId('lobby-clean').waitFor({ timeout: 25000 });
  await host.getByTestId('host-online').waitFor({ timeout: 15000 });
  const code = (await host.getByTestId('room-code').innerText()).trim();
  await guest.goto(BASE, { waitUntil: 'networkidle' });
  await guest.getByTestId('nickname').fill('Guest');
  await guest.getByTestId('join-code').fill(code);
  await guest.getByTestId('home-join').click();
  await guest.getByTestId('lobby-clean').waitFor({ timeout: 20000 });
  await host.getByTestId('change-game').click();
  await host.getByTestId('game-sketch').click();
  while (await host.getByTestId('need-players').count()) {
    await host.getByTestId('add-bot-start').click();
    await host.waitForTimeout(120);
  }
  await host.getByTestId('start-round').click();
  await howTo(host);
  await howTo(guest);
  await host.getByTestId('sketch-canvas').waitFor({ timeout: 15000 });
  await shot(host, `${prefix}-tools`);

  const canvas = host.getByTestId('sketch-canvas');
  const box = await canvas.boundingBox();
  async function tap(x, y) {
    await canvas.dispatchEvent('pointerdown', { clientX: box.x + x, clientY: box.y + y, pointerId: 1, bubbles: true });
    await canvas.dispatchEvent('pointerup', { clientX: box.x + x, clientY: box.y + y, pointerId: 1, bubbles: true });
  }
  async function line(points) {
    await canvas.dispatchEvent('pointerdown', { clientX: box.x + points[0][0], clientY: box.y + points[0][1], pointerId: 1, bubbles: true });
    for (const [x, y] of points.slice(1)) {
      await canvas.dispatchEvent('pointermove', { clientX: box.x + x, clientY: box.y + y, pointerId: 1, bubbles: true });
    }
    await canvas.dispatchEvent('pointerup', { clientX: box.x + points.at(-1)[0], clientY: box.y + points.at(-1)[1], pointerId: 1, bubbles: true });
  }

  await host.getByTestId('sketch-width-3').click();
  await host.locator('[data-testid="sketch-swatch"][aria-label="#111111"]').click();
  await tap(40, 40);
  await host.getByTestId('sketch-width-6').click();
  await host.locator('[data-testid="sketch-swatch"][aria-label="#ff5a6a"]').click();
  await tap(80, 50);
  await host.getByTestId('sketch-width-11').click();
  await host.locator('[data-testid="sketch-swatch"][aria-label="#3d6bff"]').click();
  await tap(130, 60);
  await host.locator('[data-testid="sketch-swatch"][aria-label="#8a5a32"]').click();
  await line([[30, 110], [90, 140], [160, 120], [220, 160]]);
  await host.getByTestId('sketch-width-3').click();
  await host.locator('[data-testid="sketch-swatch"][aria-label="#2f9e62"]').click();
  await line([[30, 190], [100, 210], [180, 190]]);
  await host.waitForTimeout(200);
  const localInk = await ink(host, 'sketch-canvas');
  await shot(host, `${prefix}-drawer`);
  await host.getByTestId('sketch-submit').click();
  if (await guest.getByTestId('sketch-submit').count()) await guest.getByTestId('sketch-submit').click();

  let receiver = guest;
  for (let i = 0; i < 25; i += 1) {
    if (await guest.getByTestId('sketch-guess-drawing').count()) break;
    if (await host.getByTestId('sketch-guess-drawing').count()) {
      receiver = host;
      break;
    }
    await host.waitForTimeout(250);
  }
  await receiver.getByTestId('sketch-guess-drawing').waitFor({ timeout: 10000 });
  await receiver.waitForTimeout(300);
  const remoteInk = await ink(receiver, 'sketch-guess-drawing');
  await shot(receiver, `${prefix}-receiver`);
  const strokes = await receiver.getByTestId('sketch-guess-drawing').getAttribute('data-strokes');
  await browser.close();
  return { width, height, localInk, remoteInk, strokes, ratio: localInk ? remoteInk / localInk : 0 };
}

const a = await run(390, 844, '135');
const b = await run(375, 667, '137');
console.log(JSON.stringify({ a, b }, null, 2));
if (a.localInk < 50 || b.localInk < 50 || Number(a.strokes) < 5 || Number(b.strokes) < 5 || a.ratio < 0.35 || b.ratio < 0.35) process.exit(1);
