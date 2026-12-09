import * as THREE from 'three';
import { puffTex, starTex, dirtTex } from './theme.js';

// 漫画风粒子系统：sprite 池，泥土爆发 / 星星闪光 / 烟团
const KIND_TEX = {
  dirt: dirtTex,
  star: () => starTex('#ffd43b'),
  redstar: () => starTex('#ff6b6b'),
  puff: puffTex,
};

export function createFx(scene, poolSize = 80) {
  const sprites = [];
  const active = [];

  for (let i = 0; i < poolSize; i++) {
    const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    scene.add(sp);
    sprites.push({
      sp, mat,
      vel: new THREE.Vector3(),
      life: 0, maxLife: 1, size: 0.3, gravity: 7, spin: 0,
    });
  }

  function emit(kind, pos, count = 8, opts = {}) {
    const texFn = KIND_TEX[kind] || puffTex;
    const tex = texFn();
    let emitted = 0;
    for (const p of sprites) {
      if (emitted >= count) break;
      if (p.life > 0) continue;
      emitted++;
      p.mat.map = tex;
      p.mat.needsUpdate = true;
      p.sp.visible = true;
      p.sp.position.copy(pos);
      const ang = Math.random() * Math.PI * 2;
      const speed = (opts.speed ?? 2.2) * (0.5 + Math.random() * 0.8);
      p.vel.set(Math.cos(ang) * speed, (opts.up ?? 2.6) * (0.6 + Math.random() * 0.7), Math.sin(ang) * speed);
      p.maxLife = p.life = (opts.life ?? 0.6) * (0.7 + Math.random() * 0.6);
      p.size = (opts.size ?? 0.35) * (0.7 + Math.random() * 0.7);
      p.gravity = opts.gravity ?? 7;
      p.spin = (Math.random() - 0.5) * 6;
      p.mat.rotation = Math.random() * Math.PI;
      active.push(p);
    }
    return emitted;
  }

  function update(dt) {
    for (let i = active.length - 1; i >= 0; i--) {
      const p = active[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.sp.visible = false;
        active.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.sp.position.addScaledVector(p.vel, dt);
      p.mat.rotation += p.spin * dt;
      const k = p.life / p.maxLife; // 1 → 0
      p.mat.opacity = Math.min(1, k * 2.2);
      const grow = 1 - k;
      const sc = p.size * (0.4 + grow * 0.9);
      p.sp.scale.set(sc, sc, 1);
    }
  }

  function clear() {
    for (const p of active) p.sp.visible = false;
    active.length = 0;
  }

  return { emit, update, clear, count: () => active.length };
}