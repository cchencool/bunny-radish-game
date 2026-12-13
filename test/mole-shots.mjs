import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 1100, height: 760 },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await page.click('#btn-start');
await sleep(300);

// 全熟 + 出一只鼹鼠（偏向玩家附近洞），兔子站中心便于同框小地图
await page.evaluate(() => {
  const G = window.__GAME__;
  window.__FREEZE_CAM__ = true;
  G.radishes.forEach(r => { r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true; });
  G.moles.clear();
  // 出洞偏向 (0,9) 洞；兔子放 (0,-2) 避免撞脸吓跑
  G.moles.spawnMole(G.radishes, { x: 0, z: 9 });
  G.bunny.group.position.set(0, 0, -2);
});

// 镜头1：telegraph 土丘抖动
await sleep(600);
await page.evaluate(() => {
  const G = window.__GAME__;
  const b = G.moles.moles[0].burrow;
  G.camera.position.set(b.x * 0.5, 7.5, b.z * 0.5 + 8);
  G.camera.lookAt(b.x * 0.85, 0, b.z * 0.85);
});
await sleep(150);
await page.screenshot({ path: 'test/mole-telegraph.png' });
console.log('telegraph shot');

// 等标记出现
let seen = false;
for (let i = 0; i < 60 && !seen; i++) {
  await sleep(150);
  seen = await page.evaluate(() => !!window.__GAME__.moles.moles[0]?.marker);
}
console.log('marker seen:', seen);

// 镜头2：红"!"标记 + 小地图同框
await page.evaluate(() => {
  const G = window.__GAME__;
  const m = G.moles.moles[0];
  const t = m.target.data;
  G.camera.position.set(t.x + 2.5, 6.0, t.z + 7.0);
  G.camera.lookAt(t.x, 0.8, t.z);
});
await sleep(200);
await page.screenshot({ path: 'test/mole-marker.png' });
console.log('marker shot');

await browser.close();