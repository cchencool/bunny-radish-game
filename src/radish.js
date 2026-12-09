import * as THREE from 'three';

// 萝卜品种表
export const RADISH_TYPES = {
  red:    { name: '红萝卜', body: 0xe8443b, score: 10,  presses: 8,  growTime: 6,  scale: 1.0,  weight: 55 },
  purple: { name: '紫萝卜', body: 0x9c5fc4, score: 20,  presses: 12, growTime: 9,  scale: 1.05, weight: 25 },
  gold:   { name: '金萝卜', body: 0xffc53b, score: 50,  presses: 16, growTime: 12, scale: 1.1,  weight: 12 },
  king:   { name: '萝卜王', body: 0xff8fab, score: 100, presses: 24, growTime: 15, scale: 1.5,  weight: 8 },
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

export function createRadish(x, z) {
  const typeKey = pickType();
  const type = RADISH_TYPES[typeKey];
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const s = type.scale;

  // 每根萝卜颜色微差，避免完全重复
  const bodyColor = new THREE.Color(type.body).offsetHSL(
    (Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.06
  );

  // 萝卜身体：顶点色渐变（上部品种色 → 下部奶白），更有真实萝卜感
  const bodyGeo = new THREE.SphereGeometry(0.42 * s, 18, 14);
  bodyGeo.scale(1, 1.35, 1);
  {
    const pos = bodyGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const top = bodyColor;
    const cream = new THREE.Color(0xfff3e0);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const yNorm = pos.getY(i) / (0.42 * s * 1.35); // -1..1
      const t = THREE.MathUtils.smoothstep(yNorm, -0.55, -0.05); // 0=奶白 1=品种色
      c.copy(cream).lerp(top, t);
      // 加一点纵向条纹变化
      const stripe = 1 + Math.sin(Math.atan2(pos.getZ(i), pos.getX(i)) * 9) * 0.05;
      colors[i * 3] = c.r * stripe;
      colors[i * 3 + 1] = c.g * stripe;
      colors[i * 3 + 2] = c.b * stripe;
    }
    bodyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  const bodyMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  // 根部尖（奶白）
  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.14 * s, 0.5 * s, 10),
    new THREE.MeshLambertMaterial({ color: 0xfff3e0 })
  );
  tip.rotation.x = Math.PI;
  tip.position.y = -0.72 * s;
  body.add(tip);
  // 根纹环
  const ringMat = new THREE.MeshLambertMaterial({ color: bodyColor.clone().multiplyScalar(0.72) });
  for (const [ry, rr] of [[0.18, 0.37], [-0.08, 0.32]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr * s, 0.014 * s, 6, 20), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ry * s;
    body.add(ring);
  }

  const plant = new THREE.Group(); // 整体（身体+叶子），随生长缩放
  plant.add(body);

  // 叶子：茎 + 压扁的叶片，双层深浅绿
  const stemMat = new THREE.MeshLambertMaterial({ color: 0x3e7d22 });
  const bladeMats = [
    new THREE.MeshLambertMaterial({ color: 0x4c9a2a }),
    new THREE.MeshLambertMaterial({ color: 0x66b83a }),
  ];
  const leaves = [];
  const leafCount = typeKey === 'king' ? 8 : 6;
  for (let i = 0; i < leafCount; i++) {
    const leaf = new THREE.Group();
    const ang = (i / leafCount) * Math.PI * 2 + Math.random() * 0.4;
    const tilt = 0.35 + Math.random() * 0.35;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * s, 0.035 * s, 0.4 * s, 5), stemMat);
    stem.position.y = 0.2 * s;
    leaf.add(stem);
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.13 * s, 0.62 * s, 6), bladeMats[i % 2]);
    blade.scale.z = 0.4;
    blade.position.y = 0.62 * s;
    blade.castShadow = true;
    leaf.add(blade);
    // 叶尖小亮片
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.05 * s, 6, 5), bladeMats[(i + 1) % 2]);
    bud.position.y = 0.92 * s;
    leaf.add(bud);
    leaf.position.set(Math.cos(ang) * 0.12 * s, 0.5 * s, Math.sin(ang) * 0.12 * s);
    leaf.rotation.z = Math.cos(ang) * tilt;
    leaf.rotation.x = -Math.sin(ang) * tilt;
    plant.add(leaf);
    leaves.push(leaf);
  }

  // 土堆（圆丘状）
  const dirt = new THREE.Mesh(
    new THREE.SphereGeometry(0.6 * s, 14, 10),
    new THREE.MeshLambertMaterial({ color: 0x6f4a2d })
  );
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

  const data = {
    id: radishId++,
    typeKey,
    type,
    group,
    plant,
    leaves,
    mark,
    x, z,
    growth: 0,          // 0..1
    state: 'growing',   // growing | ripe | pulling | pulled | stolen
    pullProgress: 0,    // 0..1
    swayPhase: Math.random() * Math.PI * 2,
    regrowTimer: 0,
  };

  // 初始随机生长进度，避免开局全是小芽
  data.growth = 0.15 + Math.random() * 0.5;

  function update(dt, t) {
    // 已拔起（飞行动画中）/被偷走的萝卜：视觉由外部动画接管，这里不能覆盖其缩放与位置
    if (data.state === 'pulled' || data.state === 'stolen' || data.state === 'stolen-gone') return;
    if (data.state === 'growing') {
      bodyMat.emissiveIntensity = 0;
      data.growth = Math.min(1, data.growth + dt / (type.growTime * TUNING.growMult));
      if (data.growth >= 1) {
        data.state = 'ripe';
        mark.visible = true;
      }
    }
    const visScale = 0.25 + data.growth * 0.75;
    plant.scale.setScalar(visScale);
    plant.position.y = 0.1 + visScale * 0.35;

    if (data.state === 'ripe') {
      // 成熟后轻轻摇摆 + 标记浮动 + 品种色微光呼吸
      bodyMat.emissive.copy(bodyColor);
      bodyMat.emissiveIntensity = 0.10 + Math.sin(t * 3 + data.swayPhase) * 0.05;
      data.swayPhase += dt * 2.4;
      plant.rotation.z = Math.sin(data.swayPhase) * 0.07;
      mark.position.y = 1.7 * s + Math.sin(t * 3 + data.swayPhase) * 0.12;
      mark.material.opacity = 0.7 + Math.sin(t * 4) * 0.3;
    } else if (data.state === 'pulling') {
      // 被拉时剧烈晃动
      bodyMat.emissiveIntensity = 0.25;
      bodyMat.emissive.copy(bodyColor);
      data.swayPhase += dt * 22;
      plant.rotation.z = Math.sin(data.swayPhase) * 0.16 * (1 - data.pullProgress * 0.5);
      plant.position.y += 0.004 * data.pullProgress; // 慢慢被拔出
      mark.visible = false;
    } else if (data.state === 'pulled') {
      mark.visible = false;
      // 拔起动画由 main 处理（飞行消失），这里逐渐隐藏
    } else if (data.state === 'stolen') {
      mark.visible = false;
    }
  }

  function reset() {
    data.state = 'growing';
    data.growth = 0;
    data.pullProgress = 0;
    bodyMat.emissiveIntensity = 0;
    plant.visible = true;
    plant.scale.setScalar(0.25);
    plant.position.y = 0.1;
    plant.rotation.set(0, 0, 0); // 清除飞行动画残留的旋转
    mark.visible = false;
  }

  return { data, update, reset, mesh: group };
}