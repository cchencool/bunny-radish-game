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

await page.evaluate(() => {
  const G = window.__GAME__;
  window.__FREEZE_CAM__ = true;
  G.setBunnyStyle('ribbon');
  // 一根熟萝卜摆在兔子正前方
  const r = G.radishes[0];
  r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true;
  r.data.x = 0; r.data.z = 5.4;
  r.mesh.position.set(0, 0, 5.4);
  G.bunny.group.position.set(0, 0, 4.3);
  G.bunny.group.rotation.set(0, 0, 0);
  G.camera.position.set(3.4, 1.7, 4.9);
  G.camera.lookAt(0, 0.9, 4.9);
});
await sleep(300);
await page.screenshot({ path: 'test/limbs-idle.png' });

// 按住空格拔萝卜，抓拔取中的揪住姿势
await page.keyboard.down('Space');
await sleep(900);
await page.screenshot({ path: 'test/limbs-pull.png' });
await page.keyboard.up('Space');

// 正面机位（参考照片视角）：验证待机时手臂前下方垂放
await sleep(500); // 等前伸回落
await page.evaluate(() => {
  const G = window.__GAME__;
  G.camera.position.set(1.6, 1.5, 7.5);
  G.camera.lookAt(0, 1.0, 4.3);
});
await sleep(350);
await page.screenshot({ path: 'test/limbs-front.png' });

// 高机位俯视：验证手臂向内收（对应游戏内俯视视角）
await page.evaluate(() => {
  const G = window.__GAME__;
  G.camera.position.set(0, 4.6, 6.6);
  G.camera.lookAt(0, 0.5, 4.3);
});
await sleep(350);
await page.screenshot({ path: 'test/limbs-top.png' });

console.log('limbs captured');
await browser.close();