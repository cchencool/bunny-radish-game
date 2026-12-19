import * as THREE from 'three';
import { toonMat, addOutline, THEME } from './theme.js';

// 作物品种表（萝卜家族 + 其他蔬菜）
export const RADISH_TYPES = {
  // time: 拔起后返还的秒数（续航机制）
  red:     { name: '红萝卜', crop: 'radish',  body: 0xe8443b, score: 10,  presses: 8,  growTime: 6,  scale: 1.0,  weight: 45, time: 1 },
  purple:  { name: '紫萝卜', crop: 'radish',  body: 0x9c5fc4, score: 20,  presses: 12, growTime: 9,  scale: 1.05, weight: 20, time: 1 },
  gold:    { name: '金萝卜', crop: 'radish',  body: 0xffc53b, score: 50,  presses: 16, growTime: 12, scale: 1.1,  weight: 10, time: 3 },
  king:    { name: '萝卜王', crop: 'radish',  body: 0xff8fab, score: 100, presses: 24, growTime: 15, scale: 1.5,  weight: 6,  time: 5 },
  carrot:  { name: '胡萝卜', crop: 'carrot',  body: 0xff7a1a, score: 30,  presses: 14, growTime: 10, scale: 1.0,  weight: 12, time: 2 },
  cabbage: { name: '卷心菜', crop: 'cabbage', body: 0x7ec850, score: 25,  presses: 10, growTime: 8,  scale: 1.1,  weight: 12, time: 2 },
};

function pickType() {
  const entries = Object.entries(RADISH_TYPES);
  const total = entries.reduce((s, [, t]) => s + t.weight, 0);
  let r = Math.random() * total;
  for (const [key, t] of entries) {
    r -= t.weight;
    if (r <= 0) return key;
  }
  return 'red';
}

let radishId = 0;

// 全局生长倍率（由难度设置）
export const TUNING = { growMult: 1 };

// 叶子组：茎 + 压扁叶片 + 叶芽，所有作物共用
function addLeaves(plant, s, count) {
  const stemMat = toonMat(THEME.leafDark);
  const bladeMats = [toonMat(THEME.leaf), toonMat(THEME.leafLight)];
  const leaves = [];
  for (let i = 0; i < count; i++) {
    const leaf = new THREE.Group();
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const tilt = 0.35 + Math.random() * 0.35;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * s, 0.035 * s, 0.4 * s, 5), stemMat);
    stem.position.y = 0.2 * s;
    leaf.add(stem);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.13 * s, 0.62 * s, 6), bladeMats[i % 2]);
    blade.scale.z = 0.4;
    blade.position.y = 0.62 * s;
    blade.castShadow = true;
    leaf.add(blade);
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.05 * s, 6, 5), bladeMats[(i + 1) % 2]);
    bud.position.y = 0.92 * s;
    leaf.add(bud);
    leaf.position.set(Math.cos(ang) * 0.12 * s, 0.5 * s, Math.sin(ang) * 0.12 * s);
    leaf.rotation.z = Math.cos(ang) * tilt;
    leaf.rotation.x = -Math.sin(ang) * tilt;
    plant.add(leaf);
    leaves.push(leaf);
  }
  return leaves;
}

// 萝卜身体：顶点色渐变（上品种色 → 下奶白）+ 根纹环
function buildRadishBody(plant, s, colorHex) {
  const bodyColor = new THREE.Color(colorHex).offsetHSL(
    (Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06
  );
  const bodyGeo = new THREE.SphereGeometry(0.42 * s, 18, 14);
  bodyGeo.scale(1, 1.35, 1);
  {
    const pos = bodyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const top = bodyColor;
    const cream = new THREE.Color(0xfff3e0);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const yNorm = pos.getY(i) / (0.42 * s * 1.35);
      const t = THREE.MathUtils.smoothstep(yNorm, -0.55, -0.05);
      c.copy(cream).lerp(top, t);
      const stripe = 1 + Math.sin(Math.atan2(pos.getZ(i), pos.getX(i)) * 9) * 0.05;
      colors[i * 3] = c.r * stripe;
      colors[i * 3 + 1] = c.g * stripe;
      colors[i * 3 + 2] = c.b * stripe;
    }
    bodyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const bodyMat = toonMat(THEME.white, { vertexColors: true });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  addOutline(body, 0.02);
  plant.add(body);

  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.14 * s, 0.5 * s, 10), toonMat(0xfff3e0));
  tip.rotation.x = Math.PI;
  tip.position.y = -0.72 * s;
  body.add(tip);

  const ringMat = toonMat(bodyColor.clone().multiplyScalar(0.72));
  for (const [ry, rr] of [[0.18, 0.37], [-0.08, 0.32]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr * s, 0.014 * s, 6, 20), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry * s;
    body.add(ring);
  }
  return { bodyMat, bodyColor };
}

