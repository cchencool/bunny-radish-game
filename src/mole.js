import * as THREE from 'three';
import { toonMat, addOutline, THEME } from './theme.js';

// 鼹鼠小偷：从地洞钻出 → 冲向最近成熟萝卜 → 偷走 → 打洞逃跑
export function createMoleManager(scene) {
  const burrows = [];
  const moles = [];

  // 地洞位置（田里随机几个）
  const burrowSpots = [
    [-11, -8], [11, -8], [-11, 8], [11, 8], [0, -9], [0, 9],
  ];
  // 地洞 = 土丘 + 抬高到田垄之上的洞眼，保证任何位置都看得见洞
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x241608 });
  const moundMat = toonMat(THEME.soilDark);
  for (const [x, z] of burrowSpots) {
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), moundMat);
    mound.scale.y = 0.4;
    mound.position.set(x, 0.1, z);
    mound.receiveShadow = true;
    scene.add(mound);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), holeMat);
    hole.rotation.x = -Math.PI / 2;
    hole.position.set(x, 0.33, z);
    scene.add(hole);
    burrows.push({ x, z, i: burrows.length, mound, hole });
  }

  // 红"!"目标标记：锁定萝卜头顶 sprite（复用 radish mark 画法换红墨）
  const markerTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d');
    x.font = '900 54px sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 9; x.strokeStyle = '#2b2320';
    x.strokeText('!', 32, 36);
    x.fillStyle = '#e03131';
    x.fillText('!', 32, 36);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  })();
  function makeMarker() {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTex, transparent: true, depthTest: false }));
    s.scale.set(0.7, 0.7, 1);
    s.renderOrder = 998;
    scene.add(s);
    return s;
  }
  function removeMarker(m) {
    if (m.marker) { scene.remove(m.marker); m.marker = null; }
  }

  // 塞子机制：被塞住的地洞不能出鼹鼠；始终保留至少 2 个open洞
  const pluggedFlags = burrows.map(() => false);
  function setPlugged(i, v) { pluggedFlags[i] = v; }
  function isPlugged(i) { return pluggedFlags[i]; }
  function openBurrowCount() { return pluggedFlags.reduce((s, v) => s + (v ? 0 : 1), 0); }
  function pluggedCount() { return pluggedFlags.reduce((s, v) => s + (v ? 1 : 0), 0); }

  // 鼹鼠偷萝卜进度条（面向相机的 3D 条）
  function buildBar() {
    const g = new THREE.Group();
    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x2b2320, transparent: true, opacity: 0.85, depthTest: false })
    );
    const fillGeo = new THREE.PlaneGeometry(0.87, 0.09);
    fillGeo.translate(0.435, 0, 0); // 原点移到左缘，scale.x 即进度
    const fill = new THREE.Mesh(fillGeo, new THREE.MeshBasicMaterial({
      color: 0xff8a2a, depthTest: false, transparent: true,
    }));
    fill.position.set(-0.435, 0, 0.01);
    bg.renderOrder = 999;
    fill.renderOrder = 1000;
    g.add(bg, fill);
    g.userData.fill = fill;
    return g;
  }
  function removeBar(m) {
    if (m.bar) { scene.remove(m.bar); m.bar = null; }
  }

  function buildMoleMesh() {
    const g = new THREE.Group();
    const brownMat = toonMat(THEME.brown);
    const bellyMat = toonMat(THEME.brownLight);
    const pinkMat = toonMat(THEME.pink);

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), brownMat);
    body.scale.set(1, 1.1, 1);
    body.position.y = 0.42;
    body.castShadow = true;
    addOutline(body, 0.02);
    g.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), bellyMat);
    belly.scale.set(0.9, 1, 0.55);
    belly.position.set(0, 0.38, 0.22);
    g.add(belly);

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2b2320 }));
      eye.position.set(side * 0.14, 0.58, 0.36);
      g.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), pinkMat);
    nose.position.set(0, 0.46, 0.42);
    g.add(nose);
    // 大门牙
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tooth.position.set(0, 0.36, 0.42);
    g.add(tooth);
    // 铲子前爪
    for (const side of [-1, 1]) {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), bellyMat);
      paw.scale.set(1.3, 0.7, 1);
      paw.position.set(side * 0.35, 0.3, 0.25);
      g.add(paw);
    }
    return g;
  }

  // 逃跑回洞选位：没被塞住且没被其他鼹鼠占用/选中的最近洞
  function pickFreeBurrow(pos, self) {
    const free = burrows.filter(b => !pluggedFlags[b.i]
      && !moles.some(o => o !== self && (o.burrow === b || o.fleeTo === b)));
    const pool = free.length ? free : burrows.filter(b => !pluggedFlags[b.i]);
    if (!pool.length) return self.burrow; // 极端兜底（不变量保证 open≥2，基本不会走到）
    return pool.reduce((best, b) => {
      const d = (b.x - pos.x) ** 2 + (b.z - pos.z) ** 2;
      const bd = (best.x - pos.x) ** 2 + (best.z - pos.z) ** 2;
      return d < bd ? b : best;
    });
  }

  let maxMoles = 2;
  function setMax(n) { maxMoles = n; }

  // 鼹鼠偷取整体放慢倍率
  const MOLE_SLOW = 1.8;

  // 鼹鼠拔萝卜时长倍率（与兔子拔取公式一致，由难度设置）
  let pullTimeMult = 1;
  function setPullTimeMult(m) { pullTimeMult = m; }

  function spawnMole(radishes, playerPos) {
    if (moles.length >= maxMoles) return null;
    // 选一个没有鼹鼠占用且没被塞住的地洞
    const free = burrows.filter(b => !pluggedFlags[b.i] && !moles.some(m => m.burrow === b));
    if (!free.length) return null;
    // 60% 偏向离玩家最近的 open 洞（威胁发生在行动区），40% 均匀随机
    let burrow;
    if (playerPos && Math.random() < 0.6) {
      burrow = free.reduce((best, b) => {
        const d = (b.x - playerPos.x) ** 2 + (b.z - playerPos.z) ** 2;
        const bd = (best.x - playerPos.x) ** 2 + (best.z - playerPos.z) ** 2;
        return d < bd ? b : best;
      });
    } else {
      burrow = free[Math.floor(Math.random() * free.length)];
    }

    const mesh = buildMoleMesh();
    mesh.position.set(burrow.x, -1.0, burrow.z); // 埋在地下
    scene.add(mesh);

    const mole = {
      mesh,
      burrow,
      state: 'telegraph', // telegraph | emerging | hunting | stealing | fleeing | scared
      t: 0,
      target: null,
      carry: null, // 偷到的萝卜 mesh
      speed: 2.2 + Math.random() * 0.8,
    };
    moles.push(mole);
    return mole;
  }

  // radishes: 场上萝卜数组（含 data）; camera 用于偷取进度条朝向; playerPos 用于目标加权与出洞偏向
  function update(dt, t, radishes, onEvent, camera, playerPos) {
    const pp = playerPos || { x: 0, z: 0 };
    for (let i = moles.length - 1; i >= 0; i--) {
      const m = moles[i];
      m.t += dt;
      const pos = m.mesh.position;

      if (m.state === 'telegraph') {
        // 出洞预告 1.2s：土丘抖动 + 洞眼脉冲，让玩家提前感知
        m.burrow.mound.position.x = m.burrow.x + Math.sin(t * 42) * 0.05;
        m.burrow.mound.position.z = m.burrow.z + Math.cos(t * 37) * 0.04;
        const hs = 1 + Math.sin(t * 24) * 0.18;
        m.burrow.hole.scale.set(hs, hs, 1);
        if (m.t > 1.2) {
          m.burrow.mound.position.set(m.burrow.x, 0.1, m.burrow.z);
          m.burrow.hole.scale.set(1, 1, 1);
          m.state = 'emerging'; m.t = 0;
        }
      } else if (m.state === 'emerging') {
        pos.y = Math.min(0, pos.y + dt * 1.6);
        if (pos.y >= 0) { m.state = 'hunting'; m.t = 0; }
      } else if (m.state === 'hunting') {
        // 目标 AI：价值 + 玩家邻近 + 随机 加权，替代"只取最近"
        if (!m.target || m.target.data.state !== 'ripe') {
          // 排除已被其他鼹鼠锁定偷取中的萝卜，避免双鼹鼠同偷一根
          const ripe = radishes.filter(r => r.data.state === 'ripe'
            && !moles.some(o => o !== m && o.target === r));
          let best = null, bw = -1;
          for (const r of ripe) {
            const w = 0.5 * ((r.data.type.score || 10) / 50)
              + 0.25 * (1 - Math.min(1, Math.hypot(r.data.x - pp.x, r.data.z - pp.z) / 18))
              + 0.25 * Math.random();
            if (w > bw) { bw = w; best = r; }
          }
          m.target = best;
        }
        if (!m.target) {
          // 没萝卜可偷，等一会再找
          if (m.t > 3) { m.state = 'fleeing'; m.t = 0; }
        } else {
          const dx = m.target.data.x - pos.x, dz = m.target.data.z - pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.6) {
            m.state = 'stealing'; m.t = 0;
            // 拔取公式同兔子，但整体放慢（MOLE_SLOW），给玩家反应窗口
            m.pullTime = Math.max(1.2, m.target.data.type.presses * 0.18) * pullTimeMult * MOLE_SLOW;
            // 注意：偷取完成前萝卜仍在地里（state 保持 ripe、carry 为空），
            // 此时被吓跑 = 萝卜留在地里、鼹鼠空手逃；完成后才顶赃
            m.bar = buildBar();
            scene.add(m.bar);
          } else {
            pos.x += (dx / dist) * m.speed * dt;
            pos.z += (dz / dist) * m.speed * dt;
            m.mesh.rotation.y = Math.atan2(dx, dz);
            // 走路颠簸
            pos.y = Math.abs(Math.sin(m.t * 10)) * 0.12;
          }
        }
      } else if (m.state === 'stealing') {
        // 原地拔萝卜：时长与兔子拔取一致，期间玩家可碰触吓跑它
        m.mesh.rotation.z = Math.sin(m.t * 26) * 0.14;
        m.mesh.position.y = Math.abs(Math.sin(m.t * 13)) * 0.08;
        // 进度条：面向相机，随拔取进度填充
        if (m.bar && camera) {
          const pr = Math.min(1, m.t / m.pullTime);
          m.bar.position.set(pos.x, pos.y + 1.25, pos.z);
          m.bar.quaternion.copy(camera.quaternion);
          m.bar.userData.fill.scale.x = Math.max(0.001, pr);
          m.bar.userData.fill.material.color.setHex(pr > 0.7 ? 0xffd43b : 0xff8a2a);
        }
        if (m.t > m.pullTime) {
          m.state = 'fleeing'; m.t = 0;
          m.mesh.rotation.z = 0;
          removeBar(m);
          m.target.data.state = 'stolen';
          m.carry = m.target.data; // 拔出来了才顶在头上
          onEvent('stolen', m.carry, m);
        }
      } else if (m.state === 'fleeing') {
        // 回洞目标避开被塞住/被占用的洞（玩家中途塞洞也会在下帧重新选）
        if (!m.fleeTo || pluggedFlags[m.fleeTo.i]
          || moles.some(o => o !== m && (o.burrow === m.fleeTo || o.fleeTo === m.fleeTo))) {
          m.fleeTo = pickFreeBurrow(pos, m);
        }
        const dx = m.fleeTo.x - pos.x, dz = m.fleeTo.z - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.3) {
          // 打洞逃跑
          pos.y -= dt * 2.2;
          if (m.carry && m.carry.state === 'stolen') m.carry.state = 'stolen-gone';
          if (pos.y < -1.2) {
            if (m.carry) onEvent('escaped', m.carry, m); // 带着赃物下洞：田里之后重长
            removeMarker(m);
            scene.remove(m.mesh);
            moles.splice(i, 1);
            continue;
          }
        } else {
          pos.x += (dx / dist) * m.speed * 1.6 * dt;
          pos.z += (dz / dist) * m.speed * 1.6 * dt;
          pos.y = Math.abs(Math.sin(m.t * 12)) * 0.15;
          m.mesh.rotation.y = Math.atan2(dx, dz);
        }
      } else if (m.state === 'scared') {
        // 被吓到：原地转圈然后逃跑
        m.mesh.rotation.y += dt * 14;
        pos.y = Math.abs(Math.sin(m.t * 16)) * 0.3;
        if (m.t > 0.7) {
          m.state = 'fleeing'; m.t = 0;
          if (m.carry) {
            // 只有"带赃逃跑被截停"才会丢赃（recovered）；偷取中吓跑 carry 为空，空手逃
            onEvent('recovered', m.carry, m);
            m.carry = null;
            m.recover = false;
          }
        }
      }

      // 顶赃走：偷到的萝卜吸附在鼹鼠头顶一起跑/转圈
      if (m.carry && (m.state === 'fleeing' || m.state === 'scared')) {
        m.carry.group.position.set(pos.x, pos.y + 0.95, pos.z);
        m.carry.plant.rotation.z = Math.sin(t * 12) * 0.08;
      }

      // 目标标记：锁定中的成熟萝卜头顶红"!"，丢失目标/状态离开即清理
      const showMark = (m.state === 'hunting' || m.state === 'stealing')
        && m.target && m.target.data.state === 'ripe';
      if (showMark && !m.marker) m.marker = makeMarker();
      if (!showMark && m.marker) removeMarker(m);
      if (m.marker) {
        m.marker.position.set(m.target.data.x, 2.05 + Math.sin(t * 5) * 0.12, m.target.data.z);
      }
    }
  }

  function scareMole(mole) {
    if (mole.state === 'scared') return false;
    mole.state = 'scared';
    mole.t = 0;
    removeBar(mole);
    return true;
  }

  function clear() {
    for (const m of moles) { removeBar(m); removeMarker(m); scene.remove(m.mesh); }
    moles.length = 0;
    for (const b of burrows) { b.mound.position.set(b.x, 0.1, b.z); b.hole.scale.set(1, 1, 1); }
  }

  return { update, spawnMole, scareMole, clear, setMax, setPullTimeMult, moles,
    burrows, setPlugged, isPlugged, openBurrowCount, pluggedCount };
}