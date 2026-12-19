// 收获筐：菜园围栏外的小木筐，拔走的萝卜全部堆进去——越堆越高、整筐越堆越大
import * as THREE from 'three';
import { toonMat, addOutline } from './theme.js';

const BASKET_X = 0; // 北方围栏外（-z 为北）
const BASKET_Z = -15;
const MAX_PILE = 99; // 视觉上限（超过不再新增模型，计数继续累计）
// 蔬菜压缩：入筐模型统一体积（保持各品种比例）再整体缩小，比田间萝卜小得多
const CROP_K = { radish: 0.5, carrot: 0.74, cabbage: 0.49 };
// 金字塔堆积：底部多、顶部少；堆满触发卡车运走
const LAYERS = [9, 7, 5, 4, 3, 2, 1, 1];
const LAYER_R = [0.62, 0.5, 0.38, 0.28, 0.2, 0.13, 0.07, 0];
const TRIGGER_N = LAYERS.reduce((a, b) => a + b, 0); // 32

// 迷你作物模型：按品种简化（萝卜球 / 胡萝卜锥 / 卷心菜球），堆进筐里
function makeCropMesh(type) {
  const g = new THREE.Group();
  const crop = (type && type.crop) || 'radish';
  const color = (type && type.body) || 0xe8443b;
  const leafMat = toonMat(0x4caf50);
  const addLeafTuft = (y) => {
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.24, 5), leafMat);
      const a = (i / 3) * Math.PI * 2;
      leaf.position.set(Math.cos(a) * 0.06, y, Math.sin(a) * 0.06);
      leaf.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
      g.add(leaf);
    }
  };
  if (crop === 'carrot') {
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.52, 8), toonMat(color));
    body.rotation.x = Math.PI;
    body.position.y = 0.26;
    body.castShadow = true;
    addOutline(body, 0.012);
    g.add(body);
    addLeafTuft(0.56);
  } else if (crop === 'cabbage') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), toonMat(color));
    body.scale.y = 0.85;
    body.position.y = 0.22;
    body.castShadow = true;
    addOutline(body, 0.012);
    g.add(body);
    addLeafTuft(0.4);
  } else {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), toonMat(color));
    body.scale.y = 1.3;
    body.position.y = 0.26;
    body.castShadow = true;
    addOutline(body, 0.012);
    g.add(body);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 8), toonMat(0xfff3e0));
    tip.rotation.x = Math.PI;
    tip.position.y = -0.02;
    g.add(tip);
    addLeafTuft(0.56);
  }
  // 体积归一：各品种体积不同，统一到同一目标体积再整体缩小（外层组承载 pop-in 缩放）
  const outer = new THREE.Group();
  g.scale.setScalar(CROP_K[crop] || 0.5);
  outer.add(g);
  return outer;
}

