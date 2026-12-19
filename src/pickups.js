import * as THREE from 'three';

// 道具：💧水滴 / ⭐化肥 /  时钟 / 🪏铁锹 / 👟跳跳鞋 / 🧲磁铁 / ⏳沙漏 / ☂️保护伞
// 后五种进装备格（最多 2 件），水滴/化肥/时钟/塞子为即拾即用
// 漫画风矢量图标 sprite，一眼可辨
const KINDS = {
  water: '水滴', fert: '化肥', clock: '时钟',
  shovel: '铁锹', shoes: '跳跳鞋', magnet: '磁铁', hourglass: '沙漏', umbrella: '保护伞',
};
// 可装备道具（进装备格）
export const EQUIP_KINDS = ['shovel', 'shoes', 'magnet', 'hourglass', 'umbrella'];
export const ITEM_META = {
  shovel: { name: '铁锹', icon: '锹', dur: 10, desc: '拔取速度 ×1.7' },
  shoes: { name: '跳跳鞋', icon: '鞋', dur: 8, desc: '移动速度 +45%' },
  magnet: { name: '磁铁', icon: '磁', dur: 8, desc: '吸走身边成熟萝卜' },
  hourglass: { name: '沙漏', icon: '漏', dur: 8, desc: '鼹鼠慢动作' },
  umbrella: { name: '保护伞', icon: '伞', dur: 8, desc: '鼹鼠偷不动萝卜' },
};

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

function drawShovel(ctx, s) {
  const r = s * 0.32;
  ctx.translate(s / 2, s / 2);
  ctx.rotate(-0.5);
  ctx.lineJoin = 'round';
  // 柄
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.lineTo(0, r * 0.35);
  ctx.lineWidth = s * 0.09;
  ctx.strokeStyle = '#b0793f';
  ctx.stroke();
  ctx.lineWidth = s * 0.045;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 握把 T 形
  ctx.beginPath();
  ctx.moveTo(-r * 0.4, -r * 1.25);
  ctx.lineTo(r * 0.4, -r * 1.25);
  ctx.lineWidth = s * 0.1;
  ctx.strokeStyle = '#8f5f2e';
  ctx.stroke();
  ctx.lineWidth = s * 0.045;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 铲头
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, r * 0.3);
  ctx.lineTo(r * 0.55, r * 0.3);
  ctx.quadraticCurveTo(r * 0.62, r * 1.05, 0, r * 1.3);
  ctx.quadraticCurveTo(-r * 0.62, r * 1.05, -r * 0.55, r * 0.3);
  ctx.closePath();
  ctx.fillStyle = '#9aa7b4';
  ctx.fill();
  ctx.lineWidth = s * 0.055;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 高光
  ctx.beginPath();
  ctx.moveTo(-r * 0.25, r * 0.5);
  ctx.quadraticCurveTo(-r * 0.3, r * 0.85, -r * 0.08, r * 1.05);
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.lineWidth = s * 0.05;
  ctx.stroke();
}

function drawShoes(ctx, s) {
  const r = s * 0.34;
  ctx.translate(s / 2, s / 2 + s * 0.05);
  ctx.lineJoin = 'round';
  // 鞋底
  ctx.beginPath();
  ctx.moveTo(-r * 1.05, r * 0.55);
  ctx.lineTo(r * 1.05, r * 0.55);
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.lineWidth = s * 0.045;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 鞋面
  ctx.beginPath();
  ctx.moveTo(-r * 1.0, r * 0.5);
  ctx.lineTo(-r * 0.95, -r * 0.35);
  ctx.quadraticCurveTo(-r * 0.5, -r * 0.75, -r * 0.1, -r * 0.2);
  ctx.quadraticCurveTo(r * 0.5, r * 0.15, r * 1.0, r * 0.2);
  ctx.lineTo(r * 1.0, r * 0.5);
  ctx.closePath();
  ctx.fillStyle = '#ff6b6b';
  ctx.fill();
  ctx.lineWidth = s * 0.055;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 鞋带
  ctx.lineWidth = s * 0.04;
  ctx.beginPath();
  ctx.moveTo(-r * 0.55, -r * 0.28); ctx.lineTo(-r * 0.15, -r * 0.42);
  ctx.moveTo(-r * 0.45, 0); ctx.lineTo(-r * 0.05, -r * 0.14);
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  // 弹跳线
  ctx.strokeStyle = '#ffd43b';
  ctx.lineWidth = s * 0.05;
  for (const [x, y] of [[-r * 1.2, -r * 0.7], [r * 0.9, -r * 0.9]]) {
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + r * 0.25, y - r * 0.3);
    ctx.stroke();
  }
}