// 胡萝卜：橙色圆锥身
function buildCarrotBody(plant, s, colorHex) {
  const bodyColor = new THREE.Color(colorHex).offsetHSL(
    (Math.random() - 0.5) * 0.03, 0, (Math.random() - 0.5) * 0.06
  );
  const bodyMat = toonMat(bodyColor);
  const geo = new THREE.ConeGeometry(0.34 * s, 1.15 * s, 14);
  const body = new THREE.Mesh(geo, bodyMat);
  body.rotation.x = Math.PI; // 尖朝下
  body.position.y = -0.15 * s;
  body.castShadow = true;
  addOutline(body, 0.02);
  plant.add(body);
  // 横向根纹
  const ringMat = toonMat(bodyColor.clone().multiplyScalar(0.75));
  for (const [ry, rr] of [[-0.15, 0.24], [-0.38, 0.16]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr * s, 0.013 * s, 6, 16), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry * s;
    body.add(ring);
  }
  return { bodyMat, bodyColor };
}

// 卷心菜：绿色球 + 外层包叶
function buildCabbageBody(plant, s, colorHex) {
  const bodyColor = new THREE.Color(colorHex).offsetHSL(
    (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06
  );
  const bodyMat = toonMat(bodyColor);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.45 * s, 16, 12), bodyMat);
  body.scale.y = 0.85;
  body.position.y = 0.1 * s;
  body.castShadow = true;
  addOutline(body, 0.02);
  plant.add(body);
  const wrapMat = toonMat(bodyColor.clone().multiplyScalar(0.8));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.5;
    const wrap = new THREE.Mesh(new THREE.SphereGeometry(0.3 * s, 10, 8), wrapMat);
    wrap.scale.set(1, 0.8, 0.7);
    wrap.position.set(Math.cos(ang) * 0.28 * s, 0.02 * s, Math.sin(ang) * 0.28 * s);
    wrap.rotation.y = -ang;
    plant.add(wrap);
  }
  return { bodyMat, bodyColor };
}

