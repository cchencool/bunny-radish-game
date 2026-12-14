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

// 顶菜走：强制偷取完成，镜头跟鼹鼠
await page.evaluate(() => {
  const G = window.__GAME__;
  window.__FREEZE_CAM__ = true;
  G.radishes.forEach(r => { r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true; });
  G.moles.clear();
  const m = G.moles.spawnMole(G.radishes, G.bunny.group.position);
  G.radishes[0].data.state = 'ripe';
  m.target = G.radishes[0];
  m.state = 'hunting';
  m.mesh.position.set(G.radishes[0].data.x + 0.3, 0, G.radishes[0].data.z);
  G.bunny.group.position.set(G.radishes[0].data.x + 3, 0, G.radishes[0].data.z + 3);
});
await sleep(250);
await page.evaluate(() => { const m = window.__GAME__.moles.moles[0]; m.t = 99; });
await sleep(400);
await page.evaluate(() => {
  const G = window.__GAME__;
  const p = G.moles.moles[0].mesh.position;
  G.camera.position.set(p.x + 2.5, 2.2, p.z + 3.5);
  G.camera.lookAt(p.x, 0.8, p.z);
});
await sleep(150);
await page.screenshot({ path: 'test/mole-carry.png' });
console.log('carry shot');

// 掉落：兔子冲过去截停 → 赃萝卜落地
await page.evaluate(() => {
  const G = window.__GAME__;
  const m = G.moles.moles[0];
  G.bunny.group.position.set(m.mesh.position.x + 0.5, 0, m.mesh.position.z);
});
await sleep(300);
await page.evaluate(() => window.__GAME__.bunny.group.position.set(0, 0, -6));
await sleep(800);
await page.evaluate(() => {
  const G = window.__GAME__;
  const d = G.radishes[0].data;
  G.camera.position.set(d.group.position.x + 2.2, 1.8, d.group.position.z + 3.0);
  G.camera.lookAt(d.group.position.x, 0.5, d.group.position.z);
});
await sleep(150);
await page.screenshot({ path: 'test/mole-drop.png' });
console.log('drop shot, state:', await page.evaluate(() => window.__GAME__.radishes[0].data.state));

await browser.close();