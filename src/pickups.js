import * as THREE from 'three';

// 道具：💧水滴（全场萝卜成熟） / ⭐化肥（8秒双倍得分） / ⏰时钟（+5秒）
// 漫画风矢量图标 sprite，一眼可辨
const KINDS = { water: '水滴', fert: '化肥', clock: '时钟' };

const INK = '#2b2320';

function drawWater(ctx, s) {
  const r = s * 0.30;
  ctx.translate(s / 2, s / 2 + s * 0.06);
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.5);
  ctx.bezierCurveTo(r * 0.95, -r * 0.3, r * 1.0, r * 0.6, 0, r * 1.0);
  ctx.bezierCurveTo(-r * 1.0, r * 0.6, -r * 0.95, -r * 0.3, 0, -r * 1.5);
  ctx.closePath();
  ctx.fillStyle = '#4dabf7';
  ctx.fill();
  ctx.lineWidth = s * 0.055;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 高光
  ctx.beginPath();
  ctx.ellipse(-r * 0.32, r * 0.28, r * 0.16, r * 0.3, 0.35, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
}

function drawFert(ctx, s) {
  const r = s * 0.32;
  ctx.translate(s / 2, s / 2 + s * 0.04);
  // 麻袋
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.25);
  ctx.bezierCurveTo(-r * 1.0, r * 0.55, -r * 0.65, r * 0.98, 0, r * 0.98);
  ctx.bezierCurveTo(r * 0.65, r * 0.98, r * 1.0, r * 0.55, r * 0.72, -r * 0.25);
  ctx.lineTo(r * 0.38, -r * 0.6);
  ctx.bezierCurveTo(r * 0.55, -r * 1.0, -r * 0.55, -r * 1.0, -r * 0.38, -r * 0.6);
  ctx.closePath();
  ctx.fillStyle = '#e2b077';
  ctx.fill();
  ctx.lineWidth = s * 0.055;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 扎口
  ctx.beginPath();
  ctx.moveTo(-r * 0.38, -r * 0.58);
  ctx.quadraticCurveTo(0, -r * 0.42, r * 0.38, -r * 0.58);
  ctx.stroke();
  // 正面绿叶标记
  ctx.beginPath();
  ctx.ellipse(0, r * 0.28, r * 0.26, r * 0.46, 0.45, 0, Math.PI * 2);
  ctx.fillStyle = '#58c445';
  ctx.fill();
  ctx.lineWidth = s * 0.04;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, r * 0.62);
  ctx.quadraticCurveTo(r * 0.1, r * 0.25, r * 0.28, -r * 0.05);
  ctx.strokeStyle = '#2f7d22';
  ctx.stroke();
  // 闪光粒子
  ctx.fillStyle = '#ffd43b';
  ctx.strokeStyle = INK;
  for (const [x, y, sr] of [[-r * 1.15, -r * 0.7, r * 0.16], [r * 1.15, -r * 0.5, r * 0.13], [r * 0.95, r * 0.75, r * 0.1]]) {
    ctx.beginPath();
    ctx.moveTo(x, y - sr);
    ctx.quadraticCurveTo(x, y, x + sr, y);
    ctx.quadraticCurveTo(x, y, x, y + sr);
    ctx.quadraticCurveTo(x, y, x - sr, y);
    ctx.quadraticCurveTo(x, y, x, y - sr);
    ctx.fill();
  }
}

function drawClock(ctx, s) {
  const r = s * 0.30;
  ctx.translate(s / 2, s / 2 + s * 0.04);
  ctx.lineJoin = 'round';
  // 耳朵铃铛
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(side * r * 0.62, -r * 0.85, r * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd43b';
    ctx.fill();
    ctx.lineWidth = s * 0.05;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  // 支脚
  ctx.lineWidth = s * 0.06;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, r * 0.8); ctx.lineTo(-r * 0.8, r * 1.15);
  ctx.moveTo(r * 0.55, r * 0.8); ctx.lineTo(r * 0.8, r * 1.15);
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 表盘
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.0, 0, Math.PI * 2);
  ctx.fillStyle = '#fff8ec';
  ctx.fill();
  ctx.lineWidth = s * 0.06;
  ctx.stroke();
  // 刻度
  ctx.lineWidth = s * 0.03;
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
    ctx.lineTo(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  // 指针
  ctx.lineWidth = s * 0.055;
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(0, -r * 0.55);
  ctx.moveTo(0, 0); ctx.lineTo(r * 0.4, r * 0.12);
  ctx.strokeStyle = '#e03131';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.03, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
}

const DRAW = { water: drawWater, fert: drawFert, clock: drawClock };

let _texCache = {};
function iconTexture(kind) {
  if (!_texCache[kind]) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    DRAW[kind](c.getContext('2d'), 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    _texCache[kind] = tex;
  }
  return _texCache[kind];
}

function buildMesh(kind) {
  const g = new THREE.Group();
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({
    map: iconTexture(kind), transparent: true, depthWrite: false,
  }));
  spr.scale.set(0.95, 0.95, 1);
  spr.position.y = 0.15;
  g.add(spr);
  // 地面光环
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.55;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

export function createPickupManager(scene) {
  const pickups = [];
  let spawnTimer = 4;

  function spawn(forceKind, px, pz) {
    const pool = ['water', 'water', 'fert', 'fert', 'clock', 'clock'];
    const kind = forceKind || pool[Math.floor(Math.random() * pool.length)];
    const mesh = buildMesh(kind);
    const x = px !== undefined ? px : -12 + Math.random() * 24;
    const z = pz !== undefined ? pz : -9 + Math.random() * 18;
    mesh.position.set(x, 1.1, z);
    scene.add(mesh);
    pickups.push({ kind, mesh, x, z, life: 12, phase: Math.random() * 6 });
  }

  function update(dt, t, onCollect) {
    spawnTimer -= dt;
    // 道具更密集：同屏最多 4 个，5~10 秒刷一个
    if (spawnTimer <= 0 && pickups.length < 4) {
      spawn();
      spawnTimer = 5 + Math.random() * 5;
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.mesh.position.y = 1.1 + Math.sin(t * 2.5 + p.phase) * 0.15;
      p.mesh.userData.ring.scale.setScalar(1 + Math.sin(t * 3 + p.phase) * 0.12);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        pickups.splice(i, 1);
        continue;
      }
      // 即将消失时闪烁
      if (p.life < 3) p.mesh.visible = Math.floor(p.life * 6) % 2 === 0;
      if (p.near) onCollect(p.kind, p);
    }
  }

  // 每帧由 main 检查碰撞并标记 near
  function checkCollision(bunnyPos, radius = 1.0) {
    for (const p of pickups) {
      const d = Math.hypot(p.x - bunnyPos.x, p.z - bunnyPos.z);
      p.near = d < radius;
    }
  }

  function collect(p) {
    const idx = pickups.indexOf(p);
    if (idx >= 0) {
      scene.remove(p.mesh);
      pickups.splice(idx, 1);
    }
  }

  function clear() {
    for (const p of pickups) scene.remove(p.mesh);
    pickups.length = 0;
    spawnTimer = 4;
  }

  return { update, checkCollision, collect, clear, spawn, list: pickups };
}