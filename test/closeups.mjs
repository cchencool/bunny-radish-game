// 特写截图：兔子脸部 / 萝卜细节 / 篮子
import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 900, height: 700 },
});
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await page.click('#btn-start');
await sleep(400);

// 1) 兔子正面特写
await page.evaluate(() => {
  const G = window.__GAME__;
  window.__FREEZE_CAM__ = true;
  G.bunny.group.position.set(0, 0, 4);
  G.bunny.group.rotation.y = 0; // 面向相机
  // 催熟几根萝卜做背景
  G.radishes.slice(0, 6).forEach(r => { r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true; });
});
await page.evaluate(() => {
  const G = window.__GAME__;
  G.camera.position.set(0.6, 1.6, 6.4);
  G.camera.lookAt(0, 1.1, 4);
});
await sleep(300);
await page.screenshot({ path: 'test/closeup-bunny.png' });

// 2) 萝卜特写（成熟发光 + 叶子）
await page.evaluate(() => {
  const G = window.__GAME__;
  const r = G.radishes[8];
  G.camera.position.set(r.data.x + 1.2, 1.4, r.data.z + 1.6);
  G.camera.lookAt(r.data.x, 0.6, r.data.z);
});
await sleep(300);
await page.screenshot({ path: 'test/closeup-radish.png' });

// 3) 篮子
await page.evaluate(() => {
  const G = window.__GAME__;
  const b = { x: 12, y: 0.6, z: 8.6 };
  G.camera.position.set(b.x - 2.2, 1.8, b.z + 2.6);
  G.camera.lookAt(b.x, 0.5, b.z);
});
await sleep(300);
await page.screenshot({ path: 'test/closeup-basket.png' });

// 4) 道具图标特写（兔子挪开，避免相机卡进模型）
await page.evaluate(() => {
  const G = window.__GAME__;
  G.bunny.group.position.set(7, 0, 6);
  G.pickups.clear();
  G.spawnPickup('water', -1.6, 0);
  G.spawnPickup('fert', 0, 0);
  G.spawnPickup('clock', 1.6, 0);
  G.camera.position.set(0, 1.9, 5.2);
  G.camera.lookAt(0, 1.1, 0);
});
await sleep(300);
await page.screenshot({ path: 'test/closeup-pickups.png' });

// 5) 鼹鼠偷萝卜 + 进度条
await page.evaluate(() => {
  const G = window.__GAME__;
  G.radishes.forEach(r => { r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true; });
  G.moles.clear();
  G.moles.spawnMole(G.radishes);
});
let st = 'none';
for (let i = 0; i < 100; i++) {
  await sleep(100);
  st = await page.evaluate(() => (window.__GAME__.moles.moles[0] || {}).state || 'none');
  if (st === 'stealing') break;
}
if (st !== 'stealing') throw new Error('鼹鼠未进入偷取状态: ' + st);
await sleep(400);
await page.evaluate(() => {
  const G = window.__GAME__;
  const m = G.moles.moles[0];
  const p = m.mesh.position;
  G.camera.position.set(p.x + 2.0, 2.0, p.z + 2.4);
  G.camera.lookAt(p.x, 0.8, p.z);
});
await page.screenshot({ path: 'test/closeup-mole.png' });
console.log('mole stealing bar captured');

// 6) 塞子：捡拾并塞住一个洞
await page.evaluate(() => {
  const G = window.__GAME__;
  G.corkDebug.give();
  const b = G.moles.burrows.find(bb => !G.moles.isPlugged(bb.i));
  G.bunny.group.position.set(b.x, 0, b.z + 0.4);
});
await sleep(300);
await page.evaluate(() => {
  const G = window.__GAME__;
  const b = G.moles.burrows.find(bb => G.moles.isPlugged(bb.i)) || G.moles.burrows[0];
  G.bunny.group.position.set(b.x - 2.5, 0, b.z - 2.0); // 挪到洞背后，别挡镜头
  G.camera.position.set(b.x + 2.6, 2.6, b.z + 3.4);
  G.camera.lookAt(b.x, 0.4, b.z);
});
await sleep(300);
await page.screenshot({ path: 'test/closeup-cork.png' });
console.log('cork plugged captured');

await browser.close();
console.log('closeups done');