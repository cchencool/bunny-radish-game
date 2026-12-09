// 复现 D 键问题：单独按 / 组合按 / 点击按钮后按 / 拔萝卜过程中按
import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 1280, height: 800 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await page.click('#btn-start');
await sleep(300);

const sample = () => page.evaluate(() => {
  const p = window.__GAME__.bunny.group.position;
  const r = window.__GAME__.bunny.group.rotation.y;
  const k = window.__GAME__ ? null : null;
  return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), rotY: +r.toFixed(2),
           pulling: window.__GAME__.PULL.active, state: window.__GAME__.GAME.state };
});

console.log('A) 起点:', await sample());
await page.keyboard.down('KeyD'); await sleep(700); await page.keyboard.up('KeyD');
console.log('B) 按D 0.7s 后:', await sample(), '(期望 x 增大, rotY≈1.57)');

await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD'); await sleep(500);
await page.keyboard.up('KeyD'); await page.keyboard.up('KeyW');
console.log('C) W+D 组合后:', await sample());

await page.click('#btn-mute'); await page.click('#btn-mute');
await page.keyboard.down('KeyD'); await sleep(500); await page.keyboard.up('KeyD');
console.log('D) 点过静音按钮后按D:', await sample());

// 制造拔萝卜状态，再按 D
await page.evaluate(() => {
  const G = window.__GAME__;
  const r = G.radishes[0];
  r.data.growth = 1; r.data.state = 'ripe';
  G.bunny.group.position.set(r.data.x + 0.8, 0, r.data.z);
});
await sleep(200);
await page.keyboard.press('Space'); await sleep(100);
console.log('E) 进入拔萝卜:', await sample());
await page.keyboard.down('KeyD'); await sleep(400); await page.keyboard.up('KeyD');
console.log('F) 拔萝卜中按D:', await sample(), '(若 pulling 仍为 true 且 x 不变 => 用户所述"按键冲突")');

await browser.close();