export function createRadish(x, z) {
  const typeKey = pickType();
  const type = RADISH_TYPES[typeKey];
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const s = type.scale;
  const plant = new THREE.Group(); // 整体（身体+叶子），随生长缩放

  let bodyMat, bodyColor;
  if (type.crop === 'carrot') {
    ({ bodyMat, bodyColor } = buildCarrotBody(plant, s, type.body));
  } else if (type.crop === 'cabbage') {
    ({ bodyMat, bodyColor } = buildCabbageBody(plant, s, type.body));
  } else {
    ({ bodyMat, bodyColor } = buildRadishBody(plant, s, type.body));
  }
  const leaves = addLeaves(plant, s, type.crop === 'king' ? 8 : 6);

  // 土堆（圆丘状）
  const dirt = new THREE.Mesh(new THREE.SphereGeometry(0.6 * s, 14, 10), toonMat(THEME.soilDark));
  dirt.scale.y = 0.32;
  dirt.position.y = 0.02;
  dirt.receiveShadow = true;
  dirt.castShadow = true;
  group.add(dirt);

  // 成熟标记（悬浮感叹号 sprite）
  const markCanvas = document.createElement('canvas');
  markCanvas.width = markCanvas.height = 64;
  const mctx = markCanvas.getContext('2d');
  mctx.font = 'bold 52px sans-serif';
  mctx.textAlign = 'center';
  mctx.textBaseline = 'middle';
  mctx.fillStyle = '#ffe066';
  mctx.strokeStyle = '#b07300';
  mctx.lineWidth = 6;
  mctx.strokeText('!', 32, 34);
  mctx.fillText('!', 32, 34);
  const markTex = new THREE.CanvasTexture(markCanvas);
  const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: markTex, transparent: true, depthTest: false }));
  mark.scale.set(0.6, 0.6, 1);
  mark.position.y = 1.7 * s;
  mark.visible = false;
  group.add(mark);

  group.add(plant);

  // 保护伞罩：雨伞道具生效时罩在所有萝卜头顶，体现「保护萝卜」
  const umb = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(0.62 * s, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
    toonMat(0xff8fab)
  );
  canopy.position.y = 1.15 * s;
  canopy.castShadow = true;
  addOutline(canopy, 0.02);
  umb.add(canopy);
  const umbRib = new THREE.Mesh(new THREE.TorusGeometry(0.62 * s, 0.015 * s, 6, 20), toonMat(0xffffff));
  umbRib.rotation.x = Math.PI / 2;
  umbRib.position.y = 1.15 * s;
  umb.add(umbRib);
  const umbTip = new THREE.Mesh(new THREE.SphereGeometry(0.05 * s, 8, 6), toonMat(0xffd43b));
  umbTip.position.y = 1.15 * s + 0.6 * s;
  umb.add(umbTip);
  umb.visible = false;
  group.add(umb);

  const data = {
    id: radishId++,
    typeKey,
    type,
    group,
    plant,
    leaves,
    mark,
    umbrella: umb,
    x, z,
    growth: Math.random() * 0.85, // 零散起始，避免同步成熟
    growMult: 0.65 + Math.random() * 0.7, // 个体生长速度差异
    state: 'growing',
    pullProgress: 0,
    swayPhase: Math.random() * Math.PI * 2,
    regrowTimer: 0,
  };
  if (data.growth >= 1) data.state = 'ripe';

  function update(dt, t) {
    // 已拔起/被偷走/掉地上的萝卜：视觉由外部动画接管
    if (data.state === 'pulled' || data.state === 'stolen' || data.state === 'stolen-gone' || data.state === 'dropped'
      || data.state === 'off' || data.state === 'carried') return;
    if (data.state === 'growing') {
      bodyMat.emissiveIntensity = 0;
      data.growth = Math.min(1, data.growth + dt / (type.growTime * TUNING.growMult * data.growMult));
      if (data.growth >= 1) {
        data.state = 'ripe';
        mark.visible = true;
      }
    }
    const visScale = 0.25 + data.growth * 0.75;
    plant.scale.setScalar(visScale);
    plant.position.y = 0.1 + visScale * 0.35;

    if (data.state === 'ripe') {
      bodyMat.emissive.copy(bodyColor);
      bodyMat.emissiveIntensity = 0.10 + Math.sin(t * 3 + data.swayPhase) * 0.05;
      data.swayPhase += dt * 2.4;
      plant.rotation.z = Math.sin(data.swayPhase) * 0.07;
      mark.position.y = 1.7 * s + Math.sin(t * 3 + data.swayPhase) * 0.12;
      mark.material.opacity = 0.7 + Math.sin(t * 4) * 0.3;
    } else if (data.state === 'pulling') {
      bodyMat.emissiveIntensity = 0.25;
      bodyMat.emissive.copy(bodyColor);
      data.swayPhase += dt * 22;
      plant.rotation.z = Math.sin(data.swayPhase) * 0.16 * (1 - data.pullProgress * 0.5);
      plant.position.y += 0.004 * data.pullProgress;
      mark.visible = false;
    }
  }

  function reset() {
    data.state = 'growing';
    data.growth = 0;
    data.growMult = 0.65 + Math.random() * 0.7; // 重长也随机
    data.pullProgress = 0;
    data.group.position.set(data.x, 0, data.z); // 从掉落地/飞行位归回田里
    data.group.visible = true; // 练习模式隐藏（off）过的萝卜要恢复显示
    bodyMat.emissiveIntensity = 0;
    plant.visible = true;
    plant.scale.setScalar(0.25);
    plant.position.y = 0.1;
    plant.rotation.set(0, 0, 0);
    mark.visible = false;
  }

  // 初始即成熟的直接显示
  plant.scale.setScalar(0.25 + data.growth * 0.75);
  plant.position.y = 0.1 + (0.25 + data.growth * 0.75) * 0.35;
  if (data.state === 'ripe') mark.visible = true;

  return { data, update, reset, mesh: group };
}