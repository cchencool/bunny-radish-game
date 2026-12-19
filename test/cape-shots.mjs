// 红斗篷目检：配装页 360° 多角度截图（经典/Q版大头 + 空手/预设套装）
import puppeteer from 'puppeteer-core';

const URL = 'http://127.0.0.1:8788/';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--window-size=1280,800'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
await page.evaluateOnNewDocument(() => { navigator.getGamepads = () => []; });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(URL, { waitUntil: 'networkidle0', timeout: 20000 });
await page.waitForFunction('window.__GAME__ !== undefined', { timeout: 10000 });
await sleep(600);

// 打开配装页，P1 穿红斗篷
await page.click('#btn-outfit-menu');
await sleep(400);
await page.evaluate(() => {
  const G = window.__GAME__;
  G.outfits[0] = { head: null, hand: null, back: null, clothes: 'cape' };
  G.refreshCostume(0);
});

const ANGLES = [
  ['front', 0], ['side-r', Math.PI / 2], ['back', Math.PI], ['side-l', -Math.PI / 2], ['three-q', Math.PI * 0.75],
];
for (const [name, a] of ANGLES) {
  await page.evaluate(ang => window.__GAME__.setOutfitAngle(ang), a);
  await sleep(500);
  await page.screenshot({ path: `test/cape-${name}.png` });
}
// Q版大头 + 斗篷（头最大的风格，验证不吞头）
await page.evaluate(() => { window.__GAME__.setBunnyStyle('chibi'); });
await sleep(400);
for (const [name, a] of [['front', 0], ['back', Math.PI], ['three-q', Math.PI * 0.75]]) {
  await page.evaluate(ang => window.__GAME__.setOutfitAngle(ang), a);
  await sleep(500);
  await page.screenshot({ path: `test/cape-chibi-${name}.png` });
}
// 完整预设套装（星光法师 = 法师帽+魔法棒+斗篷）
await page.evaluate(() => {
  const G = window.__GAME__;
  G.setBunnyStyle('classic');
  G.outfits[0] = { head: 'wizardhat', hand: 'wand', back: null, clothes: 'cape' };
  G.refreshCostume(0);
});
await sleep(400);
for (const [name, a] of [['front', 0], ['three-q', Math.PI * 0.75]]) {
  await page.evaluate(ang => window.__GAME__.setOutfitAngle(ang), a);
  await sleep(500);
  await page.screenshot({ path: `test/cape-mage-${name}.png` });
}
await browser.close();
if (errors.length) { console.error('页面错误:', errors); process.exit(1); }
console.log('✓ 斗篷截图完成: test/cape-*.png');