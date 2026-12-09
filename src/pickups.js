import * as THREE from 'three';
import { toonMat } from './theme.js';

// 道具：💧水滴（全场萝卜成熟） / ⭐化肥（8秒双倍得分） / ⏰时钟（+5秒）
const KINDS = {
  water:  { color: 0x339af0, label: '水滴' },
  fert:   { color: 0xffd43b, label: '化肥' },
  clock:  { color: 0xff8787, label: '时钟' },
};

function buildMesh(kind) {
  const g = new THREE.Group();
  const mat = toonMat(KINDS[kind].color, { emissive: KINDS[kind].color, emissiveIntensity: 0.25 });
  if (kind === 'water') {
    // 水滴形：球+锥
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), mat);
    ball.position.y = -0.05;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 12), mat);
    tip.position.y = 0.3;
    g.add(ball, tip);
  } else if (kind === 'fert') {
    // 星星
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat);
    star.scale.y = 1.4;
    g.add(star);
  } else {
    // 时钟：圆盘+指针
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 16), mat);
    disc.rotation.x = Math.PI / 2;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.2, 0.04), new THREE.MeshBasicMaterial({ color: 0x333333 }));
    hand.position.y = 0.08;
    disc.add(hand);
    g.add(disc);
  }
  // 光环
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.45, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

export function createPickupManager(scene) {
  const pickups = [];
  let spawnTimer = 4;

  function spawn() {
    const kinds = Object.keys(KINDS);
    // 时钟出现概率低一些
    const pool = ['water', 'water', 'fert', 'fert', 'clock'];
    const kind = pool[Math.floor(Math.random() * pool.length)];
    const mesh = buildMesh(kind);
    const x = -12 + Math.random() * 24;
    const z = -9 + Math.random() * 18;
    mesh.position.set(x, 0.9, z);
    scene.add(mesh);
    pickups.push({ kind, mesh, x, z, life: 12, phase: Math.random() * 6 });
  }

  function update(dt, t, onCollect) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && pickups.length < 3) {
      spawn();
      spawnTimer = 6 + Math.random() * 6;
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= dt;
      p.mesh.position.y = 0.9 + Math.sin(t * 2.5 + p.phase) * 0.15;
      p.mesh.rotation.y += dt * 2;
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

  return { update, checkCollision, collect, clear };
}