import * as THREE from 'three';
import { toonMat, addOutline, THEME } from './theme.js';

// 小兔造型风格表：头身比例 + 五官大小 + 服装配件
export const BUNNY_STYLES = {
  classic: { name: '经典', head: 1.0, body: 1.0, eye: 1.0, cheek: 1.0, costume: null },
  chibi:   { name: 'Q版', head: 1.3, body: 0.85, eye: 1.35, cheek: 1.3, costume: null },
  overall: { name: '背带裤', head: 1.15, body: 0.95, eye: 1.15, cheek: 1.1, costume: 'overall' },
  ribbon:  { name: '蝴蝶结', head: 1.18, body: 0.92, eye: 1.25, cheek: 1.2, costume: 'ribbon' },
  scarf:   { name: '围巾', head: 1.12, body: 1.0, eye: 1.1, cheek: 1.0, costume: 'scarf' },
};

// 用小几何体拼一只可爱的小白兔（赛璐璐卡通风：toon 材质 + 描边）
export function createBunny(initStyle) {
  const group = new THREE.Group(); // 外层容器恒定，换装只换内部 rig

  const state = {
    hopPhase: 0,
    pulling: false,
    pullLean: 0,
    stunned: 0,
    blink: 2 + Math.random() * 3,
    blinkT: 0,
    earKick: 0,
    lastHop: 0,
  };

  let P = null;

  function build(styleKey) {
    const st = BUNNY_STYLES[styleKey] || BUNNY_STYLES.classic;
    const bs = st.body, hs = st.head, es = st.eye, cs = st.cheek;

    const whiteMat = toonMat(THEME.white);
    const pinkMat = toonMat(THEME.pink);
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x2b2320 });
    const cheekMat = toonMat(0xffd6dd, { transparent: true, opacity: 0.85 });

    const rig = new THREE.Group();

    // 身体
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16), whiteMat);
    body.scale.set(bs, 1.05 * bs, 1.15 * bs);
    body.position.y = 0.62;
    body.castShadow = true;
    addOutline(body, 0.02);
    rig.add(body);

    // 头组（头+耳+五官），整体按 hs 缩放
    const headGroup = new THREE.Group();
    // 注意：头/耳几何用基础尺寸，放大统一交给 headGroup.scale，避免双重缩放
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), whiteMat);
    head.position.set(0, 1.28, 0.28);
    head.castShadow = true;
    addOutline(head, 0.02);
    headGroup.add(head);

    const ears = [];
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.55, 4, 10), whiteMat);
      outer.scale.z = 0.6;
      outer.castShadow = true;
      ear.add(outer);
      const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 8), pinkMat);
      inner.position.z = 0.05;
      inner.scale.z = 0.5;
      ear.add(inner);
      ear.position.set(side * 0.22, 1.82, 0.16);
      ear.rotation.z = side * -0.28;
      ear.rotation.x = -0.12;
      addOutline(outer, 0.015);
      headGroup.add(ear);
      ears.push(ear);
    }

    const eyes = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055 * es, 10, 8), darkMat);
      eye.position.set(side * 0.17, 1.34, 0.62);
      headGroup.add(eye);
      eyes.push(eye);
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.018 * es, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      spark.position.set(side * 0.155, 1.36, 0.665);
      headGroup.add(spark);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.07 * cs, 8, 6), cheekMat);
      cheek.scale.z = 0.4;
      cheek.position.set(side * 0.27, 1.2, 0.55);
      headGroup.add(cheek);
    }

    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pinkMat);
    nose.position.set(0, 1.24, 0.69);
    headGroup.add(nose);

    const toothMat = toonMat(THEME.white);
    for (const side of [-1, 1]) {
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.02), toothMat);
      tooth.position.set(side * 0.022, 1.17, 0.685);
      headGroup.add(tooth);
    }

    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.34, 4), whiskerMat);
        w.position.set(side * 0.34, 1.22 - i * 0.035, 0.5);
        w.rotation.z = side * (Math.PI / 2 - 0.12 - i * 0.1);
        w.rotation.y = side * -0.35;
        headGroup.add(w);
      }
    }

    // 头组缩放补偿：大头略沉，避免悬空
    const headY = 1.28 - (hs - 1) * 0.9;
    headGroup.scale.setScalar(hs);
    headGroup.position.y = headY - 1.28 * hs;
    rig.add(headGroup);

    // 尾巴
    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
    tail.position.set(0, 0.55, -0.62);
    tail.castShadow = true;
    addOutline(tail, 0.015);
    rig.add(tail);

    // 四肢：真兔子结构——长后腿+长脚掌、长手臂+爪子（拔萝卜时前伸揪住）
    const legs = [];
    const arms = [];
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(side * 0.3, 0.5, -0.05);
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 4, 10), whiteMat);
      thigh.position.set(0, -0.18, 0);
      thigh.castShadow = true;
      addOutline(thigh, 0.015);
      leg.add(thigh);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
      foot.scale.set(0.72, 0.5, 1.7); // 长脚掌
      foot.position.set(0, -0.38, 0.16);
      foot.castShadow = true;
      addOutline(foot, 0.012);
      leg.add(foot);
      rig.add(leg);
      legs.push(leg);

      // 直臂：一根胶囊到底，圆头末端自然就是前爪，不再另接球（球爪接缝显假）
      const arm = new THREE.Group();
      arm.position.set(side * 0.45, 0.8, 0.16);
      const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.38, 4, 10), whiteMat);
      limb.position.set(0, -0.27, 0);
      limb.castShadow = true;
      addOutline(limb, 0.012);
      arm.add(limb);
      arm.rotation.x = -0.55;        // 自然站姿：向前下方垂放（真兔站姿同款）
      arm.rotation.z = -side * 0.14; // 微微向内收，双爪朝胸口聚拢不敞开
      rig.add(arm);
      arms.push(arm);
    }

    // ---- 服装配件 ----
    if (st.costume === 'overall') {
      const blueMat = toonMat(0x5c9ded);
      const bib = new THREE.Mesh(new THREE.SphereGeometry(0.575 * bs, 18, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), blueMat);
      bib.scale.set(1, 1.05, 1.15);
      bib.position.y = 0.62;
      bib.castShadow = true;
      addOutline(bib, 0.018);
      rig.add(bib);
      for (const side of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.05), blueMat);
        strap.position.set(side * 0.22, 0.95, 0.42);
        strap.rotation.x = -0.5;
        rig.add(strap);
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), toonMat(0xffd43b));
        btn.position.set(side * 0.22, 0.78, 0.52);
        rig.add(btn);
      }
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.04), toonMat(0x4a86d4));
      pocket.position.set(0, 0.62, 0.62);
      rig.add(pocket);
    } else if (st.costume === 'ribbon') {
      const redMat = toonMat(0xff5d5d);
      const bow = new THREE.Group();
      for (const side of [-1, 1]) {
        const loop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), redMat);
        loop.scale.set(1, 0.65, 0.5);
        loop.position.x = side * 0.11;
        loop.rotation.z = side * 0.4;
        addOutline(loop, 0.012);
        bow.add(loop);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toonMat(0xe03131));
      bow.add(knot);
      bow.position.set(0.13, 0.2, 0.12); // 别在右耳根部，随耳朵摆动
      bow.rotation.z = -0.3;
      ears[1].add(bow);
    } else if (st.costume === 'scarf') {
      const redMat = toonMat(0xe8443b);
      // 领圈式围巾：半径足够大才不会被身体吞掉
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.44 * hs, 0.11, 8, 18), redMat);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.set(0, 0.95, 0.05);
      scarf.castShadow = true;
      addOutline(scarf, 0.015);
      rig.add(scarf);
      const tailEnd = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.36, 0.06), redMat);
      tailEnd.position.set(0.24, 0.72, 0.42);
      tailEnd.rotation.z = 0.25;
      addOutline(tailEnd, 0.012);
      rig.add(tailEnd);
    }

    return { st, bs, rig, body, headGroup, ears, eyes, legs, arms, tail, whiteMat };
  }

  // 配色区分（2P 用）：身体主毛色 tint，setStyle 后自动重应用
  let curTint = null;
  function applyTint() {
    if (P && P.whiteMat) P.whiteMat.color.set(curTint == null ? 0xffffff : curTint);
  }
  function setTint(hex) {
    curTint = hex;
    applyTint();
  }

  function setStyle(key) {
    if (P) group.remove(P.rig);
    P = build(key);
    group.add(P.rig);
    applyTint();
  }
  setStyle(initStyle || 'classic');

  // dt: 帧时间; moving: 是否移动; speed01: 0..1
  function animate(dt, moving, speed01) {
    const { bs, body, legs, arms, tail, ears, eyes } = P;
    if (moving) {
      state.hopPhase += dt * (8 + speed01 * 6);
    } else {
      state.hopPhase += dt * 2.2;
    }
    const hop = moving ? Math.abs(Math.sin(state.hopPhase)) * 0.28 : Math.sin(state.hopPhase) * 0.02;
    group.position.y = hop;

    if (state.lastHop > 0.06 && hop <= 0.06) state.earKick = 0.55;
    state.lastHop = hop;
    state.earKick *= Math.exp(-dt * 7);

    state.blink -= dt;
    if (state.blink <= 0) { state.blinkT = 0.13; state.blink = 2 + Math.random() * 3.5; }
    if (state.blinkT > 0) state.blinkT -= dt;
    const eyeScale = state.blinkT > 0 ? 0.12 : 1;
    for (const eye of eyes) eye.scale.y += (eyeScale - eye.scale.y) * Math.min(1, dt * 30);

    // 后腿蹬踏：整条腿绕髋摆动
    for (let i = 0; i < legs.length; i++) {
      const ph = state.hopPhase + i * Math.PI;
      legs[i].rotation.x = (moving ? Math.sin(ph) * 0.3 : 0) - state.pullLean * 0.15;
    }
    tail.position.y = 0.55 + Math.sin(state.hopPhase * 1.7) * 0.05;
    tail.rotation.x = Math.sin(state.hopPhase * 1.7) * 0.25;

    const squash = moving ? 1 + Math.sin(state.hopPhase * 2) * 0.06 : 1 + Math.sin(state.hopPhase) * 0.02;
    body.scale.set(bs * (2 - squash), 1.05 * bs * squash, 1.15 * bs * (2 - squash) * 0.98 + 0.02);

    const earSway = Math.sin(state.hopPhase * (moving ? 1.4 : 0.8)) * (moving ? 0.22 : 0.08);
    const kick = state.earKick * 0.6;
    ears[0].rotation.x = -0.12 + earSway + kick;
    ears[1].rotation.x = -0.12 - earSway * 0.7 + kick;
    ears[0].rotation.z = -0.28 + state.pullLean * 0.25;
    ears[1].rotation.z = 0.28 - state.pullLean * 0.25;

    const targetLean = state.pulling ? 1 : 0;
    state.pullLean += (targetLean - state.pullLean) * Math.min(1, dt * 10);
    group.rotation.x = -state.pullLean * 0.32;
    if (state.pullLean > 0.01) group.position.y += state.pullLean * 0.07;
    if (state.pulling) {
      group.position.x += (Math.random() - 0.5) * 0.02;
      group.position.z += (Math.random() - 0.5) * 0.02;
    }

    // 手臂：待机向前下方垂放（微呼吸摆动），移动时前后摆，拔萝卜时前伸揪住
    const armSwing = Math.sin(state.hopPhase) * (moving ? 0.16 : 0.03);
    const grab = state.pullLean * 1.2;
    arms[0].rotation.x = -0.55 + armSwing - grab;
    arms[1].rotation.x = -0.55 - armSwing - grab;

    if (state.stunned > 0) {
      state.stunned -= dt;
      group.rotation.z = Math.sin(state.hopPhase * 12) * 0.12;
    } else {
      group.rotation.z *= 0.9;
    }
  }

  function faceDirection(dirX, dirZ) {
    if (dirX === 0 && dirZ === 0) return;
    const target = Math.atan2(dirX, dirZ);
    let cur = group.rotation.y;
    let diff = target - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.rotation.y = cur + diff * 0.25;
  }

  const api = {
    group, animate, faceDirection, state, setStyle,
    setTint,
    get rigParts() { return P; },
    get styleKey() { return P.st.name; },
    get tint() { return curTint; },
  };
  return api;
}