export function createHarvest(scene, opts = {}) {
  const bx = opts.x !== undefined ? opts.x : BASKET_X;
  const bz = opts.z !== undefined ? opts.z : BASKET_Z;
  const baseScale = opts.small ? 0.72 : 1;
  const group = new THREE.Group();
  group.position.set(bx, 0, bz);
  scene.add(group);

  // 小木筐：底板 + 四块围板 + 四根角柱
  const crate = new THREE.Group();
  group.add(crate);
  const woodMat = toonMat(0xb0793d);
  const woodDark = toonMat(0x8f5f2e);
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 1.9), woodDark);
  base.position.y = 0.08;
  base.receiveShadow = true;
  addOutline(base, 0.015);
  crate.add(base);
  const wallX = new THREE.BoxGeometry(2.4, 0.72, 0.1);
  const wallZ = new THREE.BoxGeometry(0.1, 0.72, 1.9);
  for (const [w, x, z] of [[wallX, 0, 0.9], [wallX, 0, -0.9], [wallZ, 1.15, 0], [wallZ, -1.15, 0]]) {
    const wall = new THREE.Mesh(w, woodMat);
    wall.position.set(x, 0.44, z);
    wall.castShadow = true;
    addOutline(wall, 0.015);
    crate.add(wall);
  }
  const postGeo = new THREE.BoxGeometry(0.14, 0.86, 0.14);
  for (const [x, z] of [[1.13, 0.88], [-1.13, 0.88], [1.13, -0.88], [-1.13, -0.88]]) {
    const post = new THREE.Mesh(postGeo, woodDark);
    post.position.set(x, 0.43, z);
    post.castShadow = true;
    addOutline(post, 0.012);
    crate.add(post);
  }

  // 计数牌（canvas 贴图 sprite，随筐缩放）；练习筐等可不挂
  let sign = null;
  let signCtx = null;
  let signTex = null;
  if (opts.sign !== false) {
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 128;
    signCtx = signCanvas.getContext('2d');
    signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: signTex, transparent: true }));
    sign.scale.set(2.6, 1.3, 1);
    sign.position.set(0, 2.1, 0);
    group.add(sign);
  }

  const pile = new THREE.Group();
  group.add(pile);
  let count = 0;
  let pulse = 0; // 新增萝卜时整筐弹一下

  function drawSign() {
    if (!signCtx) return;
    const ctx = signCtx;
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(62,39,18,0.85)';
    ctx.beginPath();
    ctx.roundRect(8, 20, 240, 88, 24);
    ctx.fill();
    ctx.strokeStyle = '#ffd98a';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#fff6e8';
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🧺 收获 ${count}`, 128, 66);
    signTex.needsUpdate = true;
  }

  function layout(i) {
    // 金字塔：底部多顶部少，逐层收拢并错开角度，避免规则网格感
    let layer = 0, idx = i, cap = LAYERS[0];
    while (idx >= cap && layer < LAYERS.length - 1) { idx -= cap; layer++; cap = LAYERS[layer]; }
    const a = (idx / cap) * Math.PI * 2 + layer * 0.7;
    const r = LAYER_R[layer] * (0.85 + Math.random() * 0.3);
    return {
      x: Math.cos(a) * r,
      y: 0.14 + layer * 0.15 + Math.random() * 0.03,
      z: Math.sin(a) * r,
      ry: Math.random() * Math.PI * 2,
      tilt: (Math.random() - 0.5) * 0.4,
    };
  }

  function updateScale() {
    // 越堆越大：整筐（含菜堆）按当前堆内数量对数放大；卡车运走后归零重新累积
    const n = pile.children.length;
    const s = baseScale * (1 + Math.log10(1 + n) * 0.55);
    crate.scale.setScalar(s * (1 + pulse * 0.12));
    pile.scale.setScalar(s);
  }

  // 卡车：菜堆到夸张高度时开进场把蔬菜运走——篮子清空但计数保留，随后重新累积
  let truck = null; // { group, phase: 'in'|'load'|'out', t }
  function buildTruck() {
    const g = new THREE.Group();
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.5, 0.95), toonMat(0x4dabf7));
    bed.position.set(-0.4, 0.6, 0);
    bed.castShadow = true;
    addOutline(bed, 0.02);
    g.add(bed);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.6, 0.9), toonMat(0xe8443b));
    cab.position.set(0.82, 0.62, 0);
    cab.castShadow = true;
    addOutline(cab, 0.02);
    g.add(cab);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.7), toonMat(0xbde3ff));
    win.position.set(1.14, 0.72, 0);
    g.add(win);
    const wheelGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12);
    const wheelMat = toonMat(0x2b2320);
    for (const [x, z] of [[-0.95, 0.5], [-0.95, -0.5], [0.72, 0.5], [0.72, -0.5]]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.rotation.x = Math.PI / 2;
      w.position.set(x, 0.22, z);
      g.add(w);
    }
    // 车斗里露出几根胡萝卜
    for (let i = 0; i < 3; i++) {
      const c = makeCropMesh({ crop: 'carrot', body: 0xff7a1a });
      c.position.set(-0.95 + i * 0.5, 0.86, i % 2 ? 0.2 : -0.2);
      c.rotation.z = 0.2;
      g.add(c);
    }
    return g;
  }
  function startTruck() {
    if (truck) return;
    truck = { group: buildTruck(), phase: 'in', t: 0 };
    truck.group.position.set(-34, 0, bz);
    scene.add(truck.group);
  }
  function updateTruck(dt) {
    if (!truck) return;
    const tr = truck;
    if (tr.phase === 'in') {
      tr.group.position.x += 9 * dt;
      if (tr.group.position.x >= -4.2) { tr.group.position.x = -4.2; tr.phase = 'load'; tr.t = 0; }
    } else if (tr.phase === 'load') {
      tr.t += dt / 0.8;
      const k = Math.min(1, tr.t);
      // 蔬菜飞入车斗并缩小消失
      const tx = tr.group.position.x - bx - 0.4;
      const lerpK = Math.min(1, dt * 7);
      for (const m of pile.children) {
        m.position.x += (tx - m.position.x) * lerpK;
        m.position.y += (1.0 - m.position.y) * lerpK;
        m.position.z += (0 - m.position.z) * lerpK;
        m.scale.setScalar(Math.max(0.01, 1 - k));
      }
      if (tr.t >= 1) {
        for (const m of pile.children) {
          m.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            if (o.material && o.material.dispose) o.material.dispose();
          });
        }
        pile.clear();
        updateScale();
        tr.phase = 'out';
        tr.t = 0;
      }
    } else {
      tr.t += dt;
      tr.group.position.x += (7 + tr.t * 16) * dt;
      if (tr.group.position.x > 34) {
        scene.remove(tr.group);
        truck = null;
        // 溢出菜仍堆满则再叫一辆
        if (pile.children.length >= TRIGGER_N) startTruck();
      }
    }
  }

  function add(type) {
    count++;
    if (pile.children.length < MAX_PILE) {
      const mesh = makeCropMesh(type);
      const p = layout(pile.children.length);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(p.tilt, p.ry, p.tilt * 0.6);
      mesh.scale.setScalar(0.01);
      mesh.userData.pop = 0;
      pile.add(mesh);
    }
    pulse = 1;
    drawSign();
    updateScale();
    // 堆到足够夸张（即将超出画面）：叫卡车把蔬菜运走
    if (!truck && pile.children.length >= TRIGGER_N) startTruck();
  }

  function reset() {
    count = 0;
    pulse = 0;
    if (truck) { scene.remove(truck.group); truck = null; }
    for (const m of pile.children) {
      m.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material.dispose) o.material.dispose();
      });
    }
    pile.clear();
    drawSign();
    updateScale();
  }

  function update(dt) {
    // 萝卜 pop-in 弹性放大 + 整筐回落
    for (const m of pile.children) {
      if (m.userData.pop < 1) {
        m.userData.pop = Math.min(1, m.userData.pop + dt * 3.2);
        const k = m.userData.pop;
        m.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.35 * (1 - k * 0.4));
      }
    }
    if (pulse > 0) {
      pulse = Math.max(0, pulse - dt * 3);
      updateScale();
    }
    updateTruck(dt);
  }

  function destroy() {
    reset();
    scene.remove(group);
  }

  function setVisible(v) { group.visible = v; }

  drawSign();
  updateScale();
  return { add, reset, update, destroy, setVisible, get count() { return count; }, get pileCount() { return pile.children.length; }, get crateScale() { return crate.scale.x; }, get pileScale() { return pile.children.length ? pile.children[pile.children.length - 1].scale.x : 0; }, get truckPhase() { return truck ? truck.phase : 'idle'; }, x: bx, z: bz };
}