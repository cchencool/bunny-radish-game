import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await sleep(400);
await page.screenshot({ path: 'test/menu-layout.png' });
// 形象按钮已并入配装页（主菜单不再重复）：先开配装页再切形象
await page.click('#btn-outfit-menu');
await sleep(300);
await page.click('#outfit-style [data-style="chibi"]');
const key = await page.evaluate(() => window.__GAME__.getBunnyStyle());
console.log('style after click:', key);
if (key !== 'chibi') throw new Error('形象切换无效');
await sleep(1400); // 等相机推近
await page.screenshot({ path: 'test/menu-preview.png' });
console.log('menu style ok');
await browser.close();