function drawMagnet(ctx, s) {
  const r = s * 0.3;
  ctx.translate(s / 2, s / 2 - s * 0.02);
  ctx.lineCap = 'round';
  // U 形磁体
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.85, Math.PI, 0, false);
  ctx.lineWidth = s * 0.22;
  ctx.strokeStyle = '#e03131';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, 0); ctx.lineTo(-r * 0.85, r * 0.7);
  ctx.moveTo(r * 0.85, 0); ctx.lineTo(r * 0.85, r * 0.7);
  ctx.stroke();
  // 磁极脚
  ctx.lineWidth = s * 0.22;
  ctx.strokeStyle = '#ced4da';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, r * 0.45); ctx.lineTo(-r * 0.85, r * 0.8);
  ctx.moveTo(r * 0.85, r * 0.45); ctx.lineTo(r * 0.85, r * 0.8);
  ctx.stroke();
  // 吸力波
  ctx.strokeStyle = '#4dabf7';
  ctx.lineWidth = s * 0.045;
  for (const rr of [r * 1.25, r * 1.55]) {
    ctx.beginPath();
    ctx.arc(0, r * 0.5, rr, Math.PI * 0.25, Math.PI * 0.75, false);
    ctx.stroke();
  }
}

function drawHourglass(ctx, s) {
  const r = s * 0.3;
  ctx.translate(s / 2, s / 2);
  ctx.lineJoin = 'round';
  // 上下框
  ctx.lineWidth = s * 0.09;
  ctx.strokeStyle = '#8f5f2e';
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, -r * 1.15); ctx.lineTo(r * 0.9, -r * 1.15);
  ctx.moveTo(-r * 0.9, r * 1.15); ctx.lineTo(r * 0.9, r * 1.15);
  ctx.stroke();
  // 玻璃
  ctx.beginPath();
  ctx.moveTo(-r * 0.7, -r * 1.0);
  ctx.lineTo(r * 0.7, -r * 1.0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.moveTo(-r * 0.7, r * 1.0);
  ctx.lineTo(r * 0.7, r * 1.0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fill();
  ctx.lineWidth = s * 0.05;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 沙
  ctx.beginPath();
  ctx.moveTo(-r * 0.45, -r * 0.75);
  ctx.lineTo(r * 0.45, -r * 0.75);
  ctx.lineTo(0, -r * 0.08);
  ctx.closePath();
  ctx.fillStyle = '#ffd43b';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, r * 0.92);
  ctx.lineTo(r * 0.5, r * 0.92);
  ctx.lineTo(0, r * 0.3);
  ctx.closePath();
  ctx.fill();
}

function drawUmbrella(ctx, s) {
  const r = s * 0.34;
  ctx.translate(s / 2, s / 2 - s * 0.04);
  ctx.lineJoin = 'round';
  // 伞面
  ctx.beginPath();
  ctx.moveTo(-r * 1.15, r * 0.1);
  ctx.quadraticCurveTo(0, -r * 1.35, r * 1.15, r * 0.1);
  // 伞边波浪
  ctx.quadraticCurveTo(r * 0.75, -r * 0.12, r * 0.38, r * 0.1);
  ctx.quadraticCurveTo(0, -r * 0.12, -r * 0.38, r * 0.1);
  ctx.quadraticCurveTo(-r * 0.75, -r * 0.12, -r * 1.15, r * 0.1);
  ctx.closePath();
  ctx.fillStyle = '#4dabf7';
  ctx.fill();
  ctx.lineWidth = s * 0.055;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 伞杆 + 弯把
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.lineTo(0, r * 0.85);
  ctx.quadraticCurveTo(0, r * 1.25, -r * 0.35, r * 1.15);
  ctx.lineWidth = s * 0.07;
  ctx.strokeStyle = '#8f5f2e';
  ctx.stroke();
  ctx.lineWidth = s * 0.04;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 雨滴
  ctx.fillStyle = '#74c0fc';
  for (const [x, y] of [[-r * 1.0, r * 0.7], [r * 1.05, r * 0.85]]) {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }
}

