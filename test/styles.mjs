import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 900, height: 700 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await page.click('#btn-start');
await sleep(300);
await page.evaluate(() => { window.__FREEZE_CAM__ = true; });

for (const key of ['classic', 'chibi', 'overall', 'ribbon', 'scarf']) {
  await page.evaluate(k => {
    const G = window.__GAME__;
    G.setBunnyStyle(k);
    G.bunny.group.position.set(0, 0, 4);
    G.bunny.group.rotation.set(0, 0, 0);
    G.camera.position.set(1.1, 1.8, 7.2);
    G.camera.lookAt(0, 1.15, 4);
  }, key);
  await sleep(450);
  await page.screenshot({ path: `test/style-${key}.png` });
  console.log('captured', key);
}
await browser.close();
console.log('styles done');