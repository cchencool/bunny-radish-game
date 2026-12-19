// 收获筐：菜园围栏外的小木筐，拔走的萝卜全部堆进去——越堆越高、整筐越堆越大
import * as THREE from 'three';
import { toonMat, addOutline } from './theme.js';

const BASKET_X = 0; // 北方围栏外（-z 为北）
const BASKET_Z = -15;
const MAX_PILE = 99; // 视觉上限（超过不再新增模型，计数继续累计）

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
  return g;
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
    // 螺旋摊开：半径随数量增大，每 6 根叠一层
    const layer = Math.floor(i / 6);
    const a = i * 2.399963; // 黄金角，避免规则网格感
    const r = 0.14 + 0.16 * Math.sqrt(i);
    return {
      x: Math.cos(a) * r * 1.5,
      y: 0.16 + layer * 0.22 + Math.random() * 0.05,
      z: Math.sin(a) * r * 1.15,
      ry: Math.random() * Math.PI * 2,
      tilt: (Math.random() - 0.5) * 0.5,
    };
  }

  function updateScale() {
    // 越堆越大：整筐（含萝卜堆）按数量对数放大
    const s = baseScale * (1 + Math.log10(1 + count) * 0.55);
    crate.scale.setScalar(s * (1 + pulse * 0.12));
    pile.scale.setScalar(s);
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
  }

  function reset() {
    count = 0;
    pulse = 0;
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
  }

  function destroy() {
    reset();
    scene.remove(group);
  }

  function setVisible(v) { group.visible = v; }

  drawSign();
  updateScale();
  return { add, reset, update, destroy, setVisible, get count() { return count; }, get pileCount() { return pile.children.length; }, get crateScale() { return crate.scale.x; }, get pileScale() { return pile.children.length ? pile.children[pile.children.length - 1].scale.x : 0; }, x: bx, z: bz };
}