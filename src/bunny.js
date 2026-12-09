import * as THREE from 'three';
import { toonMat, addOutline, THEME } from './theme.js';

// 用小几何体拼一只可爱的小白兔（赛璐璐卡通风：toon 材质 + 描边）
export function createBunny() {
  const group = new THREE.Group();

  const whiteMat = toonMat(THEME.white);
  const pinkMat = toonMat(THEME.pink);
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x2b2320 });
  const cheekMat = toonMat(0xffd6dd, { transparent: true, opacity: 0.85 });

  // 身体
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 16), whiteMat);
  body.scale.set(1, 1.05, 1.15);
  body.position.y = 0.62;
  body.castShadow = true;
  addOutline(body, 0.02);
  group.add(body);

  // 头
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), whiteMat);
  head.position.set(0, 1.28, 0.28);
  head.castShadow = true;
  addOutline(head, 0.02);
  group.add(head);

  // 耳朵（含粉色内耳）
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
    group.add(ear);
    ears.push(ear);
  }

  // 眼睛
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), darkMat);
    eye.position.set(side * 0.17, 1.34, 0.62);
    group.add(eye);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    spark.position.set(side * 0.155, 1.36, 0.665);
    group.add(spark);
    // 腮红
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), cheekMat);
    cheek.scale.z = 0.4;
    cheek.position.set(side * 0.27, 1.2, 0.55);
    group.add(cheek);
  }

  // 鼻子和嘴
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), pinkMat);
  nose.position.set(0, 1.24, 0.69);
  group.add(nose);

  // 小兔牙
  const toothMat = toonMat(THEME.white);
  for (const side of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.05, 0.02), toothMat);
    tooth.position.set(side * 0.022, 1.17, 0.685);
    group.add(tooth);
  }

  // 胡须（两侧各三根）
  const whiskerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
  const whiskers = new THREE.Group();
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.34, 4), whiskerMat);
      w.position.set(side * 0.34, 1.22 - i * 0.035, 0.5);
      w.rotation.z = side * (Math.PI / 2 - 0.12 - i * 0.1);
      w.rotation.y = side * -0.35;
      whiskers.add(w);
    }
  }
  group.add(whiskers);

  // 尾巴（毛球）
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
  tail.position.set(0, 0.55, -0.62);
  tail.castShadow = true;
  addOutline(tail, 0.015);
  group.add(tail);

  // 脚
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), whiteMat);
    foot.scale.set(0.8, 0.55, 1.3);
    foot.position.set(side * 0.26, 0.12, 0.12);
    foot.castShadow = true;
    addOutline(foot, 0.012);
    group.add(foot);
    feet.push(foot);
  }
  // 手
  const hands = [];
  for (const side of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), whiteMat);
    hand.position.set(side * 0.38, 0.62, 0.42);
    group.add(hand);
    hands.push(hand);
  }

  const state = {
    hopPhase: 0,
    pulling: false,
    pullLean: 0,   // 0..1 拔萝卜后仰程度
    stunned: 0,    // 被鼹鼠吓到后的僵直
    blink: 2 + Math.random() * 3,
    blinkT: 0,
    earKick: 0,
    lastHop: 0,
  };
  const eyes = [];
  group.traverse(o => { if (o.isMesh && o.material === darkMat && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius < 0.06) eyes.push(o); });

  // dt: 帧时间; moving: 是否移动; speed01: 0..1
  function animate(dt, moving, speed01) {
    // 跳跃弹跳
    if (moving) {
      state.hopPhase += dt * (8 + speed01 * 6);
    } else {
      state.hopPhase += dt * 2.2; // 待机呼吸
    }
    const hop = moving ? Math.abs(Math.sin(state.hopPhase)) * 0.28 : Math.sin(state.hopPhase) * 0.02;
    group.position.y = hop;

    // 落地瞬间给耳朵一个弹性下压
    if (state.lastHop > 0.06 && hop <= 0.06) state.earKick = 0.55;
    state.lastHop = hop;
    state.earKick *= Math.exp(-dt * 7);

    // 眨眼
    state.blink -= dt;
    if (state.blink <= 0) { state.blinkT = 0.13; state.blink = 2 + Math.random() * 3.5; }
    if (state.blinkT > 0) state.blinkT -= dt;
    const eyeScale = state.blinkT > 0 ? 0.12 : 1;
    for (const eye of eyes) eye.scale.y += (eyeScale - eye.scale.y) * Math.min(1, dt * 30);

    // 蹬腿：移动时前后交替摆动
    for (let i = 0; i < feet.length; i++) {
      const ph = state.hopPhase + i * Math.PI;
      feet[i].position.z = 0.12 + (moving ? Math.sin(ph) * 0.16 : 0);
      feet[i].position.y = 0.12 + (moving ? Math.max(0, Math.sin(ph + 0.6)) * 0.1 : 0);
    }
    // 尾巴摇摆
    tail.position.y = 0.55 + Math.sin(state.hopPhase * 1.7) * 0.05;
    tail.rotation.x = Math.sin(state.hopPhase * 1.7) * 0.25;

    //  squash & stretch
    const squash = moving ? 1 + Math.sin(state.hopPhase * 2) * 0.06 : 1 + Math.sin(state.hopPhase) * 0.02;
    body.scale.set(2 - squash, 1.05 * squash, 1.15 * (2 - squash) * 0.98 + 0.02);

    // 耳朵摆动 + 落地弹性 + 拔萝卜时向后贴
    const earSway = Math.sin(state.hopPhase * (moving ? 1.4 : 0.8)) * (moving ? 0.22 : 0.08);
    const kick = state.earKick * 0.6;
    ears[0].rotation.x = -0.12 + earSway + kick;
    ears[1].rotation.x = -0.12 - earSway * 0.7 + kick;
    ears[0].rotation.z = -0.28 + state.pullLean * 0.25;
    ears[1].rotation.z = 0.28 - state.pullLean * 0.25;

    // 拔萝卜后仰（角度收敛并微微抬起，避免脚/身体陷入土里穿模）
    const targetLean = state.pulling ? 1 : 0;
    state.pullLean += (targetLean - state.pullLean) * Math.min(1, dt * 10);
    group.rotation.x = -state.pullLean * 0.32;
    if (state.pullLean > 0.01) group.position.y += state.pullLean * 0.07;
    // 用力时微微抖动
    if (state.pulling) {
      group.position.x += (Math.random() - 0.5) * 0.02;
      group.position.z += (Math.random() - 0.5) * 0.02;
    }

    // 手在拔的时候举起来
    const handLift = state.pullLean * 0.5;
    hands[0].position.y = 0.62 + handLift;
    hands[1].position.y = 0.62 + handLift;

    // 僵直摇晃（被偷后）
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
    // 平滑转向
    let cur = group.rotation.y;
    let diff = target - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    group.rotation.y = cur + diff * 0.25;
  }

  return { group, animate, faceDirection, state, head, ears };
}