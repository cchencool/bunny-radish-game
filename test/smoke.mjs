// 无头浏览器冒烟测试：加载页面 → 开始游戏 → 模拟移动/拔萝卜 → 校验得分与截图
import puppeteer from 'puppeteer-core';

const URL = 'http://127.0.0.1:8788/';
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--window-size=1280,800'],
  defaultViewport: { width: 1280, height: 800 },
});

const errors = [];
try {
  const page = await browser.newPage();
  // 默认屏蔽真实系统手柄，避免本机已连接的 Joy-Con/Pro 摇杆状态干扰前段键鼠测试；手柄用例会自行 stub
  await page.evaluateOnNewDocument(() => { navigator.getGamepads = () => []; });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  console.log('1) 加载页面…');
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 20000 });
  await page.waitForFunction('window.__GAME__ !== undefined', { timeout: 10000 });
  console.log('   ✓ 游戏初始化完成, WebGL renderer:', await page.evaluate(() => !!document.querySelector('canvas')));

  console.log('2) 截图主菜单…');
  await sleep(800);
  await page.screenshot({ path: 'test/menu.png' });

  console.log('2.5) 难度选择 UI…');
  await page.click('.diff-btn[data-diff="hard"]');
  let desc = await page.$eval('#diff-desc', el => el.textContent);
  if (!desc.includes('60')) throw new Error('困难难度描述未更新: ' + desc);
  let activeDiff = await page.$eval('.diff-btn.active', el => el.dataset.diff);
  if (activeDiff !== 'hard') throw new Error('难度按钮未激活');
  await page.click('.diff-btn[data-diff="normal"]');
  activeDiff = await page.$eval('.diff-btn.active', el => el.dataset.diff);
  if (activeDiff !== 'normal') throw new Error('难度切换失败');
  // 拔萝卜方式切换
  await page.click('.mode-btn[data-mode="hold"]');
  desc = await page.$eval('#mode-desc', el => el.textContent);
  if (!desc.includes('按住')) throw new Error('长按模式描述未更新: ' + desc);
  await page.click('.mode-btn[data-mode="mash"]');
  console.log('   ✓ 难度切换正常，拔萝卜方式切换正常');

  console.log('3) 点击开始…');
  await page.click('#btn-start');
  await sleep(500);
  let state = await page.evaluate(() => window.__GAME__.GAME.state);
  if (state !== 'playing') throw new Error('游戏未进入 playing 状态: ' + state);
  console.log('   ✓ 进入游戏');

  console.log('4) 模拟移动（按住 D 键 0.6s）…');
  const posBefore = await page.evaluate(() => ({ ...window.__GAME__.bunny.group.position }));
  await page.keyboard.down('KeyD');
  await sleep(600);
  await page.keyboard.up('KeyD');
  const posAfter = await page.evaluate(() => ({ ...window.__GAME__.bunny.group.position }));
  const moved = Math.hypot(posAfter.x - posBefore.x, posAfter.z - posBefore.z);
  if (moved < 0.5) throw new Error('兔子没有移动, 位移=' + moved);
  console.log(`   ✓ 兔子移动了 ${moved.toFixed(2)} 米`);

  console.log('4.5) 防穿模：兔子不应穿过萝卜土堆…');
  const col = await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes.find(r => r.data.x > 0 && r.data.z > 0) || G.radishes[0];
    window.__col = { x: r.data.x, z: r.data.z };
    G.bunny.group.position.set(r.data.x - 1.8, 0, r.data.z);
    return window.__col;
  });
  await page.keyboard.down('KeyD'); // 朝萝卜方向移动
  let minDist = 999;
  for (let i = 0; i < 14; i++) {
    await sleep(60);
    const d = await page.evaluate(() => {
      const p = window.__GAME__.bunny.group.position;
      return Math.hypot(p.x - window.__col.x, p.z - window.__col.z);
    });
    minDist = Math.min(minDist, d);
  }
  await page.keyboard.up('KeyD');
  // 成熟萝卜碰撞半径约 0.45~0.75*scale，允许少量重叠容差
  if (minDist < 0.35) throw new Error(`兔子穿过了萝卜土堆! 最近距离=${minDist.toFixed(2)}`);
  console.log(`   ✓ 兔子被土堆挡住，最近距离 ${minDist.toFixed(2)} 米`);

  console.log('5) 强制一根萝卜成熟， teleport 到旁边并连按空格拔萝卜…');
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes.find(r => r.data.state === 'ripe') || G.radishes[0];
    r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true;
    G.bunny.group.position.set(r.data.x + 0.8, 0, r.data.z);
    window.__target = r.data.type.name;
  });
  await sleep(200);
  // 第一下开始拔，后续连按直到成功
  for (let i = 0; i < 40; i++) {
    const pulling = await page.evaluate(() => window.__GAME__.PULL.active);
    if (!pulling) await page.keyboard.press('Space');
    else await page.keyboard.press('Space');
    await sleep(60);
    const done = await page.evaluate(() => window.__GAME__.GAME.radishCount > 0);
    if (done) break;
  }
  const result = await page.evaluate(() => ({
    score: window.__GAME__.GAME.score,
    count: window.__GAME__.GAME.radishCount,
    combo: window.__GAME__.GAME.maxCombo,
    target: window.__target,
  }));
  if (result.count < 1) throw new Error('拔萝卜失败，得分为 ' + result.score);
  console.log(`   ✓ 成功拔起 [${result.target}]，得分=${result.score}，萝卜数=${result.count}`);

  const fxN = await page.evaluate(() => window.__GAME__.fx.count());
  if (fxN <= 0) throw new Error('拔萝卜后粒子未发射 (fx.count=' + fxN + ')');
  console.log(`   ✓ 粒子系统发射 ${fxN} 个 sprite`);

  console.log('5.5) 拔起动画：萝卜应飞起缩小，而非以原大小留在坑里…');
  let maxY = 0;
  for (let i = 0; i < 8; i++) {
    await sleep(90);
    const y = await page.evaluate(() => {
      const r = window.__GAME__.radishes.find(r => r.data.state === 'pulled');
      return r ? r.data.plant.position.y : -1;
    });
    if (y > maxY) maxY = y;
    if (maxY > 0.8) break;
  }
  if (maxY <= 0.8) throw new Error(`拔起的萝卜没有飞起（疑似穿回坑里）: 最大高度=${maxY.toFixed(2)}`);
  console.log(`   ✓ 萝卜飞起至高度 ${maxY.toFixed(2)} 并缩小消失`);

  console.log('6) 截图游戏画面…');
  await sleep(400);
  await page.screenshot({ path: 'test/gameplay.png' });

  console.log('6.5) 拔萝卜中按移动键应取消拔萝卜并立即移动…');
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes.find(r => r.data.state === 'ripe') || G.radishes[0];
    r.data.growth = 1; r.data.state = 'ripe';
    G.bunny.group.position.set(r.data.x + 0.8, 0, r.data.z);
    G.GAME.radishCount = 0;
  });
  await sleep(150);
  await page.keyboard.press('Space');
  await sleep(120);
  let pulling = await page.evaluate(() => window.__GAME__.PULL.active);
  if (!pulling) throw new Error('未能进入拔萝卜状态');
  const xBefore = await page.evaluate(() => window.__GAME__.bunny.group.position.x);
  await page.keyboard.down('KeyD');
  await sleep(350);
  await page.keyboard.up('KeyD');
  const after = await page.evaluate(() => ({
    pulling: window.__GAME__.PULL.active,
    x: window.__GAME__.bunny.group.position.x,
  }));
  if (after.pulling) throw new Error('拔萝卜中按 D 未取消拔萝卜（用户反馈的按键冲突）');
  if (after.x <= xBefore + 0.3) throw new Error('取消拔萝卜后未按 D 移动');
  console.log('   ✓ 拔萝卜中按 D 立即取消并右移', (after.x - xBefore).toFixed(2), '米');

  console.log('6.6) 长按蓄力模式…');
  await page.evaluate(() => window.__GAME__.setPullMode('hold'));
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes.find(r => r.data.typeKey === 'red') || G.radishes[0];
    r.data.growth = 1; r.data.state = 'ripe'; r.data.mark.visible = true;
    G.bunny.group.position.set(r.data.x + 0.8, 0, r.data.z);
    G.GAME.radishCount = 0;
  });
  await sleep(150);
  await page.keyboard.press('Space'); // 开始拔
  await sleep(120);
  pulling = await page.evaluate(() => window.__GAME__.PULL.active);
  if (!pulling) throw new Error('长按模式未能进入拔萝卜状态');
  // 按住 → 进度上涨（断言增量，红萝卜 holdTime≈2.4s）
  const progBefore = await page.evaluate(() => window.__GAME__.PULL.progress);
  await page.keyboard.down('Space');
  await sleep(500);
  const progHeld = await page.evaluate(() => window.__GAME__.PULL.progress);
  if (progHeld - progBefore < 0.1) throw new Error(`长按时进度上涨不足: ${progBefore} → ${progHeld}`);
  // 松手 → 进度回落
  await page.keyboard.up('Space');
  await sleep(500);
  const progReleased = await page.evaluate(() => window.__GAME__.PULL.progress);
  if (progReleased >= progHeld) throw new Error('松手后进度未回落');
  // 再次按住直到拔起
  await page.keyboard.down('Space');
  let holdOk = false;
  for (let i = 0; i < 80; i++) {
    await sleep(100);
    holdOk = await page.evaluate(() => window.__GAME__.GAME.radishCount > 0);
    if (holdOk) break;
  }
  await page.keyboard.up('Space');
  if (!holdOk) throw new Error('长按模式最终未能拔起萝卜');
  await page.evaluate(() => window.__GAME__.setPullMode('mash'));
  console.log('   ✓ 长按上涨/松手回落/蓄力拔起 全部正常');

  console.log('7) 测试暂停/恢复…');
  await page.keyboard.press('KeyP');
  await sleep(200);
  state = await page.evaluate(() => window.__GAME__.GAME.state);
  if (state !== 'paused') throw new Error('暂停失败: ' + state);
  await page.keyboard.press('KeyP');
  await sleep(200);
  state = await page.evaluate(() => window.__GAME__.GAME.state);
  if (state !== 'playing') throw new Error('恢复失败: ' + state);
  console.log('   ✓ 暂停/恢复正常');

  console.log('8) 测试游戏结束流程…');
  await page.evaluate(() => { window.__GAME__.GAME.timeLeft = 0.05; });
  await sleep(600);
  state = await page.evaluate(() => window.__GAME__.GAME.state);
  if (state !== 'over') throw new Error('未进入 over 状态: ' + state);
  const overVisible = await page.evaluate(() => !document.getElementById('screen-over').classList.contains('hidden'));
  if (!overVisible) throw new Error('结束界面未显示');
  const starN = await page.$$eval('#over-stars span', els => els.length);
  if (starN !== 3) throw new Error('结算星星节点数量错误: ' + starN);
  await page.screenshot({ path: 'test/gameover.png' });
  console.log('   ✓ 结束界面正常');

  console.log('9) 再来一局…');
  await page.click('#btn-retry');
  await sleep(300);
  state = await page.evaluate(() => window.__GAME__.GAME.state);
  if (state !== 'playing') throw new Error('重开失败: ' + state);
  console.log('   ✓ 重开正常');

  console.log('9.5) 赛璐璐描边网格存在…');
  const outlineCount = await page.evaluate(() => {
    let n = 0;
    window.__GAME__.scene.traverse(o => {
      if (o.isMesh && o.material && o.material.side === window.__GAME__.THREE.BackSide) n++;
    });
    return n;
  });
  if (outlineCount < 50) throw new Error('描边网格数量过低: ' + outlineCount);
  console.log(`   ✓ 场景含 ${outlineCount} 个反向壳描边网格`);

  console.log('9.6) 鼹鼠从洞拔出并带进度条偷取…');
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.radishes.forEach(r => { r.data.growth = 1; r.data.state = 'ripe'; });
    G.moles.clear();
    G.moles.spawnMole(G.radishes);
    // 瞬移到熟萝卜旁，消除寻路距离方差（telegraph 不影响 mesh 定位）
    const m = G.moles.moles[0];
    m.mesh.position.set(G.radishes[0].data.x + 1.2, 0, G.radishes[0].data.z);
  });
  let mst = 'none';
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    mst = await page.evaluate(() => (window.__GAME__.moles.moles[0] || {}).state || 'none');
    if (mst === 'stealing') break;
  }
  if (mst !== 'stealing') throw new Error('鼹鼠未进入偷取状态: ' + mst);
  const barOk = await page.evaluate(() => {
    const m = window.__GAME__.moles.moles[0];
    return !!m.bar && m.pullTime > 0;
  });
  if (!barOk) throw new Error('偷取进度条未生成或时长为 0');
  console.log('   ✓ 鼹鼠从地洞钻出，偷取进度条正常');
  await page.evaluate(() => window.__GAME__.moles.clear());

  console.log('9.7) 塞子堵洞机制…');
  await page.evaluate(() => {
    const G = window.__GAME__;
    const p = G.bunny.group.position;
    G.corkDebug.spawn(p.x + 0.3, p.z + 0.3);
  });
  await sleep(600); // swiftshader 慢渲染下等几帧，避免偶发失败
  const cs = await page.evaluate(() => window.__GAME__.corkDebug.state());
  if (!cs.carried) throw new Error('塞子捡拾失败');
  console.log('   ✓ 捡到塞子，HUD 徽章点亮');
  for (let n = 0; n < 6; n++) {
    const moved = await page.evaluate(() => {
      const G = window.__GAME__;
      if (!G.corkDebug.state().carried) G.corkDebug.give();
      const b = G.moles.burrows.find(bb => !G.moles.isPlugged(bb.i));
      if (!b) return false;
      G.bunny.group.position.set(b.x, 0, b.z + 0.5);
      return true;
    });
    if (!moved) break;
    await sleep(160);
  }
  await sleep(1000);
  const cs2 = await page.evaluate(() => window.__GAME__.corkDebug.state());
  if (cs2.open < 2) throw new Error('塞子不变量破坏: open=' + cs2.open);
  if (cs2.plugged > 4) throw new Error('塞子数超限: ' + cs2.plugged);
  if (!cs2.ground && !cs2.flying) throw new Error('被推走的塞子未回到场地');
  console.log(`   ✓ 堵洞与推出不变量正常（open=${cs2.open}, plugged=${cs2.plugged}）`);

  console.log('9.8) 时钟 +8s 续航…');
  await page.evaluate(() => window.__GAME__.pickups.clear());
  const t0 = await page.evaluate(() => window.__GAME__.GAME.timeLeft);
  await page.evaluate(() => {
    const p = window.__GAME__.bunny.group.position;
    window.__GAME__.spawnPickup('clock', p.x, p.z);
  });
  await sleep(300);
  const t1 = await page.evaluate(() => window.__GAME__.GAME.timeLeft);
  if (t1 < t0 + 7) throw new Error(`时钟未加时间: ${t0} -> ${t1}`);
  console.log('   ✓ 时钟 +8s 生效');

  console.log('9.9) 鼹鼠威胁重构：密度/小地图/橡皮筋/预告/标记/保底钟/追夺…');
  // ④ 密度 18
  const nRad = await page.evaluate(() => window.__GAME__.radishes.length);
  if (nRad !== 18) throw new Error(`萝卜数 ${nRad} ≠ 18`);
  // ③ 小地图存在且 playing 可见
  const mmOk = await page.evaluate(() => {
    const c = document.getElementById('minimap');
    return !!c && !document.getElementById('hud').classList.contains('hidden');
  });
  if (!mmOk) throw new Error('小地图未显示');
  // ⑥ 橡皮筋回时
  const tb = await page.evaluate(() => {
    const G = window.__GAME__;
    G.GAME.timeLeft = 60; const hi = G.debugTimeBonus();
    G.GAME.timeLeft = 5; const lo = G.debugTimeBonus();
    G.GAME.timeLeft = 60;
    return { hi, lo };
  });
  if (!(tb.lo > tb.hi)) throw new Error('回时未按紧迫度放大');
  console.log(`   ✓ 密度18 / 小地图 / 橡皮筋回时(残局${tb.lo.toFixed(1)}s vs 满时${tb.hi}s)`);

  // ① telegraph + ② 目标标记
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    G.radishes.forEach(r => { r.data.state = 'ripe'; r.data.mark.visible = true; });
    G.moles.spawnMole(G.radishes, { x: 0, z: 0 });
  });
  const st0 = await page.evaluate(() => window.__GAME__.moles.moles[0].state);
  if (st0 !== 'telegraph') throw new Error('出洞无 telegraph: ' + st0);
  let markerSeen = false;
  for (let i = 0; i < 30 && !markerSeen; i++) {
    await sleep(150);
    markerSeen = await page.evaluate(() => {
      const m = window.__GAME__.moles.moles[0];
      return !!m && !!m.marker;
    });
  }
  if (!markerSeen) throw new Error('目标红"!"标记未出现');
  console.log('   ✓ 出洞预告 telegraph + 红"!"目标标记');

  // ⑦ 残局保底时钟
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.resetRescue();
    G.GAME.timeLeft = 14.9; // 直接跨阈，下一帧触发
  });
  await sleep(400);
  const hasClock = await page.evaluate(() => window.__GAME__.pickups.list.some(p => p.kind === 'clock'));
  if (!hasClock) throw new Error('15s 阈值未刷保底时钟');
  console.log('   ✓ 残局保底时钟触发');

  // ⑤ 追夺截停：fleeing 带赃鼹鼠被碰 → 赃萝卜掉在地上，拾起=直接拔出
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    G.pickups.clear();
    G.moles.spawnMole(G.radishes, G.bunny.group.position);
    const m = G.moles.moles[0];
    m.state = 'fleeing'; m.t = 0;
    m.carry = G.radishes[0].data;
    G.radishes[0].data.state = 'stolen';
    G.bunny.group.position.set(m.mesh.position.x + 0.5, 0, m.mesh.position.z);
  });
  await sleep(300); // 第一帧碰撞→scared
  await page.evaluate(() => window.__GAME__.bunny.group.position.set(0, 0, -6)); // 移开，避免落地即被拾
  await sleep(700); // scared 0.7s 结束 → 掉落
  const drop = await page.evaluate(() => {
    const G = window.__GAME__;
    const d = G.radishes[0].data;
    return { state: d.state, vis: d.plant.visible, gy: d.group.position.y, score: G.GAME.score };
  });
  if (drop.state !== 'dropped' || !drop.vis || drop.gy > 0.2) {
    throw new Error(`赃萝卜未掉在地上: ${JSON.stringify(drop)}`);
  }
  await page.evaluate(() => {
    const G = window.__GAME__;
    const d = G.radishes[0].data;
    G.bunny.group.position.set(d.group.position.x, 0, d.group.position.z);
  });
  await sleep(500);
  const pick = await page.evaluate(() => {
    const G = window.__GAME__;
    const d = G.radishes[0].data;
    return { state: d.state, score: G.GAME.score, expect: d.type.score };
  });
  if (pick.state !== 'pulled') throw new Error(`拾起掉落未触发直接拔出: ${JSON.stringify(pick)}`);
  if (pick.score < drop.score + pick.expect - 1) throw new Error(`拾起掉落未加分: ${JSON.stringify(pick)}`);
  console.log(`   ✓ 追夺掉落地面 + 拾起按直接拔出(+${pick.expect})`);

  // ⑧ 顶菜走：偷取完成后萝卜吸附鼹鼠头顶（group 被抬离地面）
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    G.moles.spawnMole(G.radishes, G.bunny.group.position);
    const m = G.moles.moles[0];
    G.radishes[0].data.state = 'ripe';
    m.target = G.radishes[0];
    m.state = 'hunting';
    m.mesh.position.set(G.radishes[0].data.x + 0.3, 0, G.radishes[0].data.z);
  });
  await sleep(250); // 进入 stealing
  await page.evaluate(() => { const m = window.__GAME__.moles.moles[0]; m.t = 99; });
  await sleep(250); // 偷取完成 → fleeing 顶载
  const carry = await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    const d = G.radishes[0].data;
    return { state: m.state, gy: d.group.position.y, carry: !!m.carry, vis: d.plant.visible };
  });
  if (carry.state !== 'fleeing' || !carry.carry || carry.gy < 0.5 || !carry.vis) {
    throw new Error(`鼹鼠未顶菜走: ${JSON.stringify(carry)}`);
  }
  console.log('   ✓ 鼹鼠顶赃走');
  await page.evaluate(() => window.__GAME__.moles.clear());

  // ⑨ 回洞避塞：原洞被塞 → fleeTo 改选 open 洞
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    const m = G.moles.spawnMole(G.radishes, G.bunny.group.position);
    m.state = 'fleeing'; m.t = 0;
    G.moles.setPlugged(m.burrow.i, true);
  });
  await sleep(300);
  const ret = await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    return { flee: m.fleeTo ? m.fleeTo.i : -1, orig: m.burrow.i, open: G.moles.isPlugged(m.fleeTo.i) === false };
  });
  if (ret.flee === ret.orig || !ret.open) throw new Error(`逃跑回洞未避开塞住洞: ${JSON.stringify(ret)}`);
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.setPlugged(G.moles.moles[0].burrow.i, false);
  });
  console.log('   ✓ 逃跑回洞避开塞住洞');

  // ⑩ 偷取中吓跑：萝卜留在地里(ripe)、鼹鼠空手逃、+5 分，不掉落
  const s10 = await page.evaluate(() => window.__GAME__.GAME.score);
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    const m = G.moles.spawnMole(G.radishes, G.bunny.group.position);
    G.radishes[1].data.state = 'ripe';
    m.target = G.radishes[1];
    m.state = 'hunting';
    m.mesh.position.set(G.radishes[1].data.x + 0.3, 0, G.radishes[1].data.z);
  });
  await sleep(250); // 进入 stealing（拔取未完成）
  await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    G.bunny.group.position.set(m.mesh.position.x + 0.5, 0, m.mesh.position.z);
  });
  await sleep(1100); // scared 0.7s → 空手逃
  const mid = await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    const d = G.radishes[1].data;
    return { ms: m.state, rs: d.state, score: G.GAME.score };
  });
  if (mid.rs !== 'ripe') throw new Error(`偷取中吓跑萝卜不应离地: ${JSON.stringify(mid)}`);
  if (mid.ms !== 'fleeing') throw new Error(`偷取中吓跑后鼹鼠应逃跑: ${JSON.stringify(mid)}`);
  if (mid.score < s10 + 5) throw new Error(`抓现行应 +5: ${JSON.stringify(mid)}`);
  console.log('   ✓ 偷取中吓跑：萝卜留地 + 空手逃 + 5 分');

  // ⑪ 软碰撞：逃跑直线穿过萝卜时会被绕开，不穿模
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    const m = G.moles.spawnMole(G.radishes, G.bunny.group.position);
    const r0 = G.radishes[0].data;
    r0.state = 'ripe'; r0.plant.visible = true; // 排除前段 pulled 残留
    m.state = 'fleeing'; m.t = 0;
    m.mesh.position.set(r0.x, 0, r0.z - 1.5);
    m.fleeTo = { x: r0.x, z: r0.z + 6 }; // 穿心直线路径
  });
  let minD = 99;
  for (let i = 0; i < 12; i++) {
    await sleep(80);
    const d = await page.evaluate(() => {
      const G = window.__GAME__;
      const m = G.moles.moles[0];
      if (!m) return 99;
      const r0 = G.radishes[0].data;
      return Math.hypot(m.mesh.position.x - r0.x, m.mesh.position.z - r0.z);
    });
    if (d < minD) minD = d;
  }
  if (minD < 0.5) throw new Error(`鼹鼠穿模萝卜: 最近距离 ${minD.toFixed(2)}`);
  await page.evaluate(() => window.__GAME__.moles.clear());
  console.log(`   ✓ 鼹鼠绕开萝卜不穿模(最近 ${minD.toFixed(2)})`);

  // 9.10) 偷取竞态：兔子先拔鼹鼠正在偷的萝卜 → 鼹鼠应放弃空手逃，不扣分、不扛赃回洞
  const base10 = await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    const d = G.radishes[2].data;
    d.state = 'ripe'; d.growth = 1; d.plant.visible = true;
    d.group.position.set(d.x, 0, d.z);
    const m = G.moles.spawnMole(G.radishes, { x: d.x, z: d.z });
    if (!m) return null;
    m.target = G.radishes[2];
    m.state = 'stealing'; m.t = 0;
    m.pullTime = 3; // 偷取时长放宽，排除"鼹鼠先完成"方差，专测竞态
    m.mesh.position.set(d.x + 0.3, 0, d.z);
    // 兔子站萝卜另一侧：距萝卜 1.5（<1.8 可开拔）、距鼹鼠 1.8（>1.1 不会被碰触吓跑）
    G.bunny.group.position.set(d.x - 1.5, 0, d.z);
    return { score: G.GAME.score };
  });
  if (!base10) throw new Error('竞态测试鼹鼠生成失败');
  await page.evaluate(() => window.__GAME__.onPress(0)); // 兔子开始拔（萝卜 → pulling）
  await sleep(300);
  const contest10 = await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    return { ms: m ? m.state : 'gone', carry: !!(m && m.carry), rs: G.radishes[2].data.state };
  });
  if (contest10.ms === 'stealing') throw new Error('竞态：兔子已开拔，鼹鼠不应继续偷取');
  if (contest10.carry) throw new Error('竞态：鼹鼠不应携带赃物');
  if (contest10.rs !== 'pulling') throw new Error(`竞态：萝卜应为 pulling 态, 实际 ${contest10.rs}`);
  let pulled10 = false;
  for (let i = 0; i < 160 && !pulled10; i++) {
    const s = await page.evaluate(() => {
      const G = window.__GAME__;
      const d = G.radishes[2].data;
      if (d.state === 'pulled') return 'pulled';
      G.onPress(0); // pulling 中=连按加速；失败回 ripe 则自动重新开拔
      return d.state;
    });
    pulled10 = s === 'pulled';
    await sleep(60);
  }
  const final10 = await page.evaluate(() => {
    const G = window.__GAME__;
    const m = G.moles.moles[0];
    return { rs: G.radishes[2].data.state, score: G.GAME.score, carry: !!(m && m.carry) };
  });
  if (!pulled10 || final10.rs !== 'pulled') throw new Error(`竞态：萝卜应由兔子拔出(pulled), 实际 ${final10.rs}`);
  if (final10.carry) throw new Error('竞态：鼹鼠不应扛着已拔走的萝卜');
  if (final10.score < base10.score) throw new Error(`竞态：不应扣分, ${base10.score} -> ${final10.score}`);
  await page.evaluate(() => window.__GAME__.moles.clear());
  console.log('   ✓ 兔子先拔：鼹鼠放弃空手逃，不扣分、不扛赃回洞');

  // ⑫ 2P 模式：协作双兔 / P2 独立移动拔取 / 对战双分 HUD / 配色区分
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  await page.click('.p-btn[data-p="coop"]');
  await sleep(120);
  await page.click('#btn-start');
  await sleep(250);
  const n2 = await page.evaluate(() => window.__GAME__.players.length);
  if (n2 !== 2) throw new Error(`协作模式应 2 名玩家: ${n2}`);
  const p2posBefore = await page.evaluate(() => {
    const G = window.__GAME__;
    return { a: G.players[0].bunny.group.position.x, b: G.players[1].bunny.group.position.x };
  });
  await page.keyboard.down('ArrowLeft');
  await sleep(400);
  await page.keyboard.up('ArrowLeft');
  const p2posAfter = await page.evaluate(() => {
    const G = window.__GAME__;
    return { a: G.players[0].bunny.group.position.x, b: G.players[1].bunny.group.position.x };
  });
  if (Math.abs(p2posAfter.b - p2posBefore.b) < 0.3) throw new Error(`P2 方向键移动无效: ${JSON.stringify(p2posAfter)}`);
  if (Math.abs(p2posAfter.a - p2posBefore.a) > 0.05) throw new Error(`双人模式方向键不应移动 P1: ${JSON.stringify(p2posAfter)}`);
  // P2 用 Enter 独立拔取
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[0];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[1].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
    G.onPress(1);
  });
  await sleep(150);
  const pull2 = await page.evaluate(() => {
    const G = window.__GAME__;
    return { act: G.players[1].pull.active, p1: G.players[0].pull.active };
  });
  if (!pull2.act) throw new Error('P2 Enter 应开始拔取');
  if (pull2.p1) throw new Error('P2 拔取不应激活 P1 拔取状态');
  // 对战：双分 HUD
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  await page.click('.p-btn[data-p="vs"]');
  await sleep(120);
  await page.click('#btn-start');
  await sleep(250);
  const hud2 = await page.evaluate(() => !document.getElementById('hud-score2-wrap').hidden);
  if (!hud2) throw new Error('对战模式应显示 P2 分数');
  // 配色区分
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  await page.click('.p-btn[data-p="coop"]');
  await sleep(120);
  // 配色已并入配装页：打开配装、切到 P2、选奶茶色
  await page.click('#btn-outfit-menu');
  await sleep(150);
  await page.click('#outfit-players .outfit-ptab:nth-child(2)');
  await sleep(100);
  await page.click('#outfit-tint .tint-btn[data-tint="2"]');
  await sleep(100);
  const tint = await page.evaluate(() => window.__GAME__.players[1].tint);
  if (tint !== 0xe8c9a0) throw new Error(`P2 配色未生效: ${tint}`);
  await page.click('#btn-outfit-close');
  await sleep(100);
  console.log('   ✓ 2P：协作双兔 / P2 独立移动拔取 / 对战双分 HUD / 配装页配色区分');

  // ⑬ 装备格：空槽拾取 / 满槽拒捡 / 丢弃后再捡 / 磁铁吸附
  await page.click('#btn-start');
  await sleep(250);
  await page.evaluate(() => {
    const G = window.__GAME__;
    const p = G.players[0].bunny.group.position;
    G.spawnPickup('shovel', p.x, p.z);
  });
  await sleep(250);
  let slots = await page.evaluate(() => window.__GAME__.players[0].slots.map(s => s && s.key));
  if (slots[0] !== 'shovel') throw new Error(`铁锹未入格: ${JSON.stringify(slots)}`);
  await page.evaluate(() => {
    const G = window.__GAME__;
    const p = G.players[0].bunny.group.position;
    G.spawnPickup('shoes', p.x + 0.3, p.z);
  });
  await sleep(250);
  slots = await page.evaluate(() => window.__GAME__.players[0].slots.map(s => s && s.key));
  if (slots[1] !== 'shoes') throw new Error(`跳跳鞋未入格: ${JSON.stringify(slots)}`);
  // 装备格倒计时必须逐帧对齐实际剩余时间（不再因 0.2s 节流提前跳字/提前消失）
  await page.evaluate(() => { window.__GAME__.players[0].slots[0].t = 1.02; });
  await sleep(70);
  const slotTimerText = await page.$eval('#slot-0-0', el => el.textContent);
  if (!slotTimerText.includes('1')) throw new Error(`装备格倒计时未及时刷新: ${slotTimerText}`);
  await page.evaluate(() => { window.__GAME__.players[0].slots[0].t = 10; });
  // 满槽：新道具留在地上不捡（空场补刷可能额外刷一个随机道具，只断言磁铁在地）
  await page.evaluate(() => {
    const G = window.__GAME__;
    const p = G.players[0].bunny.group.position;
    G.spawnPickup('magnet', p.x, p.z);
  });
  await sleep(300);
  const magnetLeft = await page.evaluate(() => window.__GAME__.pickups.list.some(p => p.kind === 'magnet'));
  const slots2 = await page.evaluate(() => window.__GAME__.players[0].slots.map(s => s && s.key));
  if (!magnetLeft) throw new Error(`满槽时道具应留在地上: magnetLeft=${magnetLeft}`);
  if (slots2.includes('magnet')) throw new Error('满槽不应捡入磁铁');
  // 丢弃第一格（铁锹）后磁铁可捡
  await page.keyboard.press('KeyX');
  await sleep(300);
  slots = await page.evaluate(() => window.__GAME__.players[0].slots.map(s => s && s.key));
  if (!slots.includes('magnet')) throw new Error(`丢弃后应能捡磁铁: ${JSON.stringify(slots)}`);
  // 磁铁吸附：半径内成熟萝卜自动拔走
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[0];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true;
    G.players[0].bunny.group.position.set(r.data.x + 1, 0, r.data.z);
  });
  await sleep(300);
  const magnetWorked = await page.evaluate(() => window.__GAME__.radishes.some(r => r.data.state === 'pulled'));
  if (!magnetWorked) throw new Error('磁铁应自动吸附成熟萝卜');
  console.log('   ✓ 装备格：空槽拾取 / 满槽拒捡 / 丢弃后再捡 / 磁铁吸附');

  // ⑭ 手柄（Joy-Con 兼容）：stub 两个手柄，第二个控制 P2 移动+拔取
  await page.evaluate(() => {
    const mk = () => ({ axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) });
    window.__gp1 = mk();
    window.__gp2 = mk();
    navigator.getGamepads = () => [window.__gp1, window.__gp2];
    const G = window.__GAME__;
    const r = G.radishes[1];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true;
    G.players[1].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
  });
  await sleep(200);
  const gpX0 = await page.evaluate(() => window.__GAME__.players[1].bunny.group.position.x);
  await page.evaluate(() => { window.__gp2.axes[0] = -1; });
  await sleep(400);
  const gpX1 = await page.evaluate(() => window.__GAME__.players[1].bunny.group.position.x);
  if (gpX1 - gpX0 > -0.3) throw new Error(`手柄左摇杆应移动 P2: ${gpX0}->${gpX1}`);
  // 边沿触发拔取（先传送回萝卜旁）
  await page.evaluate(() => {
    window.__gp2.axes[0] = 0;
    const G = window.__GAME__;
    const r = G.radishes[1];
    G.players[1].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
    window.__gp2.buttons[0].pressed = true;
  });
  await sleep(150);
  await page.evaluate(() => { window.__gp2.buttons[0].pressed = false; });
  await sleep(150);
  const gpPull = await page.evaluate(() => window.__GAME__.players[1].pull.active);
  if (!gpPull) throw new Error('手柄 A 键应触发 P2 拔取');
  console.log('   ✓ 手柄：第二手柄控制 P2 移动 + A 键拔取');

  // ⑮ 塞子：P2 也能捡拾与塞洞
  const corkInfo = await page.evaluate(() => {
    const G = window.__GAME__;
    const open = G.moles.burrows.findIndex(b => !G.moles.isPlugged(b.i));
    const p = G.players[1].bunny.group.position;
    G.corkDebug.spawn(p.x + 0.4, p.z);
    return { open };
  });
  await sleep(300);
  const carrier = await page.evaluate(() => window.__GAME__.corkDebug.state().carrier);
  if (carrier !== 1) throw new Error(`塞子应由 P2 拾起: carrier=${carrier}`);
  const plugged = await page.evaluate(() => {
    const G = window.__GAME__;
    const open = G.moles.burrows.findIndex(b => !G.moles.isPlugged(b.i));
    const p = G.players[1].bunny.group.position;
    p.x = G.moles.burrows[open].x;
    p.z = G.moles.burrows[open].z;
    return open;
  });
  await sleep(300);
  const isPluggedNow = await page.evaluate(i => window.__GAME__.moles.isPlugged(i), plugged);
  if (!isPluggedNow) throw new Error(`P2 塞洞失败: open=${plugged}`);
  const st = await page.evaluate(() => window.__GAME__.corkDebug.state());
  if (st.carrier !== -1) throw new Error(`塞洞后应释放携带: ${JSON.stringify(st)}`);
  console.log('   ✓ 塞子：P2 拾起 + P2 塞洞');

  // ⑯ 4P 模式：人数选择 / P3·P4 键区 / 4 人 HUD / 等权重运镜
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  // 单人：隐藏人数区与 P2-P4 行、配色点
  await page.click('.p-btn[data-p="1"]');
  await sleep(120);
  const soloUI = await page.evaluate(() => ({
    countHidden: document.getElementById('count-box').hidden,
  }));
  if (!soloUI.countHidden) {
    throw new Error(`单人模式应隐藏人数区: ${JSON.stringify(soloUI)}`);
  }
  // 4 人协作
  await page.click('.p-btn[data-p="coop"]');
  await sleep(120);
  await page.click('.count-btn[data-count="4"]');
  await sleep(150);
  const setupVisible = await page.evaluate(() => !document.getElementById('count-box').hidden);
  if (!setupVisible) throw new Error('4 人模式应显示人数区');
  await page.click('#btn-start');
  await sleep(300);
  const n4 = await page.evaluate(() => window.__GAME__.players.length);
  if (n4 !== 4) throw new Error(`协作模式应 4 名玩家: ${n4}`);
  // P3 用 T 移动 / P4 用 J 移动，互不影响 P1
  const mvBefore = await page.evaluate(() => {
    const G = window.__GAME__;
    return {
      p3z: G.players[2].bunny.group.position.z,
      p4x: G.players[3].bunny.group.position.x,
      p1x: G.players[0].bunny.group.position.x,
    };
  });
  await page.keyboard.down('KeyT');
  await page.keyboard.down('KeyJ');
  await sleep(400);
  await page.keyboard.up('KeyT');
  await page.keyboard.up('KeyJ');
  const mvAfter = await page.evaluate(() => {
    const G = window.__GAME__;
    return {
      p3z: G.players[2].bunny.group.position.z,
      p4x: G.players[3].bunny.group.position.x,
      p1x: G.players[0].bunny.group.position.x,
    };
  });
  if (Math.abs(mvAfter.p3z - mvBefore.p3z) < 0.3) throw new Error(`P3 的 T 键移动无效: ${JSON.stringify(mvAfter)}`);
  if (Math.abs(mvAfter.p4x - mvBefore.p4x) < 0.3) throw new Error(`P4 的 J 键移动无效: ${JSON.stringify(mvAfter)}`);
  if (Math.abs(mvAfter.p1x - mvBefore.p1x) > 0.05) throw new Error(`P3/P4 按键不应移动 P1: ${JSON.stringify(mvAfter)}`);
  // P3 按 R / P4 按 O 独立拔取（各有一套拔取条）
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[2];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[2].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
  });
  await page.keyboard.press('KeyR');
  await sleep(150);
  const pull34 = await page.evaluate(() => ({
    p3: window.__GAME__.players[2].pull.active,
    ui3: !document.getElementById('pull-ui3').classList.contains('hidden'),
  }));
  if (!pull34.p3 || !pull34.ui3) throw new Error(`P3 应按 R 拔取并显示 P3 拔取条: ${JSON.stringify(pull34)}`);
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[3];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[3].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
  });
  await page.keyboard.press('KeyO');
  await sleep(150);
  const pull4 = await page.evaluate(() => ({
    p4: window.__GAME__.players[3].pull.active,
    ui4: !document.getElementById('pull-ui4').classList.contains('hidden'),
  }));
  if (!pull4.p4 || !pull4.ui4) throw new Error(`P4 应按 O 拔取并显示 P4 拔取条: ${JSON.stringify(pull4)}`);
  // 4 人对战：四行分数 HUD + 四行装备格
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  await page.click('.p-btn[data-p="vs"]');
  await sleep(120);
  await page.click('#btn-start');
  await sleep(300);
  const hud4 = await page.evaluate(() => ({
    s2: !document.getElementById('hud-score2-wrap').hidden,
    s3: !document.getElementById('hud-score3-wrap').hidden,
    s4: !document.getElementById('hud-score4-wrap').hidden,
    slot3: !document.getElementById('slot-row3').hidden,
    slot4: !document.getElementById('slot-row4').hidden,
  }));
  if (!hud4.s2 || !hud4.s3 || !hud4.s4 || !hud4.slot3 || !hud4.slot4) {
    throw new Error(`4P 对战 HUD 应全部显示: ${JSON.stringify(hud4)}`);
  }
  // 等权重运镜：四兔放场地四角，等相机收敛后应全部在画面内、包围盒中心≈画面中心
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.moles.clear();
    G.players[0].bunny.group.position.set(-9, 0, -3);
    G.players[1].bunny.group.position.set(9, 0, -3);
    G.players[2].bunny.group.position.set(-9, 0, 7);
    G.players[3].bunny.group.position.set(9, 0, 7);
  });
  await sleep(1800);
  const camFit = await page.evaluate(() => {
    const G = window.__GAME__;
    const cam = G.camera;
    cam.updateMatrixWorld();
    const pts = G.players.map(pl => {
      const v = pl.bunny.group.position.clone();
      v.y = 1;
      v.project(cam);
      return { x: +v.x.toFixed(3), y: +v.y.toFixed(3) };
    });
    const cx = (Math.min(...pts.map(p => p.x)) + Math.max(...pts.map(p => p.x))) / 2;
    return { pts, cx: +cx.toFixed(3) };
  });
  for (const p of camFit.pts) {
    if (Math.abs(p.x) > 0.98 || Math.abs(p.y) > 0.98) {
      throw new Error(`4P 运镜有角色出画: ${JSON.stringify(camFit.pts)}`);
    }
  }
  if (Math.abs(camFit.cx) > 0.25) throw new Error(`相机中心偏移（角色权重不等）: cx=${camFit.cx}`);
  console.log('   ✓ 4P：人数选择 / P3·P4 键区拔取 / 4 行 HUD / 等权重运镜全员入画');

  // ⑰ 手柄系统：连接界面确认角色 / 多 Joy-Con 各自控制 / 横持摇杆 / Pro 手柄 / +/- 唤出菜单
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__jcL = mk('057e-2006-Joy-Con (L)', 0);
    window.__jcR = mk('057e-2007-Joy-Con (R)', 1);
    navigator.getGamepads = () => [window.__jcL, window.__jcR];
    G.gpDebug.reset();
  });
  await sleep(180);
  const gp17State = await page.evaluate(() => window.__GAME__.gpDebug.state());
  if (gp17State.assigned.length !== 2) throw new Error(`应识别 2 只 Joy-Con: ${JSON.stringify(gp17State)}`);
  const jc17L = gp17State.assigned.find(x => x.side === 'L');
  const jc17R = gp17State.assigned.find(x => x.side === 'R');
  if (!jc17L || !jc17R || jc17L.kind !== 'joycon' || jc17R.kind !== 'joycon') {
    throw new Error(`Joy-Con 识别错误: ${JSON.stringify(gp17State.assigned)}`);
  }
  if (jc17L.player !== 0 || jc17R.player !== 1) {
    throw new Error(`默认角色分配应为 L→P1 / R→P2: ${JSON.stringify(gp17State.assigned)}`);
  }
  const gp17Sum = await page.$eval('#gp-summary', el => el.textContent);
  if (!gp17Sum.includes('Joy-Con (L)') || !gp17Sum.includes('P1')) {
    throw new Error(`主菜单手柄摘要未更新: ${gp17Sum}`);
  }
  // 打开手柄连接界面：步骤 1 先确认每只已连接的手柄
  await page.click('#btn-gp-menu');
  await sleep(160);
  const gp17Step1 = await page.evaluate(() => ({
    visible: !document.getElementById('screen-gamepad').classList.contains('hidden'),
    step: window.__GAME__.gpDebug.state().step,
    step1Shown: !document.getElementById('gp-step1').hidden,
    step2Shown: !document.getElementById('gp-step2').hidden,
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    label0: document.querySelector('#gp-confirm-list .gp-item[data-slot="0"] .gp-name')?.textContent || '',
    badge0: document.querySelector('#gp-confirm-list .gp-item[data-slot="0"] .gp-type-badge')?.textContent || '',
    nextDisabled: document.getElementById('btn-gp-next').disabled,
  }));
  if (!gp17Step1.visible || gp17Step1.step !== 1 || !gp17Step1.step1Shown || gp17Step1.step2Shown || gp17Step1.items !== 2) {
    throw new Error(`手柄连接界面步骤 1 异常: ${JSON.stringify(gp17Step1)}`);
  }
  if (gp17Step1.label0 !== 'Joy-Con (L)' || !gp17Step1.badge0.includes('横持') || !gp17Step1.nextDisabled) {
    throw new Error(`步骤 1 类型展示/按钮状态异常: ${JSON.stringify(gp17Step1)}`);
  }
  // 按每只手柄任意键确认：左 Joy-Con 肩键 4、右 Joy-Con 面板键 0
  await page.evaluate(() => { window.__jcL.buttons[4].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__jcL.buttons[4].pressed = false; });
  await sleep(110);
  await page.evaluate(() => { window.__jcR.buttons[0].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__jcR.buttons[0].pressed = false; });
  await sleep(130);
  const gp17Confirmed = await page.evaluate(() => ({
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    confirmed: document.querySelectorAll('#gp-confirm-list .gp-item.confirmed').length,
    nextDisabled: document.getElementById('btn-gp-next').disabled,
    tip: document.getElementById('gp-step-tip').textContent,
  }));
  if (gp17Confirmed.items !== 2 || gp17Confirmed.confirmed !== 2 || gp17Confirmed.nextDisabled
    || !gp17Confirmed.tip.includes('2 / 2')) {
    throw new Error(`步骤 1 按任意键确认手柄失败: ${JSON.stringify(gp17Confirmed)}`);
  }
  await page.click('#btn-gp-next');
  await sleep(150);
  // 步骤 2：显示名称/横持标记/当前角色
  const gp17UI = await page.evaluate(() => ({
    step: window.__GAME__.gpDebug.state().step,
    step2Shown: !document.getElementById('gp-step2').hidden,
    items: document.querySelectorAll('#gp-list .gp-item').length,
    label0: document.querySelector('#gp-list .gp-item[data-slot="0"] .gp-name')?.textContent || '',
    badge0: document.querySelector('#gp-list .gp-item[data-slot="0"] .gp-type-badge')?.textContent || '',
    activeP1: !!document.querySelector('#gp-list .gp-item[data-slot="0"] .gp-player-btn[data-player="0"].active'),
    activeP2: !!document.querySelector('#gp-list .gp-item[data-slot="1"] .gp-player-btn[data-player="1"].active'),
  }));
  if (gp17UI.step !== 2 || !gp17UI.step2Shown || gp17UI.items !== 2) {
    throw new Error(`手柄连接界面步骤 2 异常: ${JSON.stringify(gp17UI)}`);
  }
  if (gp17UI.label0 !== 'Joy-Con (L)' || !gp17UI.badge0.includes('横持')) {
    throw new Error(`手柄连接界面类型展示异常: ${JSON.stringify(gp17UI)}`);
  }
  if (!gp17UI.activeP1 || !gp17UI.activeP2) throw new Error(`手柄连接界面角色高亮异常: ${JSON.stringify(gp17UI)}`);
  // 角色分配互换：slot1 点 P1 → slot1=P1 / slot0=P2；再在 slot1 点 P2 还原
  await page.click('#gp-list .gp-item[data-slot="1"] .gp-player-btn[data-player="0"]');
  await sleep(120);
  const gp17Swap = await page.evaluate(() => window.__GAME__.gpDebug.state().assigned);
  if (gp17Swap.find(x => x.slot === 1).player !== 0 || gp17Swap.find(x => x.slot === 0).player !== 1) {
    throw new Error(`手柄角色手动互换失败: ${JSON.stringify(gp17Swap)}`);
  }
  await page.click('#gp-list .gp-item[data-slot="1"] .gp-player-btn[data-player="1"]');
  await sleep(120);
  await page.click('#btn-gp-done');
  await sleep(120);
  const gp17Closed = await page.evaluate(() =>
    !document.getElementById('screen-start').classList.contains('hidden')
    && document.getElementById('screen-gamepad').classList.contains('hidden'));
  if (!gp17Closed) throw new Error('关闭手柄连接界面后应回到主菜单');
  // 双人协作：两只 Joy-Con 各控一只兔（横持摇杆）
  await page.click('.p-btn[data-p="coop"]');
  await sleep(120);
  await page.click('.count-btn[data-count="2"]');
  await sleep(120);
  await page.click('#btn-start');
  await sleep(300);
  const gp17Pos0 = await page.evaluate(() => ({
    p0: window.__GAME__.players[0].bunny.group.position.x,
    p1: window.__GAME__.players[1].bunny.group.position.x,
  }));
  // 左 Joy-Con 横持：native up (ay=-1) → 屏幕左移
  await page.evaluate(() => { window.__jcL.axes[1] = -1; });
  await sleep(400);
  const gp17PosL = await page.evaluate(() => ({
    p0: window.__GAME__.players[0].bunny.group.position.x,
    p1: window.__GAME__.players[1].bunny.group.position.x,
  }));
  if (gp17Pos0.p0 - gp17PosL.p0 < 0.3) {
    throw new Error(`横持左 Joy-Con 摇杆应让 P1 左移: ${JSON.stringify([gp17Pos0, gp17PosL])}`);
  }
  if (Math.abs(gp17PosL.p1 - gp17Pos0.p1) > 0.05) {
    throw new Error(`左 Joy-Con 不应移动 P2: ${JSON.stringify([gp17Pos0, gp17PosL])}`);
  }
  await page.evaluate(() => { window.__jcL.axes[1] = 0; });
  await sleep(100);
  // 右 Joy-Con 横持：native up (ay=-1) → 屏幕右移
  const gp17PosR0 = await page.evaluate(() => window.__GAME__.players[1].bunny.group.position.x);
  await page.evaluate(() => { window.__jcR.axes[1] = -1; });
  await sleep(400);
  const gp17PosR1 = await page.evaluate(() => window.__GAME__.players[1].bunny.group.position.x);
  if (gp17PosR1 - gp17PosR0 < 0.3) {
    throw new Error(`横持右 Joy-Con 摇杆应让 P2 右移: ${gp17PosR0}->${gp17PosR1}`);
  }
  await page.evaluate(() => { window.__jcR.axes[1] = 0; });
  await sleep(100);
  // 两只 Joy-Con 各自独立拔取（左 Joy-Con 用肩键 4，右 Joy-Con 用肩键 5；ABXY 只作方向键）
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[1];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[0].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
    window.__jcL.buttons[4].pressed = true;
  });
  await sleep(160);
  const gp17PullL = await page.evaluate(() => ({
    p0: window.__GAME__.players[0].pull.active,
    p1: window.__GAME__.players[1].pull.active,
    ui1: !document.getElementById('pull-ui').classList.contains('hidden'),
  }));
  await page.evaluate(() => { window.__jcL.buttons[4].pressed = false; });
  if (!gp17PullL.p0 || gp17PullL.p1 || !gp17PullL.ui1) {
    throw new Error(`左 Joy-Con 肩键应独立触发 P1 拔取: ${JSON.stringify(gp17PullL)}`);
  }
  await sleep(100);
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[2];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[1].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
    window.__jcR.buttons[5].pressed = true;
  });
  await sleep(160);
  const gp17PullR = await page.evaluate(() => ({
    p1: window.__GAME__.players[1].pull.active,
    ui2: !document.getElementById('pull-ui2').classList.contains('hidden'),
  }));
  await page.evaluate(() => { window.__jcR.buttons[5].pressed = false; });
  if (!gp17PullR.p1 || !gp17PullR.ui2) {
    throw new Error(`右 Joy-Con 肩键应独立触发 P2 拔取: ${JSON.stringify(gp17PullR)}`);
  }
  // 按方向键/移动取消两边拔取，避免影响后续
  await page.keyboard.down('KeyD'); await page.keyboard.down('ArrowRight');
  await sleep(140);
  await page.keyboard.up('KeyD'); await page.keyboard.up('ArrowRight');
  await sleep(100);
  // Switch Pro 手柄：识别 + 标准映射移动/拔取 + +/- 唤出/关闭暂停菜单
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__pro = mk('057e-2009-Pro Controller', 0);
    navigator.getGamepads = () => [window.__pro];
  });
  await sleep(160);
  const gp17Pro = await page.evaluate(() => window.__GAME__.gpDebug.state());
  if (gp17Pro.assigned.length !== 1 || gp17Pro.assigned[0].kind !== 'pro') {
    throw new Error(`Switch Pro 手柄识别错误: ${JSON.stringify(gp17Pro)}`);
  }
  await page.click('#btn-start');
  await sleep(300);
  const gp17ProX0 = await page.evaluate(() => window.__GAME__.players[0].bunny.group.position.x);
  await page.evaluate(() => { window.__pro.axes[0] = -1; });
  await sleep(400);
  const gp17ProX1 = await page.evaluate(() => window.__GAME__.players[0].bunny.group.position.x);
  await page.evaluate(() => { window.__pro.axes[0] = 0; });
  if (gp17ProX1 - gp17ProX0 > -0.3) {
    throw new Error(`Pro 手柄左摇杆应移动 P1: ${gp17ProX0}->${gp17ProX1}`);
  }
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.radishes[3];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[0].bunny.group.position.set(r.data.x, 0, r.data.z + 0.8);
    window.__pro.buttons[0].pressed = true;
  });
  await sleep(160);
  const gp17ProPull = await page.evaluate(() => window.__GAME__.players[0].pull.active);
  await page.evaluate(() => { window.__pro.buttons[0].pressed = false; });
  if (!gp17ProPull) throw new Error('Pro 手柄 A 键应触发 P1 拔取');
  // + 键唤出暂停菜单，- 键继续
  await page.evaluate(() => { window.__pro.buttons[9].pressed = true; });
  await sleep(160);
  const gp17Paused = await page.evaluate(() => ({
    state: window.__GAME__.GAME.state,
    pauseShown: !document.getElementById('screen-pause').classList.contains('hidden'),
  }));
  await page.evaluate(() => { window.__pro.buttons[9].pressed = false; });
  if (gp17Paused.state !== 'paused' || !gp17Paused.pauseShown) {
    throw new Error(`Pro 手柄 + 键应唤出暂停菜单: ${JSON.stringify(gp17Paused)}`);
  }
  await sleep(120);
  await page.evaluate(() => { window.__pro.buttons[8].pressed = true; });
  await sleep(160);
  const gp17Resumed = await page.evaluate(() => ({
    state: window.__GAME__.GAME.state,
    pauseHidden: document.getElementById('screen-pause').classList.contains('hidden'),
  }));
  await page.evaluate(() => { window.__pro.buttons[8].pressed = false; });
  if (gp17Resumed.state !== 'playing' || !gp17Resumed.pauseHidden) {
    throw new Error(`Pro 手柄 - 键应继续游戏: ${JSON.stringify(gp17Resumed)}`);
  }
  console.log('   ✓ 手柄：连接界面确认角色 / 多 Joy-Con 各控一兔（横持旋转）/ Pro 手柄 / +- 唤出菜单');

  // ⑱ 左右 Joy-Con 独立设为 P2/P3 · P1 手柄操作菜单 · 独立全屏
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__jcL = mk('057e-2006-Joy-Con (L)', 0);
    window.__jcR = mk('057e-2007-Joy-Con (R)', 1);
    navigator.getGamepads = () => [window.__jcL, window.__jcR];
    G.gpDebug.reset();
  });
  await sleep(170);
  await page.click('.p-btn[data-p="coop"]');
  await sleep(100);
  await page.click('.count-btn[data-count="3"]');
  await sleep(100);
  await page.click('#btn-gp-menu');
  await sleep(150);
  // 步骤 1：按任意键确认两只 Joy-Con，再进入步骤 2
  await page.evaluate(() => { window.__jcL.buttons[4].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__jcL.buttons[4].pressed = false; });
  await sleep(110);
  await page.evaluate(() => { window.__jcR.buttons[0].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__jcR.buttons[0].pressed = false; });
  await sleep(110);
  await page.click('#btn-gp-next');
  await sleep(140);
  // 左 Joy-Con → P2（与右 Joy-Con 原 P2 互换），右 Joy-Con → P3
  await page.click('#gp-list .gp-item[data-slot="0"] .gp-player-btn[data-player="1"]');
  await sleep(110);
  await page.click('#gp-list .gp-item[data-slot="1"] .gp-player-btn[data-player="2"]');
  await sleep(110);
  const gp18Assign = await page.evaluate(() => window.__GAME__.gpDebug.state().assigned);
  const gp18L = gp18Assign.find(x => x.slot === 0);
  const gp18R = gp18Assign.find(x => x.slot === 1);
  if (!gp18L || !gp18R || gp18L.side !== 'L' || gp18R.side !== 'R' || gp18L.player !== 1 || gp18R.player !== 2) {
    throw new Error(`左右 Joy-Con 应可分别设为 P2 / P3: ${JSON.stringify(gp18Assign)}`);
  }
  await page.click('#btn-gp-done');
  await sleep(110);
  await page.click('#btn-start');
  await sleep(300);
  const gp18Count = await page.evaluate(() => window.__GAME__.players.length);
  if (gp18Count !== 3) throw new Error(`应进入 3 人协作: ${gp18Count}`);
  const gp18Pos0 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  await page.evaluate(() => { window.__jcL.axes[1] = -1; }); // 左 Joy-Con 横持：native up → 屏幕左
  await sleep(380);
  await page.evaluate(() => { window.__jcL.axes[1] = 0; });
  const gp18Pos1 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  if (gp18Pos0[1] - gp18Pos1[1] < 0.3) {
    throw new Error(`左 Joy-Con(设为 P2)应移动 P2: ${JSON.stringify([gp18Pos0, gp18Pos1])}`);
  }
  if (Math.abs(gp18Pos1[0] - gp18Pos0[0]) > 0.05 || Math.abs(gp18Pos1[2] - gp18Pos0[2]) > 0.05) {
    throw new Error(`左 Joy-Con 不应移动 P1/P3: ${JSON.stringify([gp18Pos0, gp18Pos1])}`);
  }
  await sleep(90);
  await page.evaluate(() => { window.__jcR.axes[1] = -1; }); // 右 Joy-Con 横持：native up → 屏幕右
  await sleep(380);
  await page.evaluate(() => { window.__jcR.axes[1] = 0; });
  const gp18Pos2 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  if (gp18Pos2[2] - gp18Pos1[2] < 0.3) {
    throw new Error(`右 Joy-Con(设为 P3)应移动 P3: ${JSON.stringify([gp18Pos1, gp18Pos2])}`);
  }
  if (Math.abs(gp18Pos2[0] - gp18Pos1[0]) > 0.05 || Math.abs(gp18Pos2[1] - gp18Pos1[1]) > 0.05) {
    throw new Error(`右 Joy-Con 不应移动 P1/P2: ${JSON.stringify([gp18Pos1, gp18Pos2])}`);
  }
  console.log('   ✓ 左右 Joy-Con：作为 2 个独立手柄，分别设为 P2 / P3 各控对应兔子');
  // 重置分配：L→P1 / R→P2，测试 P1 手柄控制菜单
  await page.evaluate(() => { const G = window.__GAME__; G.backToMenu(); G.gpDebug.reset(); });
  await sleep(180);
  await page.click('.p-btn[data-p="coop"]');
  await sleep(100);
  await page.click('.count-btn[data-count="2"]');
  await sleep(140);
  const gp18Focus0 = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp18Focus0 !== 'btn-start') throw new Error(`主菜单默认应聚焦开始按钮: ${gp18Focus0}`);
  const tapJcL = async (btnIdx) => {
    await page.evaluate(b => { window.__jcL.buttons[b].pressed = true; }, btnIdx);
    await sleep(90);
    await page.evaluate(b => { window.__jcL.buttons[b].pressed = false; }, btnIdx);
    await sleep(110);
  };
  // 左 Joy-Con 确认键（肩键 4）从主菜单开始游戏
  await tapJcL(4);
  await sleep(220);
  const gp18Start = await page.evaluate(() => ({ st: window.__GAME__.GAME.state, n: window.__GAME__.players.length }));
  if (gp18Start.st !== 'playing' || gp18Start.n !== 2) {
    throw new Error(`P1 手柄确认键应能从主菜单开始游戏: ${JSON.stringify(gp18Start)}`);
  }
  // 暂停后用 P1 手柄菜单导航
  await page.keyboard.press('Escape');
  await sleep(220);
  const gp18PauseFocus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp18PauseFocus !== 'btn-resume') throw new Error(`暂停菜单默认应聚焦继续按钮: ${gp18PauseFocus}`);
  // 左 Joy-Con 横持摇杆：axes[0] = -1 → 屏幕下移
  await page.evaluate(() => { window.__jcL.axes[0] = -1; });
  await sleep(100);
  await page.evaluate(() => { window.__jcL.axes[0] = 0; });
  await sleep(120);
  const gp18Moved = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp18Moved !== 'btn-gp-pause') throw new Error(`摇杆应把焦点从继续移到手柄连接: ${gp18Moved}`);
  await tapJcL(4); // 确认 → 打开手柄连接（从步骤 1「确认手柄」开始）
  await sleep(180);
  const gp18Open = await page.evaluate(() => ({
    open: !document.getElementById('screen-gamepad').classList.contains('hidden'),
    step: window.__GAME__.gpDebug.state().step,
    step1Shown: !document.getElementById('gp-step1').hidden,
    nextDisabled: document.getElementById('btn-gp-next').disabled,
    focus: document.querySelector('.gp-focus')?.id || '',
  }));
  if (!gp18Open.open || gp18Open.step !== 1 || !gp18Open.step1Shown || !gp18Open.nextDisabled
    || gp18Open.focus !== 'btn-gp-refresh') {
    throw new Error(`手柄确认应打开手柄连接步骤 1 并聚焦重新检测: ${JSON.stringify(gp18Open)}`);
  }
  await tapJcL(8); // - 键返回 → 关闭手柄连接，回到暂停界面
  await sleep(160);
  const gp18Back = await page.evaluate(() => ({
    gpOpen: !document.getElementById('screen-gamepad').classList.contains('hidden'),
    pause: !document.getElementById('screen-pause').classList.contains('hidden'),
    focus: document.querySelector('.gp-focus')?.id || '',
  }));
  if (gp18Back.gpOpen || !gp18Back.pause || gp18Back.focus !== 'btn-resume') {
    throw new Error(`- 键应关闭手柄连接并回到暂停菜单聚焦继续: ${JSON.stringify(gp18Back)}`);
  }
  await tapJcL(4); // 确认继续
  await sleep(200);
  const gp18Resumed = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp18Resumed !== 'playing') throw new Error(`暂停菜单确认继续应恢复游戏: ${gp18Resumed}`);
  console.log('   ✓ P1 手柄控制菜单：摇杆移动焦点 / 拔取键确认 / 摇杆按下返回 / 开始与继续游戏');
  // 任意角色（非 P1 的 P2 右 Joy-Con）：自身暂停键可暂停并再次按下恢复；暂停菜单与主菜单均可控制
  const tapJcR = async (btnIdx) => {
    await page.evaluate(b => { window.__jcR.buttons[b].pressed = true; }, btnIdx);
    await sleep(90);
    await page.evaluate(b => { window.__jcR.buttons[b].pressed = false; }, btnIdx);
    await sleep(110);
  };
  await page.evaluate(() => { window.__jcR.buttons[9].pressed = true; });
  await sleep(130);
  await page.evaluate(() => { window.__jcR.buttons[9].pressed = false; });
  await sleep(100);
  let gpAnyState = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gpAnyState !== 'paused') throw new Error(`P2 手柄暂停键应能暂停: ${gpAnyState}`);
  await page.evaluate(() => { window.__jcR.buttons[9].pressed = true; });
  await sleep(130);
  await page.evaluate(() => { window.__jcR.buttons[9].pressed = false; });
  await sleep(100);
  gpAnyState = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gpAnyState !== 'playing') throw new Error(`P2 手柄再次按暂停键应恢复继续: ${gpAnyState}`);
  // 暂停菜单由 P2 手柄控制：A 下移到手柄连接、Y 上移回继续、X 确认继续
  await page.keyboard.press('Escape');
  await sleep(220);
  await tapJcR(1); // A → 菜单下
  let gpAnyFocus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gpAnyFocus !== 'btn-gp-pause') throw new Error(`P2 手柄应能把暂停菜单焦点下移到手柄连接: ${gpAnyFocus}`);
  await tapJcR(2); // Y → 菜单上
  gpAnyFocus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gpAnyFocus !== 'btn-resume') throw new Error(`P2 手柄应能把暂停菜单焦点上移回继续: ${gpAnyFocus}`);
  await tapJcR(3); // X → 确认
  await sleep(160);
  gpAnyState = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gpAnyState !== 'playing') throw new Error(`P2 手柄应能确认暂停菜单继续游戏: ${gpAnyState}`);
  // 主菜单由 P2 手柄控制：下移/上移焦点并确认开始游戏
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(220);
  gpAnyFocus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gpAnyFocus !== 'btn-start') throw new Error(`主菜单默认应聚焦开始按钮（任意角色菜单）: ${gpAnyFocus}`);
  await tapJcR(2); // Y → 上移（开始按钮位于主菜单底部）
  const gpAnyFocusUp = await page.evaluate(() => {
    const el = document.querySelector('.gp-focus');
    return el ? (el.id || el.className || 'button') : '';
  });
  if (!gpAnyFocusUp || gpAnyFocusUp === 'btn-start') {
    throw new Error(`P2 手柄应能移动主菜单焦点: ${gpAnyFocusUp}`);
  }
  await tapJcR(1); // A → 下移回开始
  gpAnyFocus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gpAnyFocus !== 'btn-start') throw new Error(`P2 手柄应能把主菜单焦点移回开始按钮: ${gpAnyFocus}`);
  await tapJcR(3); // X → 确认开始
  await sleep(300);
  const gpAnyStart = await page.evaluate(() => ({ st: window.__GAME__.GAME.state, n: window.__GAME__.players.length }));
  if (gpAnyStart.st !== 'playing' || gpAnyStart.n !== 2) {
    throw new Error(`P2 手柄应能从主菜单确认开始 2 人游戏: ${JSON.stringify(gpAnyStart)}`);
  }
  console.log('   ✓ 任意角色控制：P2 暂停键可暂停/再次按下恢复；P2 可操作暂停菜单与主菜单（移动焦点、确认）');

  // 独立全屏：PWA manifest + 全屏按钮 + 开始自动进入全屏 + fullscreenchange 状态
  const fs18Static = await page.evaluate(() => {
    const link = document.querySelector('link[rel="manifest"]');
    return {
      manifestHref: link ? link.getAttribute('href') : '',
      standalone: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.content || '',
      buttons: ['btn-fs-hud', 'btn-fs-menu', 'btn-fs-pause', 'btn-fs-over'].every(id => !!document.getElementById(id)),
    };
  });
  const fs18Manifest = await page.evaluate(() => fetch('./manifest.webmanifest').then(r => r.json()));
  if (!fs18Static.manifestHref || fs18Static.standalone !== 'yes' || !fs18Static.buttons) {
    throw new Error(`全屏/PWA 静态配置缺失: ${JSON.stringify(fs18Static)}`);
  }
  if (fs18Manifest.display !== 'fullscreen') {
    throw new Error(`manifest 应声明 fullscreen 显示模式: ${JSON.stringify(fs18Manifest)}`);
  }
  // 桩化全屏 API 验证状态 UI 切换与按钮/开始游戏调用
  const fs18Stub = await page.evaluate(() => {
    window.__fsReq = 0;
    document.documentElement.requestFullscreen = () => { window.__fsReq++; return Promise.resolve(); };
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => document.documentElement });
    document.dispatchEvent(new Event('fullscreenchange'));
    return {
      isFs: document.body.classList.contains('is-fullscreen'),
      hudIcon: document.getElementById('btn-fs-hud').textContent,
      menuLabel: document.getElementById('btn-fs-menu').textContent,
    };
  });
  if (!fs18Stub.isFs || fs18Stub.hudIcon !== '⤢' || !fs18Stub.menuLabel.includes('退出全屏')) {
    throw new Error(`全屏态 UI 未更新: ${JSON.stringify(fs18Stub)}`);
  }
  await page.evaluate(() => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
    Object.defineProperty(document, 'webkitFullscreenElement', { configurable: true, get: () => null });
    Object.defineProperty(document, 'webkitCurrentFullScreenElement', { configurable: true, get: () => null });
    document.dispatchEvent(new Event('fullscreenchange'));
  });
  await sleep(80);
  const fs18Off = await page.evaluate(() => ({
    isFs: document.body.classList.contains('is-fullscreen'),
    hudIcon: document.getElementById('btn-fs-hud').textContent,
  }));
  if (fs18Off.isFs || fs18Off.hudIcon !== '⛶') throw new Error(`退出全屏 UI 未复原: ${JSON.stringify(fs18Off)}`);
  // 菜单全屏按钮点击 + 开始游戏自动请求全屏
  await page.evaluate(() => { window.__fsReq = 0; window.__GAME__.backToMenu(); });
  await sleep(160);
  await page.click('#btn-fs-menu');
  await sleep(120);
  const fs18BtnCount = await page.evaluate(() => window.__fsReq);
  if (fs18BtnCount !== 1) throw new Error(`全屏按钮应请求全屏一次: ${fs18BtnCount}`);
  await page.click('#btn-start');
  await sleep(220);
  const fs18Auto = await page.evaluate(() => ({ req: window.__fsReq, st: window.__GAME__.GAME.state }));
  if (fs18Auto.req !== 2 || fs18Auto.st !== 'playing') {
    throw new Error(`开始游戏应自动请求全屏: ${JSON.stringify(fs18Auto)}`);
  }
  console.log('   ✓ 全屏：PWA manifest(fullscreen) / 全屏切换按钮 / 开始自动全屏 / 全屏状态 UI');

  // ⑲ 两只 Joy-Con + Switch Pro 三个手柄同连：两步确认 → 自动 3 人协作 → 各控一名角色
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__jcL = mk('057e-2006-Joy-Con (L)', 0);
    window.__jcR = mk('057e-2007-Joy-Con (R)', 1);
    window.__pro = mk('057e-2009-Pro Controller', 2);
    navigator.getGamepads = () => [window.__jcL, window.__jcR, window.__pro];
    G.gpDebug.reset();
  });
  await sleep(200);
  await page.click('.p-btn[data-p="1"]'); // 先处于单人模式，验证确认后自动切到 3 人协作
  await sleep(140);
  const gp19Init = await page.evaluate(() => ({
    state: window.__GAME__.gpDebug.state(),
    mode: document.querySelector('.p-btn.active')?.dataset.p || '',
  }));
  if (gp19Init.state.assigned.length !== 3) {
    throw new Error(`应同时识别 3 个手柄: ${JSON.stringify(gp19Init.state)}`);
  }
  const gp19BySlot = [...gp19Init.state.assigned].sort((a, b) => a.slot - b.slot);
  if (gp19BySlot[0].player !== 0 || gp19BySlot[1].player !== 1 || gp19BySlot[2].player !== 2
    || gp19BySlot[2].kind !== 'pro') {
    throw new Error(`3 个手柄应自动分配为 P1/P2/P3: ${JSON.stringify(gp19BySlot)}`);
  }
  await page.click('#btn-gp-menu');
  await sleep(160);
  const gp19Step1 = await page.evaluate(() => ({
    step: window.__GAME__.gpDebug.state().step,
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    nextDisabled: document.getElementById('btn-gp-next').disabled,
  }));
  if (gp19Step1.step !== 1 || gp19Step1.items !== 3 || !gp19Step1.nextDisabled) {
    throw new Error(`3 手柄步骤 1 异常: ${JSON.stringify(gp19Step1)}`);
  }
  // 三个手柄分别按任意键确认：左 Joy-Con 肩键 4 / 右 Joy-Con 面板键 0 / Pro 面板键 1
  for (const [prop, btn] of [['__jcL', 4], ['__jcR', 0], ['__pro', 1]]) {
    await page.evaluate(([p, b]) => { window[p].buttons[b].pressed = true; }, [prop, btn]);
    await sleep(110);
    await page.evaluate(([p, b]) => { window[p].buttons[b].pressed = false; }, [prop, btn]);
    await sleep(110);
  }
  const gp19Confirmed = await page.evaluate(() => ({
    confirmed: document.querySelectorAll('#gp-confirm-list .gp-item.confirmed').length,
    nextDisabled: document.getElementById('btn-gp-next').disabled,
    focus: document.querySelector('.gp-focus')?.id || '',
  }));
  if (gp19Confirmed.confirmed !== 3 || gp19Confirmed.nextDisabled || gp19Confirmed.focus !== 'btn-gp-next') {
    throw new Error(`3 手柄应全部确认并聚焦下一步: ${JSON.stringify(gp19Confirmed)}`);
  }
  await tapJcL(4); // P1 手柄确认键推进到步骤 2
  await sleep(170);
  const gp19Step2 = await page.evaluate(() => ({
    step: window.__GAME__.gpDebug.state().step,
    step2Shown: !document.getElementById('gp-step2').hidden,
    items: document.querySelectorAll('#gp-list .gp-item').length,
    activeP1: !!document.querySelector('#gp-list .gp-item[data-slot="0"] .gp-player-btn[data-player="0"].active'),
    activeP2: !!document.querySelector('#gp-list .gp-item[data-slot="1"] .gp-player-btn[data-player="1"].active'),
    activeP3: !!document.querySelector('#gp-list .gp-item[data-slot="2"] .gp-player-btn[data-player="2"].active'),
    plan: document.getElementById('gp-plan').textContent,
  }));
  if (gp19Step2.step !== 2 || !gp19Step2.step2Shown || gp19Step2.items !== 3
    || !gp19Step2.activeP1 || !gp19Step2.activeP2 || !gp19Step2.activeP3) {
    throw new Error(`3 手柄步骤 2 角色分配异常: ${JSON.stringify(gp19Step2)}`);
  }
  if (!gp19Step2.plan.includes('3 人协作')) {
    throw new Error(`步骤 2 应提示确认后自动设为 3 人协作: ${gp19Step2.plan}`);
  }
  await page.click('#btn-gp-done');
  await sleep(170);
  const gp19Applied = await page.evaluate(() => ({
    mode: document.querySelector('.p-btn.active')?.dataset.p || '',
    count3: document.querySelector('.count-btn[data-count="3"]')?.classList.contains('active') || false,
  }));
  if (gp19Applied.mode !== 'coop' || !gp19Applied.count3) {
    throw new Error(`确认 3 手柄后应自动切换到 3 人协作: ${JSON.stringify(gp19Applied)}`);
  }
  await page.click('#btn-start');
  await sleep(320);
  const gp19Start = await page.evaluate(() => window.__GAME__.players.length);
  if (gp19Start !== 3) throw new Error(`应进入 3 人游戏: ${gp19Start}`);
  const gp19Pos0 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  await page.evaluate(() => { window.__jcL.axes[1] = -1; }); // 左 Joy-Con 横持：native up → P1 左移
  await sleep(380);
  await page.evaluate(() => { window.__jcL.axes[1] = 0; });
  const gp19Pos1 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  if (gp19Pos0[0] - gp19Pos1[0] < 0.3) {
    throw new Error(`左 Joy-Con 应移动 P1: ${JSON.stringify([gp19Pos0, gp19Pos1])}`);
  }
  if (Math.abs(gp19Pos1[1] - gp19Pos0[1]) > 0.05 || Math.abs(gp19Pos1[2] - gp19Pos0[2]) > 0.05) {
    throw new Error(`左 Joy-Con 不应移动 P2/P3: ${JSON.stringify([gp19Pos0, gp19Pos1])}`);
  }
  await sleep(90);
  await page.evaluate(() => { window.__jcR.axes[1] = -1; }); // 右 Joy-Con 横持：native up → P2 右移
  await sleep(380);
  await page.evaluate(() => { window.__jcR.axes[1] = 0; });
  const gp19Pos2 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  if (gp19Pos2[1] - gp19Pos1[1] < 0.3) {
    throw new Error(`右 Joy-Con 应移动 P2: ${JSON.stringify([gp19Pos1, gp19Pos2])}`);
  }
  if (Math.abs(gp19Pos2[0] - gp19Pos1[0]) > 0.05 || Math.abs(gp19Pos2[2] - gp19Pos1[2]) > 0.05) {
    throw new Error(`右 Joy-Con 不应移动 P1/P3: ${JSON.stringify([gp19Pos1, gp19Pos2])}`);
  }
  await sleep(90);
  await page.evaluate(() => { window.__pro.axes[0] = -1; }); // Pro 左摇杆 → P3 左移
  await sleep(380);
  await page.evaluate(() => { window.__pro.axes[0] = 0; });
  const gp19Pos3 = await page.evaluate(() => window.__GAME__.players.map(p => p.bunny.group.position.x));
  if (gp19Pos2[2] - gp19Pos3[2] < 0.3) {
    throw new Error(`Switch Pro 应移动 P3: ${JSON.stringify([gp19Pos2, gp19Pos3])}`);
  }
  if (Math.abs(gp19Pos3[0] - gp19Pos2[0]) > 0.05 || Math.abs(gp19Pos3[1] - gp19Pos2[1]) > 0.05) {
    throw new Error(`Switch Pro 不应移动 P1/P2: ${JSON.stringify([gp19Pos2, gp19Pos3])}`);
  }
  console.log('   ✓ 2 Joy-Con + Switch Pro 同连：两步确认手柄 → 自动 3 人协作 → 三手柄各控 P1/P2/P3');

  // ⑳ macOS 合并款 Joy-Con Pair 过滤 / 设备身份记忆（index 变化仍恢复原角色）/ 非标 mapping 调试信息
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index, mapping = '') => ({
      id, index, connected: true, mapping,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__jcL = mk('057e-2006-Joy-Con (L)', 0, '');
    window.__jcR = mk('057e-2007-Joy-Con (R)', 1, '');
    window.__pair = mk('Joy-Con Pair', 2, 'standard');
    window.__pro = mk('057e-2009-Pro Controller', 3, 'standard');
    navigator.getGamepads = () => [window.__jcL, window.__jcR, window.__pair, window.__pro];
    G.gpDebug.reset();
  });
  await sleep(200);
  const gp20Filter = await page.evaluate(() => window.__GAME__.gpDebug.state());
  if (gp20Filter.assigned.length !== 3 || gp20Filter.ignoredPairs !== 1) {
    throw new Error(`应识别 3 只手柄并过滤 1 个 Joy-Con Pair: ${JSON.stringify(gp20Filter)}`);
  }
  const gp20Kinds = gp20Filter.assigned.map(e => e.kind).sort().join(',');
  if (gp20Kinds !== 'joycon,joycon,pro') throw new Error(`过滤后手柄类型异常: ${gp20Kinds}`);
  const gp20P = [...gp20Filter.assigned].sort((a, b) => a.slot - b.slot).map(e => e.player).join(',');
  if (gp20P !== '0,1,2') throw new Error(`过滤合并款后应分配 P1/P2/P3: ${gp20P}`);
  // 打开连接界面步骤 1：应显示 3 张卡片 + 合并款忽略提示 + 调试信息（index/id/mapping）
  await page.click('#btn-gp-menu');
  await sleep(160);
  const gp20UI = await page.evaluate(() => ({
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    mergeShown: !document.getElementById('gp-merge-note').hidden,
    mergeText: document.getElementById('gp-merge-note').textContent,
    raw0: document.querySelector('#gp-confirm-list .gp-item[data-slot="0"] .gp-raw')?.textContent || '',
  }));
  if (gp20UI.items !== 3 || !gp20UI.mergeShown || !gp20UI.mergeText.includes('合并款')) {
    throw new Error(`步骤 1 应显示 3 卡片并提示已忽略合并款: ${JSON.stringify(gp20UI)}`);
  }
  if (!gp20UI.raw0.includes('#0') || !gp20UI.raw0.includes('Joy-Con (L)') || !gp20UI.raw0.includes('mapping: 未声明')) {
    throw new Error(`手柄卡片应显示 index/id/mapping 调试信息: ${gp20UI.raw0}`);
  }
  // 模拟断开重连 / 刷新页面后 index 顺序变化：同 id 设备应恢复原来的 P1/P2/P3
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.gpDebug.close();
    const mk = (id, index, mapping = '') => ({
      id, index, connected: true, mapping,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__pro2 = mk('057e-2009-Pro Controller', 0, 'standard');
    window.__jcL2 = mk('057e-2006-Joy-Con (L)', 1, '');
    window.__jcR2 = mk('057e-2007-Joy-Con (R)', 2, '');
    navigator.getGamepads = () => [window.__pro2, window.__jcL2, window.__jcR2, null];
  });
  await sleep(220);
  const gp20Reorder = await page.evaluate(() => window.__GAME__.gpDebug.state().assigned);
  const gp20ById = Object.fromEntries(gp20Reorder.map(e => [e.kind + (e.side || ''), e.player]));
  if (gp20ById['pro'] !== 2 || gp20ById['joyconL'] !== 0 || gp20ById['joyconR'] !== 1) {
    throw new Error(`index 顺序变化后应按设备身份恢复原角色: ${JSON.stringify(gp20Reorder)}`);
  }
  // 仅检测到 Joy-Con 合并款（无独立 Joy-Con）时虚拟拆成左右两只独立 Joy-Con
  await page.evaluate(() => {
    const mk = (id, index, mapping = '') => ({
      id, index, connected: true, mapping,
      axes: [0, 0],
      buttons: Array.from({ length: 18 }, () => ({ pressed: false })),
    });
    window.__pairOnly = mk('Joy-Con Pair', 0, 'standard');
    navigator.getGamepads = () => [window.__pairOnly, null, null, null];
    window.__GAME__.gpDebug.reset();
  });
  await sleep(200);
  const gp20PairOnly = await page.evaluate(() => window.__GAME__.gpDebug.state());
  const gp20Sides = [...gp20PairOnly.assigned].sort((a, b) => a.player - b.player)
    .map(e => `${e.kind}:${e.side}:${e.player}:${e.split ? 'split' : 'raw'}`);
  if (gp20PairOnly.ignoredPairs !== 0
    || gp20Sides.join(',') !== 'joycon:L:0:split,joycon:R:1:split') {
    throw new Error(`仅有 Joy-Con 合并款时应拆分为左右两只独立 Joy-Con: ${JSON.stringify(gp20PairOnly)}`);
  }
  // 非手柄 HID（键盘/鼠标等，如 Wireless Link-KM）应过滤；同一组 Joy-Con 被原生接口 + 系统标准接口重复上报时只保留一套
  await page.evaluate(() => {
    const G = window.__GAME__;
    const mk = (id, index, mapping, count) => ({
      id, index, connected: true, mapping,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: count }, () => ({ pressed: false })),
    });
    window.__gpNoise = {
      id: 'Wireless Link-KM (Vendor: 362d Product: d108)', index: 0, connected: true, mapping: '',
      axes: [0, 0, 0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
    };
    window.__pairNative = mk('Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)', 1, 'standard', 22);
    window.__pairDup = mk('Joy-Con (L/R) (STANDARD GAMEPAD)', 2, 'standard', 17);
    window.__proDedup = mk('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 3, 'standard', 18);
    navigator.getGamepads = () => [window.__gpNoise, window.__pairNative, window.__pairDup, window.__proDedup];
    G.gpDebug.reset();
  });
  await sleep(200);
  const gp20Dedup = await page.evaluate(() => window.__GAME__.gpDebug.state());
  const gp20DedupKinds = gp20Dedup.assigned.map(e => e.kind).sort().join(',');
  if (gp20Dedup.assigned.length !== 3 || gp20DedupKinds !== 'joycon,joycon,pro'
    || gp20Dedup.ignoredDupPairs !== 1 || gp20Dedup.ignoredPairs !== 0
    || gp20Dedup.assigned.some(e => e.kind === 'generic')
    || !gp20Dedup.assigned.filter(e => e.kind === 'joycon').every(e => e.split && e.rawSlot === 1)) {
    throw new Error(`应过滤键鼠 HID 并去重重复的 Joy-Con 组合条目（保留原生 200e 接口）: ${JSON.stringify(gp20Dedup)}`);
  }
  await page.click('#btn-gp-menu');
  await sleep(160);
  const gp20DedupUI = await page.evaluate(() => ({
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    mergeShown: !document.getElementById('gp-merge-note').hidden,
    mergeText: document.getElementById('gp-merge-note').textContent,
  }));
  if (gp20DedupUI.items !== 3 || !gp20DedupUI.mergeShown || !gp20DedupUI.mergeText.includes('重复')) {
    throw new Error(`步骤 1 应只显示 3 张卡片并提示已去重重复组合: ${JSON.stringify(gp20DedupUI)}`);
  }
  await page.evaluate(() => window.__GAME__.gpDebug.close());
  console.log('   ✓ 手柄过滤与身份记忆：忽略 Joy-Con Pair 合并款 / 过滤键鼠 HID / 去重重复组合 / index 变化仍恢复角色 / 卡片显示 id·mapping 调试信息');

  // ㉑ Chrome 标准映射（浏览器已把单只 Joy-Con 重映射为横持布局）：不再二次旋转 / 菜单键只认 -/+ / 合并款 L+R 过滤
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 20 }, () => ({ pressed: false })),
    });
    window.__jcL = mk('Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)', 0);
    window.__jcR = mk('Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)', 1);
    window.__pair = mk('Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)', 2);
    window.__pro = mk('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 3);
    navigator.getGamepads = () => [window.__jcL, window.__jcR, window.__pair, window.__pro];
    G.gpDebug.reset();
  });
  await sleep(200);
  const gp21 = await page.evaluate(() => window.__GAME__.gpDebug.state());
  if (gp21.assigned.length !== 3 || gp21.ignoredPairs !== 1) {
    throw new Error(`标准映射下应识别 3 只手柄并过滤 Joy-Con L+R: ${JSON.stringify(gp21)}`);
  }
  const gp21L = gp21.assigned.find(e => e.kind === 'joycon' && e.side === 'L');
  const gp21R = gp21.assigned.find(e => e.kind === 'joycon' && e.side === 'R');
  const gp21Pro = gp21.assigned.find(e => e.kind === 'pro');
  if (!gp21L || !gp21R || !gp21Pro || !gp21L.standard || !gp21R.standard
    || gp21L.axesRot !== 'none' || gp21R.axesRot !== 'none') {
    throw new Error(`标准映射 Joy-Con 不应再由游戏旋转摇杆: ${JSON.stringify(gp21.assigned)}`);
  }
  await page.click('.p-btn[data-p="coop"]');
  await sleep(100);
  await page.click('.count-btn[data-count="3"]');
  await sleep(100);
  await page.click('#btn-start');
  await sleep(320);
  const gp21Pos0 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  await page.evaluate(() => { window.__jcL.axes[1] = -1; }); // 标准映射：axes[1] 即屏幕上下，不再旋转
  await sleep(380);
  await page.evaluate(() => { window.__jcL.axes[1] = 0; });
  const gp21Pos1 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp21Pos0[0].z - gp21Pos1[0].z < 0.3) {
    throw new Error(`标准映射下左 Joy-Con axes[1]=-1 应让 P1 向上移动（不二次旋转）: ${JSON.stringify([gp21Pos0, gp21Pos1])}`);
  }
  if (Math.abs(gp21Pos1[1].z - gp21Pos0[1].z) > 0.05 || Math.abs(gp21Pos1[2].z - gp21Pos0[2].z) > 0.05) {
    throw new Error(`左 Joy-Con 不应移动 P2/P3: ${JSON.stringify([gp21Pos0, gp21Pos1])}`);
  }
  await sleep(90);
  await page.evaluate(() => { window.__jcR.axes[1] = -1; });
  await sleep(380);
  await page.evaluate(() => { window.__jcR.axes[1] = 0; });
  const gp21Pos2 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp21Pos1[1].z - gp21Pos2[1].z < 0.3) {
    throw new Error(`标准映射下右 Joy-Con axes[1]=-1 应让 P2 向上移动（不二次旋转）: ${JSON.stringify([gp21Pos1, gp21Pos2])}`);
  }
  await sleep(90);
  await page.evaluate(() => { window.__pro.axes[0] = -1; });
  await sleep(380);
  await page.evaluate(() => { window.__pro.axes[0] = 0; });
  const gp21Pos3 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp21Pos2[2].x - gp21Pos3[2].x < 0.3) {
    throw new Error(`Pro 左摇杆应让 P3 左移: ${JSON.stringify([gp21Pos2, gp21Pos3])}`);
  }
  // 菜单键：标准映射下单只 Joy-Con 的 8 号键是 L/R 肩键，不应暂停；9 号键（-/+）才暂停
  await page.evaluate(() => { window.__jcL.buttons[8].pressed = true; });
  await sleep(160);
  await page.evaluate(() => { window.__jcL.buttons[8].pressed = false; });
  await sleep(120);
  const gp21NoPause = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp21NoPause !== 'playing') throw new Error(`标准映射 Joy-Con 的 8 号键（肩键）不应触发暂停: ${gp21NoPause}`);
  await page.evaluate(() => { window.__jcL.buttons[9].pressed = true; });
  await sleep(160);
  await page.evaluate(() => { window.__jcL.buttons[9].pressed = false; });
  await sleep(120);
  const gp21Paused = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp21Paused !== 'paused') throw new Error(`标准映射 Joy-Con 的 9 号键（-/+）应暂停: ${gp21Paused}`);
  await page.evaluate(() => { window.__jcL.buttons[9].pressed = true; });
  await sleep(160);
  await page.evaluate(() => { window.__jcL.buttons[9].pressed = false; });
  await sleep(120);
  const gp21Resumed = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp21Resumed !== 'playing') throw new Error(`再按一次 -/+ 应继续游戏: ${gp21Resumed}`);
  console.log('   ✓ Chrome 标准映射：不二次旋转摇杆 / Joy-Con 菜单键只认 -/+ / 过滤 Joy-Con L+R 合并款 / Pro 识别');

  // ㉒ 合并款 Joy-Con (L/R) 虚拟拆分为左右独立手柄（可分别确认/控制）+ 步骤 2 中途接入 Pro 自动返回确认 → 3 人协作
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    });
    window.__pair = mk('Joy-Con (L/R) (STANDARD GAMEPAD)', 1);
    window.__pro = mk('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 0);
    navigator.getGamepads = () => [null, window.__pair, null, null];
    G.gpDebug.reset();
  });
  await sleep(220);
  await page.click('.p-btn[data-p="coop"]');
  await sleep(100);
  await page.click('.count-btn[data-count="2"]');
  await sleep(100);
  await page.click('.p-btn[data-p="1"]'); // 先单人模式，后续验证自动设为 3 人协作
  await sleep(120);
  const gp22Init = await page.evaluate(() => window.__GAME__.gpDebug.state());
  if (gp22Init.assigned.length !== 2) {
    throw new Error(`Joy-Con (L/R) 合并款应拆为 2 只虚拟 Joy-Con: ${JSON.stringify(gp22Init)}`);
  }
  const gp22InitSorted = [...gp22Init.assigned].sort((a, b) => a.player - b.player);
  if (gp22InitSorted[0].label !== 'Joy-Con (L)' || gp22InitSorted[1].label !== 'Joy-Con (R)'
    || !gp22InitSorted[0].split || !gp22InitSorted[1].split
    || gp22InitSorted[0].rawSlot !== 1 || gp22InitSorted[1].rawSlot !== 1) {
    throw new Error(`合并款拆分后的左右手柄信息异常: ${JSON.stringify(gp22Init.assigned)}`);
  }
  await page.click('#btn-gp-menu');
  await sleep(180);
  const gp22UI = await page.evaluate(() => ({
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    names: [...document.querySelectorAll('#gp-confirm-list .gp-name')].map(el => el.textContent),
    badges: [...document.querySelectorAll('#gp-confirm-list .gp-type-badge')].map(el => el.textContent),
    raw0: document.querySelector('#gp-confirm-list .gp-item .gp-raw')?.textContent || '',
    diag: document.getElementById('gp-diag').textContent,
  }));
  if (gp22UI.items !== 2 || !gp22UI.names.includes('Joy-Con (L)') || !gp22UI.names.includes('Joy-Con (R)')
    || !gp22UI.badges.every(b => b.includes('组合拆分'))) {
    throw new Error(`步骤 1 应显示拆分后的左右 Joy-Con 两张卡片: ${JSON.stringify(gp22UI)}`);
  }
  if (!gp22UI.raw0.includes('Joy-Con (L/R) (STANDARD GAMEPAD)') || !gp22UI.raw0.includes('组合拆分·左半')
    || !gp22UI.diag.includes('#1已连接')) {
    throw new Error(`卡片应显示原始合并信息与拆分调试行: ${JSON.stringify(gp22UI)}`);
  }
  // 只按左半按键 4：只确认左 Joy-Con，右 Joy-Con 保持未确认
  await page.evaluate(() => { window.__pair.buttons[4].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__pair.buttons[4].pressed = false; });
  await sleep(130);
  const gp22Conf1 = await page.evaluate(() => ({
    confirmed: document.querySelectorAll('#gp-confirm-list .gp-item.confirmed').length,
    cards: [...document.querySelectorAll('#gp-confirm-list .gp-item')].map(it => ({
      label: it.querySelector('.gp-name').textContent, ok: it.classList.contains('confirmed'),
    })),
  }));
  if (gp22Conf1.confirmed !== 1 || !gp22Conf1.cards.find(x => x.label === 'Joy-Con (L)').ok
    || gp22Conf1.cards.find(x => x.label === 'Joy-Con (R)').ok) {
    throw new Error(`按左半 Joy-Con 按键应只确认左半卡片: ${JSON.stringify(gp22Conf1)}`);
  }
  // 按右半按键 0：确认右 Joy-Con
  await page.evaluate(() => { window.__pair.buttons[0].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__pair.buttons[0].pressed = false; });
  await sleep(130);
  await page.click('#btn-gp-next');
  await sleep(150);
  const gp22Step2 = await page.evaluate(() => ({
    step: window.__GAME__.gpDebug.state().step,
    items: document.querySelectorAll('#gp-list .gp-item').length,
    activeP1: !!document.querySelector('#gp-list .gp-item[data-slot="11"] .gp-player-btn[data-player="0"].active'),
    activeP2: !!document.querySelector('#gp-list .gp-item[data-slot="12"] .gp-player-btn[data-player="1"].active'),
  }));
  if (gp22Step2.step !== 2 || gp22Step2.items !== 2 || !gp22Step2.activeP1 || !gp22Step2.activeP2) {
    throw new Error(`拆分后的两只 Joy-Con 应默认分到 P1/P2: ${JSON.stringify(gp22Step2)}`);
  }
  // 在步骤 2 中途接入 Pro：应自动回到步骤 1 并提示新连接，原有确认保留
  await page.evaluate(() => {
    navigator.getGamepads = () => [window.__pro, window.__pair, null, null];
    window.dispatchEvent(new Event('gamepadconnected'));
  });
  await sleep(280);
  const gp22Hot = await page.evaluate(() => ({
    step: window.__GAME__.gpDebug.state().step,
    items: document.querySelectorAll('#gp-confirm-list .gp-item').length,
    confirmed: document.querySelectorAll('#gp-confirm-list .gp-item.confirmed').length,
    labels: [...document.querySelectorAll('#gp-confirm-list .gp-name')].map(el => el.textContent),
    hot: !document.getElementById('gp-hotplug-note').hidden,
    hotText: document.getElementById('gp-hotplug-note').textContent,
    state: window.__GAME__.gpDebug.state(),
  }));
  if (gp22Hot.step !== 1 || gp22Hot.items !== 3 || gp22Hot.confirmed !== 2 || !gp22Hot.hot
    || !gp22Hot.hotText.includes('Switch Pro 手柄')) {
    throw new Error(`步骤 2 接入 Pro 应自动回步骤 1 提示并显示新卡片: ${JSON.stringify(gp22Hot)}`);
  }
  const gp22Players = Object.fromEntries(gp22Hot.state.assigned.map(e => [e.label, e.player]));
  if (gp22Players['Joy-Con (L)'] !== 0 || gp22Players['Joy-Con (R)'] !== 1 || gp22Players['Switch Pro 手柄'] !== 2) {
    throw new Error(`接入 Pro 后应分配为 P1(L)/P2(R)/P3(Pro): ${JSON.stringify(gp22Hot.state.assigned)}`);
  }
  await page.evaluate(() => { window.__pro.buttons[1].pressed = true; });
  await sleep(110);
  await page.evaluate(() => { window.__pro.buttons[1].pressed = false; });
  await sleep(130);
  await page.click('#btn-gp-next');
  await sleep(150);
  const gp22Plan = await page.evaluate(() => ({
    items: document.querySelectorAll('#gp-list .gp-item').length,
    plan: document.getElementById('gp-plan').textContent,
  }));
  if (gp22Plan.items !== 3 || !gp22Plan.plan.includes('3 人协作')) {
    throw new Error(`3 只手柄分配后应提示自动设为 3 人协作: ${JSON.stringify(gp22Plan)}`);
  }
  await page.click('#btn-gp-done');
  await sleep(170);
  const gp22Mode = await page.evaluate(() => ({
    mode: document.querySelector('.p-btn.active')?.dataset.p || '',
    count3: document.querySelector('.count-btn[data-count="3"]')?.classList.contains('active') || false,
  }));
  if (gp22Mode.mode !== 'coop' || !gp22Mode.count3) {
    throw new Error(`确认 3 只手柄后应自动切到 3 人协作: ${JSON.stringify(gp22Mode)}`);
  }
  await page.click('#btn-start');
  await sleep(320);
  const gp22Count = await page.evaluate(() => window.__GAME__.players.length);
  if (gp22Count !== 3) throw new Error(`应进入 3 人游戏: ${gp22Count}`);
  const gp22P0 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  // 左半 Joy-Con 横持：原始左摇杆 Y 轴(axes[1]) 对应屏幕左右（x=原Y）→ 只移动 P1
  await page.evaluate(() => { window.__pair.axes[1] = -1; });
  await sleep(380);
  await page.evaluate(() => { window.__pair.axes[1] = 0; });
  await sleep(80);
  const gp22P1 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp22P0[0].x - gp22P1[0].x < 0.3) {
    throw new Error(`拆分左半 Joy-Con 应只移动 P1: ${JSON.stringify([gp22P0, gp22P1])}`);
  }
  if (Math.abs(gp22P1[1].x - gp22P0[1].x) > 0.05 || Math.abs(gp22P1[2].x - gp22P0[2].x) > 0.05) {
    throw new Error(`左半 Joy-Con 不应移动 P2/P3: ${JSON.stringify([gp22P0, gp22P1])}`);
  }
  // 右半 Joy-Con 横持：原始右摇杆 Y 轴(axes[3]) 对应屏幕左右（x=-原Y）→ 只移动 P2（向右）
  await page.evaluate(() => { window.__pair.axes[3] = -1; });
  await sleep(380);
  await page.evaluate(() => { window.__pair.axes[3] = 0; });
  await sleep(80);
  const gp22P2 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp22P2[1].x - gp22P1[1].x < 0.3) {
    throw new Error(`拆分右半 Joy-Con 应只移动 P2: ${JSON.stringify([gp22P1, gp22P2])}`);
  }
  if (Math.abs(gp22P2[0].x - gp22P1[0].x) > 0.05 || Math.abs(gp22P2[2].x - gp22P1[2].x) > 0.05) {
    throw new Error(`右半 Joy-Con 不应移动 P1/P3: ${JSON.stringify([gp22P1, gp22P2])}`);
  }
  // Pro 手柄 → 只移动 P3
  await page.evaluate(() => { window.__pro.axes[0] = -1; });
  await sleep(380);
  await page.evaluate(() => { window.__pro.axes[0] = 0; });
  await sleep(80);
  const gp22P3 = await page.evaluate(() => window.__GAME__.players.map(p => ({ x: p.bunny.group.position.x, z: p.bunny.group.position.z })));
  if (gp22P2[2].x - gp22P3[2].x < 0.3) {
    throw new Error(`Pro 手柄应只移动 P3: ${JSON.stringify([gp22P2, gp22P3])}`);
  }
  if (Math.abs(gp22P3[0].x - gp22P2[0].x) > 0.05 || Math.abs(gp22P3[1].x - gp22P2[1].x) > 0.05) {
    throw new Error(`Pro 手柄不应移动 P1/P2: ${JSON.stringify([gp22P2, gp22P3])}`);
  }
  console.log('   ✓ Joy-Con 合并款虚拟拆分左右独立手柄 + 中途接入 Pro 热插拔提示 → 3 人协作、三手柄各控一名角色');

  // ㉓ 合并款 Joy-Con 横持映射：游戏内按钮不再控制移动（仅摇杆移动）；方向键/ABXY 与肩键都触发拔取
  await page.evaluate(() => window.__GAME__.setAutoPull(false));
  const gp23Reset = async () => {
    await page.evaluate(() => {
      const G = window.__GAME__;
      // 直接复位所有玩家的拔取状态，避免子用例之间相互耦合
      for (const p of G.players) {
        const P = p.pull;
        if (P.active) {
          if (P.radish && P.radish.data.state === 'pulling') {
            P.radish.data.state = 'ripe';
            P.radish.data.pullProgress = 0;
          }
          P.active = false;
          P.radish = null;
          P.progress = 0;
        }
        p.autoPull = false;
        p.bunny.state.pulling = false;
        p.pressTimes.length = 0;
      }
      G.players[0].bunny.group.position.set(-8, 0, -2);
      G.players[1].bunny.group.position.set(8, 0, 2);
      window.__pair.axes = [0, 0, 0, 0];
      for (const k of window.__pair.buttons) k.pressed = false;
    });
    await sleep(80);
  };
  const gp23Read = () => page.evaluate(() => window.__GAME__.players.slice(0, 2).map(p => ({
    x: p.bunny.group.position.x, z: p.bunny.group.position.z,
  })));
  const gp23Tap = async (btn, ms = 230) => {
    await page.evaluate(i => { window.__pair.buttons[i].pressed = true; }, btn);
    await sleep(ms);
    await page.evaluate(i => { window.__pair.buttons[i].pressed = false; }, btn);
    await sleep(70);
  };
  // 先把所有萝卜置为未成熟：此状态下方向按钮只应「不移动」，不会误触发拔取
  await page.evaluate(() => {
    for (const r of window.__GAME__.radishes) { r.data.state = 'growing'; r.data.growth = 0; }
  });
  const gp23DirBtns = [
    { half: 'L', btn: 12, name: '左' }, { half: 'L', btn: 13, name: '右' },
    { half: 'L', btn: 14, name: '下' }, { half: 'L', btn: 15, name: '上' },
    // WebKit/GameController 标准映射（无任天堂产品号）：ABXY 索引为 A=0 / B=1 / X=2 / Y=3
    { half: 'R', btn: 0, name: '下' }, { half: 'R', btn: 1, name: '左' },
    { half: 'R', btn: 2, name: '右' }, { half: 'R', btn: 3, name: '上' },
  ];
  for (const t of gp23DirBtns) {
    await gp23Reset();
    const before23 = await gp23Read();
    await gp23Tap(t.btn);
    const after23 = await gp23Read();
    const pi = t.half === 'L' ? 0 : 1;
    if (Math.hypot(after23[pi].x - before23[pi].x, after23[pi].z - before23[pi].z) > 0.08) {
      throw new Error(`Joy-Con 拆分${t.half} 半按钮 ${t.btn}（${t.name}）不应再移动玩家: ${JSON.stringify({ before23, after23, t })}`);
    }
  }
  // 贴近成熟萝卜时方向键应触发拔取：左半 → P1、右半 → P2
  const gp23PrepRipe = (half) => page.evaluate((half) => {
    const G = window.__GAME__;
    for (const r of G.radishes) { r.data.state = 'growing'; r.data.growth = 0; }
    const r = G.radishes[0];
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    window.__r23 = r;
    const pl = G.players[half === 'L' ? 0 : 1];
    pl.bunny.group.position.set(r.data.x - 1.0, 0, r.data.z);
    pl.bunny.group.rotation.y = Math.PI / 2;
    window.__pair.axes = [0, 0, 0, 0];
    for (const k of window.__pair.buttons) k.pressed = false;
  }, half);
  await gp23PrepRipe('L');
  await gp23Tap(12, 150);
  const gp23PullLdir = await page.evaluate(() => {
    const p = window.__GAME__.players[0];
    return { active: p.pull.active, same: p.pull.radish === window.__r23, auto: p.autoPull };
  });
  if (!gp23PullLdir.active || !gp23PullLdir.same || gp23PullLdir.auto) {
    throw new Error(`Joy-Con 拆分 L 半方向键 12 应触发 P1 拔取: ${JSON.stringify(gp23PullLdir)}`);
  }
  await gp23Reset();
  await gp23PrepRipe('R');
  await gp23Tap(0, 150);
  const gp23PullRdir = await page.evaluate(() => {
    const p = window.__GAME__.players[1];
    return { active: p.pull.active, same: p.pull.radish === window.__r23 };
  });
  if (!gp23PullRdir.active || !gp23PullRdir.same) {
    throw new Error(`Joy-Con 拆分 R 半方向键 0 应触发 P2 拔取: ${JSON.stringify(gp23PullRdir)}`);
  }
  await gp23Reset();
  // 肩键 4(L/ZL) → P1、肩键 5(R/ZR) → P2 拔取
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = window.__r23;
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    G.players[0].bunny.group.position.set(r.data.x - 1.0, 0, r.data.z);
    G.players[0].bunny.group.rotation.y = Math.PI / 2;
  });
  await sleep(110);
  await page.evaluate(() => { window.__pair.buttons[4].pressed = true; });
  await sleep(150);
  const gp23PullL = await page.evaluate(() => {
    const p = window.__GAME__.players[0];
    return { active: p.pull.active, same: p.pull.radish === window.__r23, auto: p.autoPull };
  });
  await page.evaluate(() => { window.__pair.buttons[4].pressed = false; });
  await sleep(80);
  if (!gp23PullL.active || !gp23PullL.same || gp23PullL.auto) {
    throw new Error(`左半肩键 4（L/ZL）应触发 P1 手动拔取: ${JSON.stringify(gp23PullL)}`);
  }
  await gp23Reset();
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = window.__r23;
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    for (const k of window.__pair.buttons) k.pressed = false;
    G.players[1].bunny.group.position.set(r.data.x + 1.0, 0, r.data.z);
  });
  await sleep(110);
  await page.evaluate(() => { window.__pair.buttons[5].pressed = true; });
  await sleep(150);
  const gp23PullR = await page.evaluate(() => {
    const p = window.__GAME__.players[1];
    return { active: p.pull.active, same: p.pull.radish === window.__r23 };
  });
  await page.evaluate(() => { window.__pair.buttons[5].pressed = false; });
  await sleep(80);
  if (!gp23PullR.active || !gp23PullR.same) {
    throw new Error(`右半肩键 5（R/ZR）应触发 P2 拔取: ${JSON.stringify(gp23PullR)}`);
  }
  await gp23Reset();
  console.log('   ✓ Joy-Con 合并款横持映射：方向键/ABXY 不再移动、改为触发拔取；肩键 4/5 照常拔萝卜');

  // ㉔ 主菜单「自动开拔」选项：默认关闭；开启后正面贴近成熟萝卜自动开拔（背对不触发），长按模式自动蓄力
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(200);
  const gp24Init = await page.evaluate(() => ({
    auto: window.__GAME__.getAutoPull(),
    active: document.querySelector('.autopull-btn.active')?.dataset.auto || '',
    title: document.getElementById('autopull-row').title,
  }));
  if (gp24Init.auto || gp24Init.active !== '0' || !gp24Init.title.includes('已关闭')) {
    throw new Error(`自动开拔选项默认应关闭: ${JSON.stringify(gp24Init)}`);
  }
  const gp24Setup = async (facing) => page.evaluate((facing) => {
    const G = window.__GAME__;
    const r = G.radishes.reduce((a, b) => (a.data.type.presses <= b.data.type.presses ? a : b));
    r.data.state = 'ripe'; r.data.growth = 1; r.data.plant.visible = true; r.data.mark.visible = true;
    window.__autoRad = r;
    const pl = G.players[0];
    const px = r.data.x - 1.05, pz = r.data.z;
    pl.bunny.group.position.set(px, 0, pz);
    pl.bunny.group.rotation.y = facing
      ? Math.atan2(r.data.x - px, r.data.z - pz)
      : Math.atan2(px - r.data.x, pz - r.data.z);
  }, facing);
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  await gp24Setup(true);
  await sleep(330);
  const gp24Off = await page.evaluate(() => ({ active: window.__GAME__.players[0].pull.active }));
  if (gp24Off.active) throw new Error('自动开拔关闭时正面贴近不应自动开拔');
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(200);
  await page.click('.autopull-btn[data-auto="1"]');
  await sleep(120);
  const gp24On = await page.evaluate(() => ({
    auto: window.__GAME__.getAutoPull(),
    active: document.querySelector('.autopull-btn.active')?.dataset.auto || '',
    stored: localStorage.getItem('bunnyRadishAutoPull'),
    title: document.getElementById('autopull-row').title,
  }));
  if (!gp24On.auto || gp24On.active !== '1' || gp24On.stored !== '1' || !gp24On.title.includes('自动开拔')) {
    throw new Error(`自动开拔选项应可开启并写入本地记忆: ${JSON.stringify(gp24On)}`);
  }
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  // 背对成熟萝卜：不自动开拔
  await gp24Setup(false);
  await sleep(330);
  const gp24Back = await page.evaluate(() => ({ active: window.__GAME__.players[0].pull.active }));
  if (gp24Back.active) throw new Error('背对成熟萝卜不应自动开拔');
  // 转到正面贴近：自动开拔并自动完成（连点模式基础进度，无需按键）
  await gp24Setup(true);
  await sleep(300);
  const gp24Start = await page.evaluate(() => {
    const p = window.__GAME__.players[0];
    return {
      active: p.pull.active, auto: p.autoPull, same: p.pull.radish === window.__autoRad,
      label: document.getElementById('pull-label').textContent,
    };
  });
  if (!gp24Start.active || !gp24Start.auto || !gp24Start.same || !gp24Start.label.includes('自动')) {
    throw new Error(`正面贴近成熟萝卜应自动开拔: ${JSON.stringify(gp24Start)}`);
  }
  await sleep(2400);
  const gp24Done = await page.evaluate(() => {
    const p = window.__GAME__.players[0];
    return { active: p.pull.active, auto: p.autoPull, score: p.score, pulls: p.pulls };
  });
  if (gp24Done.active || gp24Done.auto || gp24Done.pulls < 1 || gp24Done.score < 10) {
    throw new Error(`自动开拔应无需按键自动完成并得分: ${JSON.stringify(gp24Done)}`);
  }
  // 长按蓄力模式：自动开拔视为按住，无按键也持续蓄力
  await page.evaluate(() => window.__GAME__.setPullMode('hold'));
  await sleep(80);
  await gp24Setup(true);
  await sleep(1000);
  const gp24Hold = await page.evaluate(() => {
    const p = window.__GAME__.players[0];
    return { active: p.pull.active, auto: p.autoPull, progress: p.pull.progress };
  });
  if (!gp24Hold.active || !gp24Hold.auto || gp24Hold.progress <= 0.2) {
    throw new Error(`长按蓄力模式自动开拔应自动蓄力: ${JSON.stringify(gp24Hold)}`);
  }
  await page.evaluate(() => {
    window.__GAME__.backToMenu();
    window.__GAME__.setPullMode('mash');
    window.__GAME__.setAutoPull(false);
    localStorage.removeItem('bunnyRadishAutoPull');
  });
  await sleep(120);
  console.log('   ✓ 自动开拔选项：默认关闭 / 开启记忆 / 正面贴近自动开拔并完成 / 背对不触发 / 长按模式自动蓄力');

  // ㉕ 菜单导航：Joy-Con 方向键映射仅游戏中生效；菜单中 L 下 / R X 确认、L 上 / R B 返回、L 右 / R Y 上、L 左 / R A 下
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 22 }, () => ({ pressed: false })),
    });
    window.__pairMenu = mk('Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)', 0);
    navigator.getGamepads = () => [window.__pairMenu];
    G.gpDebug.reset();
  });
  await sleep(190);
  const tapPair25 = async (btn, hold = 100) => {
    await page.evaluate(b => { window.__pairMenu.buttons[b].pressed = true; }, btn);
    await sleep(hold);
    await page.evaluate(b => { window.__pairMenu.buttons[b].pressed = false; }, btn);
    await sleep(120);
  };
  const openPause25 = async () => {
    await page.keyboard.press('Escape');
    await sleep(220);
  };
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  // 左 Joy-Con（默认 P1）：L 左(14)=下、L 右(15)=上、L 下(13)=确认、L 上(12)=返回
  await openPause25();
  let gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-resume') throw new Error(`暂停菜单默认应聚焦继续: ${gp25Focus}`);
  await tapPair25(14); // L 左 → 菜单下
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-gp-pause') throw new Error(`L 左按键应作为菜单「下」移到手柄连接: ${gp25Focus}`);
  await tapPair25(15); // L 右 → 菜单上
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-resume') throw new Error(`L 右按键应作为菜单「上」回到继续: ${gp25Focus}`);
  await tapPair25(12); // L 上 → 返回（暂停界面返回=继续游戏）
  let gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`L 上按键应作为菜单「返回」恢复游戏: ${gp25State}`);
  await openPause25();
  await tapPair25(13); // L 下 → 确认（聚焦继续）
  gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`L 下按键应作为菜单「确认」恢复游戏: ${gp25State}`);
  // 将右 Joy-Con 换给 P1：R A(1)=下、R Y(2)=上、R X(3)=确认、R B(0)=返回
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.gpDebug.state().assigned.find(e => e.side === 'R');
    G.gpDebug.assign(r.slot, 0);
  });
  await sleep(120);
  await openPause25();
  await tapPair25(1); // R A → 菜单下
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-gp-pause') throw new Error(`R A 按键应作为菜单「下」移到手柄连接: ${gp25Focus}`);
  await tapPair25(2); // R Y → 菜单上
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-resume') throw new Error(`R Y 按键应作为菜单「上」回到继续: ${gp25Focus}`);
  await tapPair25(3); // R X → 确认
  gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`R X 按键应作为菜单「确认」恢复游戏: ${gp25State}`);
  await openPause25();
  await tapPair25(0); // R B → 返回
  gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`R B 按键应作为菜单「返回」恢复游戏: ${gp25State}`);
  // 标准映射单只 Joy-Con R：浏览器横持重映射后索引 1=X 确认、2=B 返回、3=Y 上、0=A 下
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    window.__single25 = {
      id: 'Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)', index: 0, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 22 }, () => ({ pressed: false })),
    };
    navigator.getGamepads = () => [window.__single25];
    G.gpDebug.reset();
  });
  await sleep(180);
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  const tapSingle25 = async (btn) => {
    await page.evaluate(b => { window.__single25.buttons[b].pressed = true; }, btn);
    await sleep(100);
    await page.evaluate(b => { window.__single25.buttons[b].pressed = false; }, btn);
    await sleep(120);
  };
  await openPause25();
  await tapSingle25(0); // 标准 R：A → 下
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-gp-pause') throw new Error(`标准映射 R 的 A 键应作为菜单「下」: ${gp25Focus}`);
  await tapSingle25(3); // Y → 上
  gp25Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp25Focus !== 'btn-resume') throw new Error(`标准映射 R 的 Y 键应作为菜单「上」: ${gp25Focus}`);
  await tapSingle25(1); // X → 确认
  gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`标准映射 R 的 X 键应作为菜单「确认」: ${gp25State}`);
  await openPause25();
  await tapSingle25(2); // B → 返回
  gp25State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp25State !== 'playing') throw new Error(`标准映射 R 的 B 键应作为菜单「返回」: ${gp25State}`);
  // 游戏内按钮不再移动（仅摇杆移动）：标准单只 Joy-Con R 的 ABXY 按下去兔子不应位移
  await page.evaluate(() => {
    const G = window.__GAME__;
    for (const r of G.radishes) { r.data.state = 'growing'; r.data.growth = 0; }
    G.players[0].bunny.group.position.set(-8, 0, -2);
    for (const k of window.__single25.buttons) k.pressed = false;
    window.__single25.axes = [0, 0, 0, 0];
  });
  await sleep(90);
  const gp25ReadPos = () => page.evaluate(() => {
    const p = window.__GAME__.players[0].bunny.group.position;
    return { x: p.x, z: p.z };
  });
  const gp25BtnNoMove = [3, 0, 2, 1]; // Y / A / B / X
  for (const b of gp25BtnNoMove) {
    await page.evaluate(() => {
      window.__GAME__.players[0].bunny.group.position.set(-8, 0, -2);
      for (const k of window.__single25.buttons) k.pressed = false;
    });
    await sleep(80);
    const before25 = await gp25ReadPos();
    await page.evaluate(i => { window.__single25.buttons[i].pressed = true; }, b);
    await sleep(230);
    await page.evaluate(i => { window.__single25.buttons[i].pressed = false; }, b);
    await sleep(70);
    const after25 = await gp25ReadPos();
    if (Math.hypot(after25.x - before25.x, after25.z - before25.z) > 0.08) {
      throw new Error(`标准映射 R 游戏中按钮 ${b} 不应再移动兔子: ${JSON.stringify({ before25, after25, b })}`);
    }
  }
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(120);
  console.log('   ✓ 菜单导航：L 下/R X 确认、L 上/R B 返回、L 右/R Y 上、L 左/R A 下（拆分+标准映射）；游戏内按钮不再移动');

  // ㉖ WebKit/GameController 标准映射（id 无任天堂产品号）：ABXY 按标签 A=0/B=1/X=2/Y=3，未做横持重映射
  // 拆分 R 与单只 R 均应为：游戏中 Y上 / A下 / B左 / X右；菜单中 X确认 / B返回 / Y上 / A下
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index) => ({
      id, index, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    });
    window.__gcPair = mk('Joy-Con (L/R) (STANDARD GAMEPAD)', 0);
    navigator.getGamepads = () => [window.__gcPair, null, null, null];
    G.gpDebug.reset();
  });
  await sleep(190);
  await page.evaluate(() => {
    const G = window.__GAME__;
    const r = G.gpDebug.state().assigned.find(e => e.side === 'R' && e.split);
    G.gpDebug.assign(r.slot, 0);
  });
  await sleep(120);
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  const tapGc26 = async (btn) => {
    await page.evaluate(b => { window.__gcPair.buttons[b].pressed = true; }, btn);
    await sleep(100);
    await page.evaluate(b => { window.__gcPair.buttons[b].pressed = false; }, btn);
    await sleep(120);
  };
  const openPause26 = async () => {
    await page.keyboard.press('Escape');
    await sleep(220);
  };
  await openPause26();
  await tapGc26(0); // A → 菜单下
  let gp26Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp26Focus !== 'btn-gp-pause') throw new Error(`WebKit 拆分 R 的 A 键应作为菜单「下」: ${gp26Focus}`);
  await tapGc26(3); // Y → 菜单上
  gp26Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp26Focus !== 'btn-resume') throw new Error(`WebKit 拆分 R 的 Y 键应作为菜单「上」: ${gp26Focus}`);
  await tapGc26(2); // X → 确认
  let gp26State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp26State !== 'playing') throw new Error(`WebKit 拆分 R 的 X 键应作为菜单「确认」: ${gp26State}`);
  await openPause26();
  await tapGc26(1); // B → 返回
  gp26State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp26State !== 'playing') throw new Error(`WebKit 拆分 R 的 B 键应作为菜单「返回」: ${gp26State}`);
  const gp26ReadPos = () => page.evaluate(() => {
    const p = window.__GAME__.players[0].bunny.group.position;
    return { x: p.x, z: p.z };
  });
  // 游戏内按钮不再移动（仅摇杆移动）：WebKit 拆分 R 的 ABXY 按下去兔子不应位移
  const gp26BtnNoMove = [3, 0, 1, 2]; // Y / A / B / X
  for (const b of gp26BtnNoMove) {
    await page.evaluate(() => {
      const G = window.__GAME__;
      for (const r of G.radishes) { r.data.state = 'growing'; r.data.growth = 0; }
      G.players[0].bunny.group.position.set(-8, 0, -2);
      for (const k of window.__gcPair.buttons) k.pressed = false;
    });
    await sleep(80);
    const before26 = await gp26ReadPos();
    await page.evaluate(i => { window.__gcPair.buttons[i].pressed = true; }, b);
    await sleep(230);
    await page.evaluate(i => { window.__gcPair.buttons[i].pressed = false; }, b);
    await sleep(70);
    const after26 = await gp26ReadPos();
    if (Math.hypot(after26.x - before26.x, after26.z - before26.z) > 0.08) {
      throw new Error(`WebKit 拆分 R 游戏中按钮 ${b} 不应再移动兔子: ${JSON.stringify({ before26, after26, b })}`);
    }
  }
  // 单只 WebKit 标准映射 Joy-Con (R)
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    window.__gcSingle = {
      id: 'Joy-Con (R) (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false })),
    };
    navigator.getGamepads = () => [window.__gcSingle];
    G.gpDebug.reset();
  });
  await sleep(190);
  await page.click('.p-btn[data-p="1"]');
  await sleep(90);
  await page.click('#btn-start');
  await sleep(300);
  const tapGc26S = async (btn) => {
    await page.evaluate(b => { window.__gcSingle.buttons[b].pressed = true; }, btn);
    await sleep(100);
    await page.evaluate(b => { window.__gcSingle.buttons[b].pressed = false; }, btn);
    await sleep(120);
  };
  await openPause26();
  await tapGc26S(0); // A → 菜单下
  gp26Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp26Focus !== 'btn-gp-pause') throw new Error(`WebKit 单只 R 的 A 键应作为菜单「下」: ${gp26Focus}`);
  await tapGc26S(3); // Y → 菜单上
  gp26Focus = await page.evaluate(() => document.querySelector('.gp-focus')?.id || '');
  if (gp26Focus !== 'btn-resume') throw new Error(`WebKit 单只 R 的 Y 键应作为菜单「上」: ${gp26Focus}`);
  await tapGc26S(2); // X → 确认
  gp26State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp26State !== 'playing') throw new Error(`WebKit 单只 R 的 X 键应作为菜单「确认」: ${gp26State}`);
  await openPause26();
  await tapGc26S(1); // B → 返回
  gp26State = await page.evaluate(() => window.__GAME__.GAME.state);
  if (gp26State !== 'playing') throw new Error(`WebKit 单只 R 的 B 键应作为菜单「返回」: ${gp26State}`);
  for (const b of gp26BtnNoMove) {
    await page.evaluate(() => {
      const G = window.__GAME__;
      for (const r of G.radishes) { r.data.state = 'growing'; r.data.growth = 0; }
      G.players[0].bunny.group.position.set(-8, 0, -2);
      for (const k of window.__gcSingle.buttons) k.pressed = false;
    });
    await sleep(80);
    const before26 = await gp26ReadPos();
    await page.evaluate(i => { window.__gcSingle.buttons[i].pressed = true; }, b);
    await sleep(230);
    await page.evaluate(i => { window.__gcSingle.buttons[i].pressed = false; }, b);
    await sleep(70);
    const after26 = await gp26ReadPos();
    if (Math.hypot(after26.x - before26.x, after26.z - before26.z) > 0.08) {
      throw new Error(`WebKit 单只 R 游戏中按钮 ${b} 不应再移动兔子: ${JSON.stringify({ before26, after26, b })}`);
    }
  }
  await page.evaluate(() => {
    window.__GAME__.backToMenu();
    navigator.getGamepads = () => [];
  });
  await sleep(120);
  console.log('   ✓ WebKit/GameController 标准映射：A=0/B=1/X=2/Y=3；菜单 X确认/B返回/Y上/A下，游戏内按钮不再移动（仅摇杆移动）');

  // ㉗ 收获筐 + 配装：拔走的萝卜收进围栏外筐里越堆越高越大；配装页四部位自由组合 + 预设套装 + 持久化
  await page.evaluate(() => { window.__GAME__.backToMenu(); });
  await sleep(150);
  await page.evaluate(() => { window.__GAME__.startGame(); });
  await sleep(250);
  const harvestBefore = await page.evaluate(() => window.__GAME__.harvest.count);
  await page.evaluate(() => {
    const G = window.__GAME__;
    for (let i = 0; i < 3; i++) {
      const rad = G.radishes[i];
      rad.data.state = 'ripe';
      rad.data.growth = 1;
      G.succeedPull(rad, G.players[0]);
    }
  });
  await sleep(120);
  const harvestAfter = await page.evaluate(() => ({
    count: window.__GAME__.harvest.count,
    pile: window.__GAME__.harvest.pileCount,
    scale: window.__GAME__.harvest.crateScale,
  }));
  if (harvestAfter.count !== harvestBefore + 3 || harvestAfter.pile !== 3 || harvestAfter.scale <= 1) {
    throw new Error(`收获筐应收下拔走的萝卜并整筐放大: ${JSON.stringify({ harvestBefore, harvestAfter })}`);
  }
  // 菜堆满（32 个金字塔槽位）触发卡车运走：篮子清空但计数保留，随后重新累积
  const truckRes = await page.evaluate(async () => {
    const h = window.__GAME__.harvest;
    const type = window.__GAME__.radishes[0].data.type;
    const before = h.count;
    for (let i = 0; i < 33; i++) h.add(type);
    const full = h.pileCount;
    await new Promise(r => setTimeout(r, 9000));
    return { before, full, after: h.count, pile: h.pileCount, phase: h.truckPhase };
  });
  if (truckRes.full < 32 || truckRes.after !== truckRes.before + 33
    || truckRes.pile !== 0 || truckRes.phase !== 'idle') {
    throw new Error(`卡车运走菜堆异常: ${JSON.stringify(truckRes)}`);
  }
  await page.evaluate(() => { window.__GAME__.backToMenu(); });
  await sleep(150);
  await page.click('#btn-outfit-menu');
  await sleep(150);
  const outfitUI = await page.evaluate(() => ({
    open: !document.getElementById('screen-outfit').classList.contains('hidden'),
    presets: document.querySelectorAll('#outfit-presets .outfit-preset').length,
    cats: document.querySelectorAll('#outfit-cats .outfit-cat').length,
    items: document.querySelectorAll('#outfit-items .outfit-item').length,
  }));
  if (!outfitUI.open || outfitUI.presets !== 5 || outfitUI.cats !== 4 || outfitUI.items !== 6) {
    throw new Error(`配装页应含 5 预设 / 4 部位 / 当前部位 6 个选项（含无）: ${JSON.stringify(outfitUI)}`);
  }
  // 预设套装：田园风一键穿好
  await page.evaluate(() => { document.querySelectorAll('#outfit-presets .outfit-preset')[0].click(); });
  await sleep(100);
  let outfitState = await page.evaluate(() => ({
    cfg: window.__GAME__.outfits[0],
    ls: JSON.parse(localStorage.getItem('bunnyRadishOutfit1') || 'null'),
    attached: window.__GAME__.attachedCostume(window.__GAME__.bunny).length,
  }));
  if (outfitState.cfg.head !== 'strawhat' || outfitState.cfg.clothes !== 'apron'
    || !outfitState.ls || outfitState.ls.head !== 'strawhat' || outfitState.attached !== 4) {
    throw new Error(`预设套装应生效并写入 localStorage: ${JSON.stringify(outfitState)}`);
  }
  // 自由组合：手持部位换魔法棒（顺序：无/胡萝卜/耙子/魔法棒/气球/画笔 → 索引 3）
  await page.evaluate(() => { document.querySelectorAll('#outfit-cats .outfit-cat')[1].click(); });
  await sleep(80);
  await page.evaluate(() => { document.querySelectorAll('#outfit-items .outfit-item')[3].click(); });
  await sleep(80);
  outfitState = await page.evaluate(() => ({ cfg: { ...window.__GAME__.outfits[0] }, attached: window.__GAME__.attachedCostume(window.__GAME__.bunny).length }));
  if (outfitState.cfg.hand !== 'wand' || outfitState.cfg.head !== 'strawhat' || outfitState.attached !== 4) {
    throw new Error(`自由组合应只替换手持部位: ${JSON.stringify(outfitState)}`);
  }
  // 关闭配装页回到主菜单
  await page.click('#btn-outfit-close');
  await sleep(120);
  const outfitBack = await page.evaluate(() => ({
    outfitHidden: document.getElementById('screen-outfit').classList.contains('hidden'),
    startShown: !document.getElementById('screen-start').classList.contains('hidden'),
  }));
  if (!outfitBack.outfitHidden || !outfitBack.startShown) {
    throw new Error(`配装页关闭后应回到主菜单: ${JSON.stringify(outfitBack)}`);
  }
  // 刷新后配装从 localStorage 恢复
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__GAME__ !== undefined', { timeout: 10000 });
  const reloadedOutfit = await page.evaluate(() => window.__GAME__.outfits[0]);
  if (reloadedOutfit.head !== 'strawhat' || reloadedOutfit.hand !== 'wand') {
    throw new Error(`刷新后配装应恢复: ${JSON.stringify(reloadedOutfit)}`);
  }
  // 斗篷防穿模：经典体型下穿红斗篷，斗篷全部顶点须落在身体(3 挤压档)/尾巴(3 摆位)/5 种头型/
  // 手臂(5 摆角)/脚掌(3 腿角)的最坏包络之外（rig 局部空间静态判定，覆盖所有动画极值）
  const capeClip = await page.evaluate(() => {
    const G = window.__GAME__;
    const bunny = G.bunny;
    G.setBunnyStyle('classic');
    const prev = { ...G.outfits[0] };
    G.outfits[0] = { head: null, hand: null, back: null, clothes: 'cape' };
    G.refreshCostume(0);
    const verts = [];
    for (const g of G.attachedCostume(bunny)) {
      g.traverse(o => {
        if (!o.isMesh) return;
        o.updateMatrix();
        const pos = o.geometry.attributes.position;
        const v = new G.THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrix);
          verts.push([v.x, v.y, v.z]);
        }
      });
    }
    const out = { n: verts.length, body: 9, tail: 9, head: 9, arm: 9, foot: 9 };
    const segDist = (p, a, b) => {
      const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby + (p[2] - a[2]) * abz) / (abx * abx + aby * aby + abz * abz)));
      return Math.hypot(p[0] - a[0] - abx * t, p[1] - a[1] - aby * t, p[2] - a[2] - abz * t);
    };
    for (const v of verts) {
      // 身体椭球：挤压三档各取真实半径（宽/高/纵深不共存，逐档判定）
      for (const sq of [0.94, 1.0, 1.06]) {
        const rx = 0.55 * (2 - sq), ry = 0.55 * 1.05 * sq, rz = 0.55 * (1.15 * (2 - sq) * 0.98 + 0.02);
        const q = (v[0] / rx) ** 2 + ((v[1] - 0.62) / ry) ** 2 + (v[2] / rz) ** 2;
        out.body = Math.min(out.body, q - 1);
      }
      // 尾巴球（上下摆动三档）
      for (const ty of [0.5, 0.55, 0.6]) {
        out.tail = Math.min(out.tail, Math.hypot(v[0], v[1] - ty, v[2] + 0.62) - 0.16);
      }
      // 5 种头型球（Q版头最大）
      for (const hs of [1.0, 1.3, 1.15, 1.18, 1.12]) {
        const hy = 1.28 - (hs - 1) * 0.9, r = 0.42 * hs;
        out.head = Math.min(out.head, Math.hypot(v[0], v[1] - hy, v[2] - 0.28 * hs) - r);
      }
      // 手臂胶囊：肩→爪线段（待机摆动/拔取前伸共 5 档）
      for (const al of [-0.39, -0.55, -0.71, -1.2, -1.91]) {
        for (const side of [-1, 1]) {
          const a = [side * 0.45, 0.8, 0.16];
          const b = [side * 0.45, 0.8 - 0.545 * Math.cos(al), 0.16 - 0.545 * Math.sin(al)];
          out.arm = Math.min(out.arm, segDist(v, a, b) - 0.095);
        }
      }
      // 脚掌椭球随腿摆动（0/后蹬/前摆三档）
      for (const al of [0, 0.3, -0.45]) {
        for (const side of [-1, 1]) {
          const cy = 0.5 + (-0.38 * Math.cos(al) - 0.16 * Math.sin(al));
          const cz = -0.05 + (-0.38 * Math.sin(al) + 0.16 * Math.cos(al));
          const dy = v[1] - cy, dz = v[2] - cz, dx = v[0] - side * 0.3;
          // 逆变换回脚掌局部系（绕 x 转 -al）
          const ly = dy * Math.cos(al) + dz * Math.sin(al);
          const lz = -dy * Math.sin(al) + dz * Math.cos(al);
          const q = (dx / 0.115) ** 2 + (ly / 0.08) ** 2 + (lz / 0.272) ** 2;
          out.foot = Math.min(out.foot, q - 1);
        }
      }
    }
    G.outfits[0] = prev;
    G.refreshCostume(0);
    return out;
  });
  if (capeClip.n < 300 || capeClip.body < -0.004 || capeClip.tail < -0.004
    || capeClip.head < -0.004 || capeClip.arm < -0.004 || capeClip.foot < -0.004) {
    throw new Error(`红斗篷穿模: ${JSON.stringify(capeClip)}`);
  }
  console.log('   ✓ 收获筐与配装：萝卜入筐越堆越高越大；头部/手持/背部/衣服自由组合 + 5 预设套装 + 刷新恢复；红斗篷全姿态防穿模');

  // ㉘ 玩法模式 / Joy-Con 握持 / 肩键拔取：持续不倒计时道具不消失；练习单萝卜单框搬移；竖持旋转方向；四肩键可拔
  await page.evaluate(() => { const G = window.__GAME__; G.backToMenu(); G.setGameMode('endless'); G.startGame(); });
  await sleep(300);
  const endlessA = await page.evaluate(() => ({ t: window.__GAME__.GAME.timeLeft, run: window.__GAME__.GAME.runTime }));
  await page.evaluate(() => { window.__GAME__.pickups.spawn('water', 0, 0); });
  await sleep(900);
  const endlessB = await page.evaluate(() => {
    const G = window.__GAME__;
    const p = G.pickups.list.find(x => x.x === 0 && x.z === 0) || G.pickups.list[0];
    // Infinity 过 JSON 会变 null，故在页内直接判定
    return { t: G.GAME.timeLeft, run: G.GAME.runTime, inf: p ? p.life === Infinity : false };
  });
  if (endlessB.t !== endlessA.t || endlessB.run <= endlessA.run) {
    throw new Error(`持续模式应不倒计时且正计时: ${JSON.stringify({ endlessA, endlessB })}`);
  }
  if (!endlessB.inf) throw new Error(`持续模式道具不应消失: ${JSON.stringify(endlessB)}`);
  // 持续模式：可装备道具有效时间 ×2；场上空了 3s 内必刷下一个
  const durT = await page.evaluate(async () => {
    const G = window.__GAME__;
    const p = G.players[0];
    p.slots = [null, null];
    G.spawnPickup('shovel', p.bunny.group.position.x + 0.3, p.bunny.group.position.z);
    await new Promise(r => setTimeout(r, 250));
    const s = p.slots.find(x => x);
    return s ? s.t : 0;
  });
  if (!(durT > 19 && durT <= 20)) throw new Error(`持续模式道具有效时间应翻倍（铁锹 20s）: ${durT}`);
  const emptyGap = await page.evaluate(async () => {
    const G = window.__GAME__;
    G.pickups.clear();
    let n = 0;
    while (G.pickups.list.length === 0 && n < 4500) { await new Promise(r => setTimeout(r, 50)); n += 50; }
    return { ms: n, left: G.pickups.list.length };
  });
  if (emptyGap.ms > 3000 || emptyGap.left === 0) {
    throw new Error(`场上空了应 3s 内刷出新道具: ${JSON.stringify(emptyGap)}`);
  }
  // 道具丰度三档：默认正常（磁铁 1/11）；多=装备类加权且磁铁减刷（2/16≈12.5%）；少=同屏最多 3
  const richRes = await page.evaluate(() => {
    const G = window.__GAME__;
    const sNorm = { ...G.pickups.settings };
    G.setItemRich('high');
    const sHigh = { ...G.pickups.settings };
    G.setItemRich('low');
    const sLow = { ...G.pickups.settings };
    G.setItemRich('normal');
    return { sNorm, sHigh, sLow, rich: G.getItemRich() };
  });
  if (richRes.sNorm.rich !== 'normal' || richRes.sNorm.cap !== 4 || richRes.sNorm.pool !== 11 || richRes.sNorm.magnets !== 1 || richRes.sNorm.expire !== false) {
    throw new Error(`丰度默认档异常: ${JSON.stringify(richRes.sNorm)}`);
  }
  if (richRes.sHigh.rich !== 'high' || richRes.sHigh.magnets !== 2 || richRes.sHigh.pool !== 16
    || richRes.sHigh.magnets / richRes.sHigh.pool >= 0.14) {
    throw new Error(`多档位磁铁应减刷（2/16）: ${JSON.stringify(richRes.sHigh)}`);
  }
  if (richRes.sLow.cap !== 3 || richRes.rich !== 'normal') {
    throw new Error(`少档位同屏应 ≤3 / 恢复正常档失败: ${JSON.stringify(richRes)}`);
  }
  // 主菜单丰度按钮：点击切换 + 描述 + 本地记忆
  await page.evaluate(() => window.__GAME__.backToMenu());
  await sleep(150);
  await page.click('.rich-btn[data-rich="low"]');
  const richUI = await page.evaluate(() => ({
    active: (document.querySelector('.rich-btn.active') || {}).dataset?.rich,
    desc: document.getElementById('rich-desc').textContent,
    ls: localStorage.getItem('bunnyRadishItemRich'),
    rich: window.__GAME__.getItemRich(),
  }));
  if (richUI.active !== 'low' || !richUI.desc.includes('更少') || richUI.ls !== 'low' || richUI.rich !== 'low') {
    throw new Error(`丰度按钮切换异常: ${JSON.stringify(richUI)}`);
  }
  await page.click('.rich-btn[data-rich="normal"]');
  // 练习：单萝卜单框、拔出扛回框边自动放框计分
  await page.evaluate(() => { const G = window.__GAME__; G.backToMenu(); G.setGameMode('practice'); G.startGame(); });
  await sleep(300);
  const pracA = await page.evaluate(() => {
    const G = window.__GAME__;
    return { active: G.radishes.filter(r => r.data.state !== 'off').length, basket: !!G.practiceBasket, moles: G.moles.moles.length };
  });
  if (pracA.active !== 1 || !pracA.basket || pracA.moles !== 0) {
    throw new Error(`练习模式应 1 萝卜+1 框+无鼹鼠: ${JSON.stringify(pracA)}`);
  }
  const pracB = await page.evaluate(async () => {
    const G = window.__GAME__;
    const rad = G.radishes.find(r => r.data.state !== 'off');
    G.succeedPull(rad, G.players[0]);
    const carried = !!G.players[0].carry && rad.data.state === 'carried';
    // 扛着远离筐走几帧：曾因 else 分支引用未定义的 rad 每帧抛错导致主循环卡死
    G.players[0].bunny.group.position.set(rad.data.x - 6, 0, rad.data.z - 6);
    await new Promise(r => setTimeout(r, 260));
    const bobY = rad.data.plant.position.y;
    const carryHeld = !!G.players[0].carry;
    const bp = G.practiceBasket;
    G.players[0].bunny.group.position.set(bp.x + 0.5, 0, bp.z);
    await new Promise(r => setTimeout(r, 320));
    const newRad = G.radishes.find(r => r.data.state === 'ripe' && r.mesh.visible);
    return {
      carried, carryHeld, bobY, carryAfter: !!G.players[0].carry, count: G.GAME.radishCount,
      pile: G.practiceBasket.count, pileScale: G.practiceBasket.pileScale,
      basketScale: G.practiceBasket.crateScale,
      newRipe: !!newRad,
      newDist: newRad ? Math.hypot(newRad.data.x - bp.x, newRad.data.z - bp.z) : 0,
    };
  });
  if (!pracB.carried || !pracB.carryHeld || Math.abs(pracB.bobY - 2.05) > 0.1
    || pracB.carryAfter || pracB.count !== 1 || pracB.pile !== 1 || !pracB.newRipe) {
    throw new Error(`练习搬回放框流程异常: ${JSON.stringify(pracB)}`);
  }
  // 练习筐里的萝卜要跟着弹入/堆积放大；新种萝卜不能被筐遮住（远离筐中心）
  if (pracB.pileScale < 0.5 || pracB.basketScale <= 0.72) {
    throw new Error(`练习筐萝卜未增长堆积: ${JSON.stringify(pracB)}`);
  }
  if (pracB.newDist < 3.0) {
    throw new Error(`练习新萝卜离筐太近会被遮挡: ${JSON.stringify(pracB)}`);
  }
  // 练习筐体积碰撞：兔子被推进筐心后应被推出筐外，不穿模
  const basketCol = await page.evaluate(async () => {
    const G = window.__GAME__;
    const bp = G.practiceBasket;
    const p = G.players[0].bunny.group.position;
    p.set(bp.x, 0, bp.z);
    for (let i = 0; i < 30; i++) {
      p.x += (bp.x - p.x) * 0.2; p.z += (bp.z - p.z) * 0.2;
      await new Promise(r => requestAnimationFrame(r));
    }
    return { d: Math.hypot(p.x - bp.x, p.z - bp.z), scale: bp.crateScale };
  });
  if (basketCol.d < 0.8) {
    throw new Error(`练习筐无体积碰撞（兔子穿模）: ${JSON.stringify(basketCol)}`);
  }
  // 小地图：隐藏（off）/被扛走（carried）萝卜不应再画到雷达上——拦截 minimap ctx.arc 统计点数
  // 练习模式场上应只有 1 根萝卜 + 1 名玩家 = 2 个弧
  const miniArcs = await page.evaluate(async () => {
    const G = window.__GAME__;
    const ctx = document.getElementById('minimap').getContext('2d');
    const orig = ctx.arc.bind(ctx);
    let n = 0;
    ctx.arc = (...a) => { n++; return orig(...a); };
    await new Promise(r => requestAnimationFrame(r));
    ctx.arc = orig;
    return { arcs: n, off: G.radishes.filter(r => !r.mesh.visible || r.data.state === 'off').length };
  });
  if (miniArcs.arcs !== 2 || miniArcs.off < 10) {
    throw new Error(`小地图不应绘制隐藏萝卜（应仅 1 萝卜+1 玩家）: ${JSON.stringify(miniArcs)}`);
  }
  // 练习模式切回经典模式：被 off 隐藏的全部萝卜应恢复显示
  await page.evaluate(() => { const G = window.__GAME__; G.backToMenu(); G.setGameMode('classic'); G.startGame(); });
  await sleep(220);
  const backFromPractice = await page.evaluate(() => {
    const G = window.__GAME__;
    return {
      total: G.radishes.length,
      hidden: G.radishes.filter(r => !r.mesh.visible || r.data.state === 'off').length,
    };
  });
  if (backFromPractice.hidden !== 0) {
    throw new Error(`练习模式切回经典模式后全部萝卜应恢复显示: ${JSON.stringify(backFromPractice)}`);
  }
  // Joy-Con 竖持：Chrome 标准单只 R，横持顶键(3)=上，竖持应旋成右
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu();
    const mk = (id, index, mapping) => ({ id, index, connected: true, mapping, axes: [0, 0], buttons: Array.from({ length: 13 }, () => ({ pressed: false })) });
    window.__jcStd = mk('Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)', 0, 'standard');
    navigator.getGamepads = () => [window.__jcStd];
    G.gpDebug.reset();
  });
  await sleep(200);
  // 移动只认摇杆：横持推「上」(axes[1]=-1) → 屏幕 z-1；竖持整体顺转 90° → 屏幕 x+1
  const gripH = await page.evaluate(() => {
    const G = window.__GAME__;
    G.setGpGrip('h');
    window.__jcStd.axes = [0, -1];
    const d = G.moveDir(0);
    window.__jcStd.axes = [0, 0];
    return d;
  });
  const gripV = await page.evaluate(() => {
    const G = window.__GAME__;
    G.setGpGrip('v');
    window.__jcStd.axes = [0, -1];
    const d = G.moveDir(0);
    window.__jcStd.axes = [0, 0];
    return d;
  });
  if (Math.abs(gripH.z + 1) > 0.01 || Math.abs(gripV.x - 1) > 0.01) {
    throw new Error(`竖持旋转异常: h=${JSON.stringify(gripH)} v=${JSON.stringify(gripV)}`);
  }
  // 竖持选择应在菜单/游戏内立即生效（切回横持后方向复位）
  const gripBack = await page.evaluate(() => {
    const G = window.__GAME__;
    G.setGpGrip('h');
    window.__jcStd.axes = [0, -1];
    const d = G.moveDir(0);
    window.__jcStd.axes = [0, 0];
    return d;
  });
  if (Math.abs(gripBack.z + 1) > 0.01) {
    throw new Error(`握持切回横持应立即生效: ${JSON.stringify(gripBack)}`);
  }
  await page.evaluate(() => window.__GAME__.setGpGrip('h'));
  // 肩键 ZL/L/ZR/R（Pro 标准索引 4-7）都能触发手动拔取
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.setGameMode('classic'); G.startGame();
    const mk = (id, index, mapping) => ({ id, index, connected: true, mapping, axes: [0, 0], buttons: Array.from({ length: 13 }, () => ({ pressed: false })) });
    window.__proSh = mk('057e-2009-Pro Controller', 1, 'standard');
    navigator.getGamepads = () => [window.__proSh];
    G.gpDebug.reset();
  });
  await sleep(200);
  let shoulderOk = true;
  for (const btn of [4, 5, 6, 7]) {
    await page.evaluate(b => { window.__proSh.buttons[b].pressed = true; }, btn);
    await sleep(70);
    const pull = await page.evaluate(() => window.__GAME__.gpPull(0));
    await page.evaluate(b => { window.__proSh.buttons[b].pressed = false; }, btn);
    await sleep(40);
    if (!pull) { shoulderOk = false; break; }
  }
  if (!shoulderOk) throw new Error('Pro 肩键 ZL/L/ZR/R 应都能触发拔取');
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.backToMenu(); G.setGameMode('classic'); G.setGpGrip('h');
    navigator.getGamepads = () => []; G.gpDebug.reset();
  });
  // 最小确认数：2 人协作只需确认 1 个手柄即可进入下一步（多余手柄不必逐一确认）
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.setPMode('coop'); G.setPCount(2);
    const mk = (id, index) => ({ id, index, connected: true, mapping: 'standard', axes: [0, 0], buttons: Array.from({ length: 13 }, () => ({ pressed: false })) });
    window.__mA = mk('Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)', 0);
    window.__mB = mk('Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)', 1);
    navigator.getGamepads = () => [window.__mA, window.__mB];
    G.gpDebug.reset();
    G.gpDebug.open();
  });
  await sleep(250);
  await page.evaluate(() => { window.__mA.buttons[0].pressed = true; });
  await sleep(160);
  await page.evaluate(() => { window.__mA.buttons[0].pressed = false; });
  await sleep(220);
  const minConfirm = await page.evaluate(() => ({
    disabled: document.getElementById('btn-gp-next').disabled,
    tip: document.getElementById('gp-step-tip').textContent,
    confirmed: document.querySelectorAll('#gp-confirm-list .gp-item.confirmed').length,
  }));
  if (minConfirm.disabled || minConfirm.confirmed !== 1 || !minConfirm.tip.includes('至少需 1')) {
    throw new Error(`2 人模式应只需确认 1 个手柄: ${JSON.stringify(minConfirm)}`);
  }
  await page.evaluate(() => {
    const G = window.__GAME__;
    G.gpDebug.close();
    G.setPMode('1'); G.setPCount(2);
    navigator.getGamepads = () => []; G.gpDebug.reset();
  });
  console.log('   ✓ 玩法模式/握持/肩键：持续不倒计时道具不消失；练习单萝卜单框搬回放框；竖持旋转方向；四肩键可拔；最小确认数；道具丰度三档');

  if (errors.length) {
    console.log('\n⚠ 页面错误:');
    errors.forEach(e => console.log('   ' + e));
    process.exitCode = 1;
  } else {
    console.log('\n✅ 全部测试通过，无 JS 错误');
  }
} catch (e) {
  console.error('\n❌ 测试失败:', e.message);
  if (errors.length) errors.forEach(x => console.error('  page error:', x));
  process.exitCode = 1;
} finally {
  await browser.close();
}