const DRAW = {
  water: drawWater, fert: drawFert, clock: drawClock,
  shovel: drawShovel, shoes: drawShoes, magnet: drawMagnet,
  hourglass: drawHourglass, umbrella: drawUmbrella,
};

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
  // 持续模式：道具不过期、同屏满额就停刷新
  // 道具丰度 rich：low=少（同屏最多 3、刷新更慢）| normal=正常（默认，调整道具量之前的状态）| high=多（装备类加权多刷）
  let expire = true;
  let cap = 4;
  let rich = 'normal';
  const BASE_POOL = ['water', 'water', 'fert', 'fert', 'clock', 'clock',
    'shovel', 'shoes', 'magnet', 'hourglass', 'umbrella'];
  // 高档位：铲子/跳跳鞋各 +2、磁铁仅 +1（磁铁出率从 ~18% 降到 ~12%，避免一直吸铁）
  function poolFor() {
    return rich === 'high' ? BASE_POOL.concat(['shovel', 'shovel', 'shoes', 'shoes', 'magnet']) : BASE_POOL;
  }
  function configure(opts) {
    expire = opts.expire !== false;
    rich = ['low', 'normal', 'high'].includes(opts.rich) ? opts.rich : (opts.boost ? 'high' : 'normal');
    cap = opts.cap || (rich === 'low' ? 3 : 4);
  }

  function spawn(forceKind, px, pz) {
    const pool = poolFor();
    const kind = forceKind || pool[Math.floor(Math.random() * pool.length)];
    const mesh = buildMesh(kind);
    const x = px !== undefined ? px : -12 + Math.random() * 24;
    const z = pz !== undefined ? pz : -9 + Math.random() * 18;
    mesh.position.set(x, 1.1, z);
    scene.add(mesh);
    pickups.push({ kind, mesh, x, z, life: expire ? 12 : Infinity, phase: Math.random() * 6 });
  }

  function update(dt, t, onCollect) {
    spawnTimer -= dt;
    // 场上无道具时保证 3s 内必刷下一个，不出现长时间空场
    if (pickups.length === 0 && spawnTimer > 3) spawnTimer = 1 + Math.random() * 2;
    // 同屏最多 cap 个；持续模式下未捡满 cap 个前持续刷新，满额则停刷
    if (spawnTimer <= 0 && pickups.length < cap) {
      spawn();
      // 少档位刷新更慢（8-14s），正常/多档位 5-10s
      spawnTimer = rich === 'low' ? 8 + Math.random() * 6 : 5 + Math.random() * 5;
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      if (expire) p.life -= dt;
      p.mesh.position.y = 1.1 + Math.sin(t * 2.5 + p.phase) * 0.15;
      p.mesh.userData.ring.scale.setScalar(1 + Math.sin(t * 3 + p.phase) * 0.12);
      if (p.life <= 0) {
        scene.remove(p.mesh);
        pickups.splice(i, 1);
        continue;
      }
      // 即将消失时闪烁
      if (expire && p.life < 3) p.mesh.visible = Math.floor(p.life * 6) % 2 === 0;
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

  return {
    update, checkCollision, collect, clear, spawn, configure, list: pickups,
    // 测试/调试：当前丰度配置与池构成（确定性断言用）
    get settings() {
      const pool = poolFor();
      return { rich, cap, expire, pool: pool.length, magnets: pool.filter(k => k === 'magnet').length };
    },
  };
}
