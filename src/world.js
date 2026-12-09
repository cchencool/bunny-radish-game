import * as THREE from 'three';
import { toonMat, addOutline, THEME, sunTex, petalTex } from './theme.js';

export const FIELD = { minX: -13, maxX: 13, minZ: -10, maxZ: 10 }; // 菜园边界
export const BASKET_POS = new THREE.Vector3(12, 0, 8.6); // 兔篮位置

// 程序化噪点纹理（草地 / 泥土），避免纯色塑料感
function makeNoiseTexture(base, speckA, speckB, count = 2200, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? speckA : speckB;
    const s = 1 + Math.random() * 2.5;
    ctx.globalAlpha = 0.25 + Math.random() * 0.4;
    ctx.fillRect(Math.random() * size, Math.random() * size, s, s * (0.6 + Math.random()));
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// 构建场景：天空、草地、菜地、栅栏、云朵、小花、太阳
export function buildWorld(scene) {
  // 天空渐变背景
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 2; skyCanvas.height = 256;
  const g2d = skyCanvas.getContext('2d');
  const grad = g2d.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#3fa9f5');
  grad.addColorStop(0.55, '#8fd8ff');
  grad.addColorStop(1, '#dff4ff');
  g2d.fillStyle = grad;
  g2d.fillRect(0, 0, 2, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  scene.background = skyTex;
  scene.fog = new THREE.Fog(0xcde9ff, 40, 90);

  // 灯光
  const hemi = new THREE.HemisphereLight(0xffffff, 0xa8c090, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4d6, 1.5);
  sun.position.set(14, 22, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 22;
  sun.shadow.camera.bottom = -22;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  // 草地（噪点纹理，高饱和）
  const grassTex = makeNoiseTexture('#74c94e', '#5aae3c', '#8bdc60');
  grassTex.repeat.set(26, 26);
  const grass = new THREE.Mesh(
    new THREE.CircleGeometry(60, 48),
    toonMat(THEME.white, { map: grassTex })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  scene.add(grass);

  // 中央泥土种植区（噪点纹理）
  const soilTex = makeNoiseTexture('#9c6b43', '#85583a', '#b07c50');
  soilTex.repeat.set(7, 6);
  const soil = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.18, 22),
    toonMat(THEME.white, { map: soilTex })
  );
  soil.position.y = 0.02;
  soil.receiveShadow = true;
  scene.add(soil);

  // 田垄（隆起的深色土垄，带纹理）
  const ridgeTex = makeNoiseTexture('#7d5334', '#6a462c', '#8f6240');
  ridgeTex.repeat.set(14, 1);
  const ridgeMat = toonMat(THEME.white, { map: ridgeTex });
  for (let z = -8; z <= 8; z += 4) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(26, 0.14, 1.7), ridgeMat);
    ridge.position.set(0, 0.12, z);
    ridge.receiveShadow = true;
    scene.add(ridge);
    // 垄边圆角感：顶面加一条更深的湿土线
    const wet = new THREE.Mesh(
      new THREE.BoxGeometry(26, 0.02, 0.5),
      toonMat(THEME.soilWet)
    );
    wet.position.set(0, 0.2, z);
    scene.add(wet);
  }

  // 白色栅栏
  const fenceGroup = new THREE.Group();
  const fenceMat = toonMat(0xfffaf0);
  const postGeo = new THREE.BoxGeometry(0.22, 1.1, 0.22);
  const railGeo = new THREE.BoxGeometry(1, 0.12, 0.1);
  function addFenceRun(x1, z1, x2, z2) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const n = Math.round(len / 1.6);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const post = new THREE.Mesh(postGeo, fenceMat);
      post.position.set(x1 + dx * t, 0.55, z1 + dz * t);
      post.castShadow = true;
      fenceGroup.add(post);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 4), fenceMat);
      tip.position.set(x1 + dx * t, 1.2, z1 + dz * t);
      tip.rotation.y = Math.PI / 4;
      fenceGroup.add(tip);
    }
    for (const h of [0.42, 0.85]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.1), fenceMat);
      rail.position.set((x1 + x2) / 2, h, (z1 + z2) / 2);
      rail.rotation.y = Math.atan2(-dz, dx); // BoxGeometry 长度沿 x 轴，旋转到 (dx,dz) 方向
      rail.castShadow = true;
      fenceGroup.add(rail);
    }
  }
  const FX = 15.5, FZ = 12.5;
  addFenceRun(-FX, -FZ, FX, -FZ);
  addFenceRun(-FX, FZ, FX, FZ);
  addFenceRun(-FX, -FZ, -FX, FZ);
  addFenceRun(FX, -FZ, FX, FZ);
  scene.add(fenceGroup);

  // 云朵
  const clouds = [];
  const cloudMat = toonMat(0xffffff);
  for (let i = 0; i < 7; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(Math.random() * 3);
    for (let p = 0; p < puffs; p++) {
      const s = 1 + Math.random() * 1.6;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(s, 10, 8), cloudMat);
      puff.position.set(p * 1.7 - puffs * 0.8, Math.random() * 0.5, Math.random() * 0.8);
      puff.scale.y = 0.65;
      cloud.add(puff);
    }
    // 云只放在场地后方的天空带（z<-20），相机从 +z 方向看，永远挡不到菜地
    cloud.position.set(-45 + Math.random() * 90, 10 + Math.random() * 8, -50 + Math.random() * 30);
    cloud.userData.speed = 0.3 + Math.random() * 0.5;
    scene.add(cloud);
    clouds.push(cloud);
  }

  // 小花 & 石头装饰（边界外）
  const flowerColors = [0xff8787, 0xffd43b, 0xda77f2, 0xffa8a8, 0x74c0fc];
  const stemMat = toonMat(THEME.leafDark);
  for (let i = 0; i < 60; i++) {
    const ang = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 22;
    const x = Math.cos(ang) * r, z = Math.sin(ang) * r;
    const flower = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5), stemMat);
    stem.position.y = 0.25;
    flower.add(stem);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 6),
      toonMat(flowerColors[i % flowerColors.length])
    );
    head.position.y = 0.55;
    flower.add(head);
    flower.position.set(x, 0, z);
    scene.add(flower);
  }

  // 漫画太阳（带放射光线）
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex(), transparent: true, depthWrite: false }));
  sunDisc.scale.set(16, 16, 1);
  sunDisc.position.set(30, 26, -40);
  scene.add(sunDisc);

  // 蝴蝶
  const butterflies = [];
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Group();
    const wingMat = new THREE.MeshBasicMaterial({ color: flowerColors[(i * 2) % flowerColors.length], side: THREE.DoubleSide, transparent: true, opacity: 0.9 });
    const wingGeo = new THREE.CircleGeometry(0.12, 8);
    const w1 = new THREE.Mesh(wingGeo, wingMat);
    const w2 = new THREE.Mesh(wingGeo, wingMat);
    w1.position.x = -0.1; w2.position.x = 0.1;
    b.add(w1, w2);
    b.position.set(-12 + Math.random() * 24, 1.2 + Math.random(), -8 + Math.random() * 16);
    b.userData = { t: Math.random() * 100, w1, w2, cx: b.position.x, cz: b.position.z };
    scene.add(b);
    butterflies.push(b);
  }

  // ---- 树木（场外点缀） ----
  const trunkMat = toonMat(THEME.wood);
  const leafMats = [
    toonMat(0x4f9d3a),
    toonMat(0x63b44a),
    toonMat(0x3f8a2e),
  ];
  function makeTree(x, z, s = 1) {
    const tree = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * s, 0.4 * s, 2.2 * s, 8), trunkMat);
    trunk.position.y = 1.1 * s;
    trunk.castShadow = true;
    addOutline(trunk, 0.03);
    tree.add(trunk);
    const blobs = [
      [0, 2.6, 0, 1.5], [-0.9, 2.1, 0.3, 1.0], [0.8, 2.2, -0.4, 1.1], [0.2, 3.4, 0.2, 1.0],
    ];
    blobs.forEach(([bx, by, bz, br], i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(br * s, 12, 10), leafMats[i % leafMats.length]);
      b.position.set(bx * s, by * s, bz * s);
      b.scale.y = 0.85;
      b.castShadow = true;
      addOutline(b, 0.035);
      tree.add(b);
    });
    tree.position.set(x, 0, z);
    scene.add(tree);
    return tree;
  }
  makeTree(-20, -6, 1.5); makeTree(-22, 4, 1.2); makeTree(20, -8, 1.4);
  makeTree(22, 6, 1.1); makeTree(-18, 14, 1.3); makeTree(18, 15, 1.2); makeTree(0, -18, 1.6);

  // ---- 木牌 ----
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256; signCanvas.height = 128;
  const sctx = signCanvas.getContext('2d');
  sctx.fillStyle = '#b0793f';
  sctx.fillRect(0, 0, 256, 128);
  sctx.fillStyle = '#8f5f2e';
  for (let i = 0; i < 5; i++) sctx.fillRect(0, i * 26 + 8, 256, 3);
  sctx.font = 'bold 52px "PingFang SC", sans-serif';
  sctx.textAlign = 'center'; sctx.textBaseline = 'middle';
  sctx.fillStyle = '#fff6e0';
  sctx.fillText('🥕 萝卜园', 128, 66);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 8), trunkMat);
  post.position.y = 0.75;
  post.castShadow = true;
  sign.add(post);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.9, 0.95, 0.1),
    [trunkMat, trunkMat, trunkMat, trunkMat,
     toonMat(THEME.white, { map: signTex }), trunkMat]
  );
  board.position.y = 1.55;
  board.rotation.x = -0.08;
  board.castShadow = true;
  sign.add(board);
  sign.position.set(-12.6, 0, 10.6);
  sign.rotation.y = 0.5;
  scene.add(sign);

  // ---- 兔篮（拔好的萝卜飞这里） ----
  const basket = new THREE.Group();
  const weaveMat = toonMat(THEME.wood);
  const basketBody = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.55, 0.7, 14, 1, true), weaveMat);
  basketBody.position.y = 0.35;
  basketBody.castShadow = true;
  addOutline(basketBody, 0.025);
  basket.add(basketBody);
  const basketBottom = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), weaveMat);
  basketBottom.rotation.x = -Math.PI / 2;
  basketBottom.position.y = 0.02;
  basket.add(basketBottom);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 8, 20), toonMat(THEME.woodDark));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.7;
  basket.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.06, 8, 20, Math.PI), toonMat(THEME.woodDark));
  handle.position.y = 0.7;
  basket.add(handle);
  // 篮子里露出的萝卜头
  const peekColors = [0xe8443b, 0x9c5fc4, 0xffc53b];
  peekColors.forEach((col, i) => {
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), toonMat(col));
    head.scale.y = 1.2;
    const ang = (i / 3) * Math.PI * 2;
    head.position.set(Math.cos(ang) * 0.3, 0.75, Math.sin(ang) * 0.3);
    basket.add(head);
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), toonMat(THEME.leaf));
    leaf.position.set(Math.cos(ang) * 0.3, 1.1, Math.sin(ang) * 0.3);
    basket.add(leaf);
  });
  basket.position.copy(BASKET_POS);
  scene.add(basket);

  // ---- 太阳光晕 ----
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gctx = glowCanvas.getContext('2d');
  const rg = gctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,240,180,0.9)');
  rg.addColorStop(0.4, 'rgba(255,220,130,0.35)');
  rg.addColorStop(1, 'rgba(255,220,130,0)');
  gctx.fillStyle = rg;
  gctx.fillRect(0, 0, 128, 128);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: new THREE.CanvasTexture(glowCanvas),
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  }));
  glow.scale.set(22, 22, 1);
  glow.position.copy(sunDisc.position);
  scene.add(glow);

  // ---- InstancedMesh 草簇 & 碎石（场外氛围） ----
  const tuftGeo = new THREE.ConeGeometry(0.07, 0.42, 5);
  tuftGeo.translate(0, 0.21, 0);
  const tufts = new THREE.InstancedMesh(tuftGeo, toonMat(THEME.leaf), 240);
  const pebbleGeo = new THREE.SphereGeometry(0.14, 8, 6);
  pebbleGeo.scale(1, 0.6, 1);
  const pebbles = new THREE.InstancedMesh(pebbleGeo, toonMat(0x9aa0a6), 40);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 240; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 17 + Math.random() * 16;
    dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    dummy.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3);
    dummy.scale.setScalar(0.7 + Math.random() * 0.9);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
  }
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 16.5 + Math.random() * 18;
    dummy.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.setScalar(0.6 + Math.random() * 1.1);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  }
  tufts.instanceMatrix.needsUpdate = true;
  pebbles.instanceMatrix.needsUpdate = true;
  scene.add(tufts, pebbles);

  // ---- 飘落花瓣 ----
  const PETALS = 60;
  const petalPos = new Float32Array(PETALS * 3);
  const petalSeed = [];
  for (let i = 0; i < PETALS; i++) {
    petalSeed.push({
      x: -20 + Math.random() * 40, y: Math.random() * 8, z: -16 + Math.random() * 32,
      sp: 0.4 + Math.random() * 0.5, ph: Math.random() * 6,
    });
    petalPos[i * 3] = petalSeed[i].x;
    petalPos[i * 3 + 1] = petalSeed[i].y;
    petalPos[i * 3 + 2] = petalSeed[i].z;
  }
  const petalGeo = new THREE.BufferGeometry();
  petalGeo.setAttribute('position', new THREE.BufferAttribute(petalPos, 3));
  const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({
    map: petalTex(), size: 0.32, transparent: true, depthWrite: false, opacity: 0.9,
  }));
  scene.add(petals);

  function update(dt, t) {
    // 花瓣飘落循环
    for (let i = 0; i < PETALS; i++) {
      const p = petalSeed[i];
      p.y -= p.sp * dt;
      p.x += Math.sin(t * 0.8 + p.ph) * dt * 0.6;
      if (p.y < 0.1) {
        p.y = 7 + Math.random() * 3;
        p.x = -20 + Math.random() * 40;
        p.z = -16 + Math.random() * 32;
      }
      petalPos[i * 3] = p.x;
      petalPos[i * 3 + 1] = p.y;
      petalPos[i * 3 + 2] = p.z;
    }
    petalGeo.attributes.position.needsUpdate = true;

    for (const c of clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 45) c.position.x = -45;
    }
    for (const b of butterflies) {
      const u = b.userData;
      u.t += dt;
      b.position.x = u.cx + Math.sin(u.t * 0.7) * 4;
      b.position.z = u.cz + Math.cos(u.t * 0.5) * 3;
      b.position.y = 1.4 + Math.sin(u.t * 2.1) * 0.4;
      const flap = Math.sin(u.t * 18) * 0.9;
      u.w1.rotation.y = flap;
      u.w2.rotation.y = -flap;
      b.rotation.y = Math.atan2(Math.cos(u.t * 0.7) * 4 * 0.7, -Math.sin(u.t * 0.5) * 3 * 0.5);
    }
  }

  return { update };
}