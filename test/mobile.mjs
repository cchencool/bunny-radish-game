import puppeteer from 'puppeteer-core';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  defaultViewport: { width: 390, height: 844, isMobile: true, hasTouch: true },
});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:8788/', { waitUntil: 'networkidle0' });
await page.waitForFunction('window.__GAME__ !== undefined');
await sleep(400);
await page.screenshot({ path: 'test/mobile-menu.png' });
await page.click('#btn-start');
await sleep(400);

// 1) 摇杆待机可见
const vis = await page.evaluate(() => {
  const b = document.getElementById('joystick-base');
  const cs = getComputedStyle(b);
  return {
    display: cs.display, opacity: cs.opacity, idle: b.classList.contains('idle'),
    touchShown: !document.getElementById('touch-controls').classList.contains('hidden'),
    pullShown: !!document.getElementById('btn-pull-touch'),
  };
});
console.log('joystick vis:', JSON.stringify(vis));
if (vis.display !== 'block' || !vis.idle || !vis.touchShown) throw new Error('摇杆待机不可见');

// 1.5) 小地图移动端可见且在视口内
const mm = await page.evaluate(() => {
  const c = document.getElementById('minimap');
  const r = c.getBoundingClientRect();
  const cs = getComputedStyle(c);
  return {
    display: cs.display, w: Math.round(r.width),
    inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
  };
});
if (mm.display !== 'block' || !mm.inView) throw new Error('小地图移动端不可见: ' + JSON.stringify(mm));
console.log('minimap vis:', JSON.stringify(mm));

// 2) 拖拽摇杆：兔子应移动，且页面不滚动
const p0 = await page.evaluate(() => {
  const p = window.__GAME__.bunny.group.position; return { x: p.x, z: p.z };
});
await page.evaluate(() => {
  const zone = document.getElementById('joystick-zone');
  const base = { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true };
  zone.dispatchEvent(new PointerEvent('pointerdown', { ...base, clientX: 100, clientY: 620 }));
  zone.dispatchEvent(new PointerEvent('pointermove', { ...base, clientX: 100, clientY: 540 }));
});
await sleep(600);
await page.screenshot({ path: 'test/mobile-play.png' });
const st = await page.evaluate(() => ({
  scrollY: window.scrollY,
  scrollH: document.documentElement.scrollHeight, innerH: window.innerHeight,
  pos: (() => { const p = window.__GAME__.bunny.group.position; return { x: p.x, z: p.z }; })(),
}));
await page.evaluate(() => {
  const zone = document.getElementById('joystick-zone');
  zone.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: 100, clientY: 540 }));
});
await sleep(200);
const moved = Math.hypot(st.pos.x - p0.x, st.pos.z - p0.z);
console.log('bunny moved:', moved.toFixed(2), 'scrollY:', st.scrollY, 'pageScrollable:', st.scrollH > st.innerH);
if (moved < 0.3) throw new Error('摇杆拖拽未驱动兔子');
if (st.scrollY !== 0 || st.scrollH > st.innerH) throw new Error('页面仍可滚动/被拖拽');
console.log('✅ 移动端摇杆可见可拖、页面不滚动');
await browser.close();