import * as THREE from 'three';
import { buildWorld, FIELD, BASKET_POS } from './world.js';
import { createBunny, BUNNY_STYLES } from './bunny.js';
import { createRadish, TUNING } from './radish.js';
import { createMoleManager } from './mole.js';
import { createMinimap } from './minimap.js';
import { createPickupManager } from './pickups.js';
import { createFx } from './fx.js';
import { toonMat, addOutline } from './theme.js';
import { audio } from './audio.js';

// ================= 基础 =================
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 200);

const world = buildWorld(scene);
let bunnyStyle = localStorage.getItem('bunnyRadishStyle');
if (!BUNNY_STYLES[bunnyStyle]) bunnyStyle = 'ribbon'; // 默认 V4 蝴蝶结版
const bunny = createBunny(bunnyStyle);
bunny.group.position.set(0, 0, 7);
scene.add(bunny.group);
const moles = createMoleManager(scene);
const pickups = createPickupManager(scene);
const minimap = createMinimap(document.getElementById('minimap'));
const fx = createFx(scene);

// juice 状态
let hitstop = 0;
let shakeTime = 0, shakeDur = 0.001, shakeAmp = 0;
let fovT = 0;
let bunnySpin = 0;
let dustTimer = 0;
let stylePreviewT = 0; // 菜单里换形象时相机推近预览
let stylePreviewTO = 0;
function shake(amp, dur) { shakeAmp = amp; shakeDur = dur; shakeTime = dur; }

// ================= 塞子（堵鼹鼠洞） =================
// 捡拾塞子 → 靠近未塞的洞自动塞住；被塞的洞不出鼹鼠。
// 不变量：至少保留 2 个未塞的洞，否则鼹鼠把任意一个塞子推出来丢走。
const cork = { carried: false, ground: null, spawnT: 3, flying: [] };
const plugMeshes = moles.burrows.map(() => null);

function buildCorkMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.34, 10), toonMat(0xd9a066));
  body.position.y = 0.17;
  body.castShadow = true;
  addOutline(body, 0.015);
  g.add(body);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.035, 6, 14), toonMat(0x8f5f2e));
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.26;
  g.add(band);
  return g;
}

function spawnCorkGround(x, z) {
  if (cork.ground || cork.carried) return;
  const mesh = buildCorkMesh();
  mesh.position.set(x, 0.15, z);
  scene.add(mesh);
  cork.ground = { x, z, mesh, phase: Math.random() * 6 };
}

function plugBurrow(i) {
  cork.carried = false;
  dom.cork.classList.add('hidden');
  moles.setPlugged(i, true);
  const b = moles.burrows[i];
  const mesh = buildCorkMesh();
  mesh.position.set(b.x, 0.28, b.z);
  scene.add(mesh);
  plugMeshes[i] = mesh;
  audio.tick();
  spawnFloater(new THREE.Vector3(b.x, 1.4, b.z), '塞住！🔒', 'big');
  // 不变量：open 洞 < 2 时鼹鼠推出一个塞子
  if (moles.openBurrowCount() < 2) pushOutPlug();
}

function pushOutPlug() {
  const idxs = moles.burrows.filter(b => moles.isPlugged(b.i)).map(b => b.i);
  if (!idxs.length) return;
  const i = idxs[Math.floor(Math.random() * idxs.length)];
  const b = moles.burrows[i];
  moles.setPlugged(i, false);
  const mesh = plugMeshes[i];
  plugMeshes[i] = null;
  if (mesh) {
    cork.flying.push({ mesh, sx: b.x, sz: b.z, tx: -10 + Math.random() * 20, tz: -7 + Math.random() * 14, t: 0 });
  }
  audio.mole();
  spawnFloater(new THREE.Vector3(b.x, 1.6, b.z), '鼹鼠把塞子推出来了！', 'bad');
}

function updateCork(dt, t) {
  // 被推出/飞行中的塞子
  for (let i = cork.flying.length - 1; i >= 0; i--) {
    const f = cork.flying[i];
    f.t += dt / 0.7;
    if (f.t >= 1) {
      cork.flying.splice(i, 1);
      if (!cork.ground && !cork.carried) {
        f.mesh.position.set(f.tx, 0.15, f.tz);
        cork.ground = { x: f.tx, z: f.tz, mesh: f.mesh, phase: 0 };
      } else {
        scene.remove(f.mesh);
      }
    } else {
      const k = f.t;
      f.mesh.position.x = f.sx + (f.tx - f.sx) * k;
      f.mesh.position.z = f.sz + (f.tz - f.sz) * k;
      f.mesh.position.y = 0.4 + Math.sin(k * Math.PI) * 1.6;
      f.mesh.rotation.x += dt * 8;
    }
  }

  if (cork.ground) {
    const g = cork.ground;
    g.mesh.position.y = 0.15 + Math.sin(t * 3 + g.phase) * 0.08;
    g.mesh.rotation.y += dt * 1.5;
    const d = Math.hypot(g.x - bunny.group.position.x, g.z - bunny.group.position.z);
    if (d < 1.0 && !cork.carried) {
      scene.remove(g.mesh);
      cork.ground = null;
      cork.carried = true;
      audio.powerup();
      spawnFloater(new THREE.Vector3(bunny.group.position.x, 2, bunny.group.position.z), '捡到塞子！', 'big');
      dom.cork.classList.remove('hidden');
    }
    return;
  }

  if (!cork.carried) {
    cork.spawnT -= dt;
    // 塞子刷新更勤，保证随时有得捡
    if (cork.spawnT <= 0) {
      cork.spawnT = 8 + Math.random() * 6;
      spawnCorkGround(-11 + Math.random() * 22, -8 + Math.random() * 16);
    }
    return;
  }

  // 携带中：靠近未塞的洞自动塞住
  const bp = bunny.group.position;
  for (const b of moles.burrows) {
    if (moles.isPlugged(b.i)) continue;
    if (Math.hypot(b.x - bp.x, b.z - bp.z) < 1.1) { plugBurrow(b.i); break; }
  }
}

function resetCork() {
  cork.carried = false;
  if (cork.ground) { scene.remove(cork.ground.mesh); cork.ground = null; }
  for (const f of cork.flying) scene.remove(f.mesh);
  cork.flying.length = 0;
  cork.spawnT = 3;
  for (let i = 0; i < plugMeshes.length; i++) {
    if (plugMeshes[i]) { scene.remove(plugMeshes[i]); plugMeshes[i] = null; }
    moles.setPlugged(i, false);
  }
  dom.cork.classList.add('hidden');
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ================= DOM =================
const $ = id => document.getElementById(id);
const dom = {
  hud: $('hud'), score: $('hud-score'), best: $('hud-best'), time: $('hud-time'),
  combo: $('hud-combo'), comboN: $('hud-combo-n'),
  buff: $('hud-buff'), buffName: $('hud-buff-name'), buffT: $('hud-buff-t'),
  cork: $('hud-cork'),
  pullUI: $('pull-ui'), pullBar: $('pull-bar'), pullName: $('pull-name'), pullLabel: $('pull-label'),
  floaters: $('floaters'),
  screenStart: $('screen-start'), screenPause: $('screen-pause'), screenOver: $('screen-over'),
  overScore: $('over-score'), overCount: $('over-count'), overCombo: $('over-combo'),
  overRank: $('over-rank'), overBest: $('over-best'), bestLine: $('best-line'),
  touch: $('touch-controls'), joystickZone: $('joystick-zone'), joyBase: $('joystick-base'), joyKnob: $('joystick-knob'),
  btnPullTouch: $('btn-pull-touch'),
  loading: $('loading'),
};

const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

// ================= 游戏状态 =================
// 难度配置
const DIFFICULTIES = {
  easy:   { name: '简单', time: 120, growMult: 0.7,  maxMoles: 1, moleGap: [8, 12],  pressMult: 0.7,  pullTimeMult: 1.25, stealPenalty: 20, ranks: [240, 150, 90, 50] },
  normal: { name: '普通', time: 90,  growMult: 1.0,  maxMoles: 2, moleGap: [5, 10],  pressMult: 1.0,  pullTimeMult: 1.0,  stealPenalty: 30, ranks: [320, 200, 120, 65] },
  hard:   { name: '困难', time: 60,  growMult: 1.35, maxMoles: 3, moleGap: [3.5, 7], pressMult: 1.35, pullTimeMult: 0.85, stealPenalty: 40, ranks: [360, 240, 150, 80] },
};
let diffKey = localStorage.getItem('bunnyRadishDiff');
if (!DIFFICULTIES[diffKey]) diffKey = 'normal';
let DIFF = DIFFICULTIES[diffKey];

// 拔萝卜方式: mash=快速连点 | hold=长按蓄力
let pullMode = localStorage.getItem('bunnyRadishPullMode');
if (pullMode !== 'mash' && pullMode !== 'hold') pullMode = 'mash';
let pullTouchHold = false; // 手机按钮按住状态
let holdSoundTimer = 0;
const pressTimes = []; // 连按时间戳（1s 窗口），用于计算连按速度

const GAME = {
  state: 'menu', // menu | playing | paused | over
  score: 0,
  timeLeft: DIFF.time,
  radishCount: 0,
  combo: 0,
  comboTimer: 0,
  maxCombo: 0,
  best: parseInt(localStorage.getItem('bunnyRadishBest') || '0', 10),
  fertTimer: 0, // 双倍得分剩余时间
  lastTickSec: -1,
};

// 萝卜田：6 列 x 3 行（18 根，单根更值钱，鼹鼠威胁更有分量）
const radishes = [];
for (let c = 0; c < 6; c++) {
  for (let r = 0; r < 3; r++) {
    const x = -10 + c * 4 + (Math.random() - 0.5) * 1.2;
    const z = -4 + r * 4 + (Math.random() - 0.5) * 1.2;
    const rad = createRadish(x, z);
    scene.add(rad.mesh);
    radishes.push(rad);
  }
}

// 拔萝卜状态
const PULL = {
  active: false,
  radish: null,      // radish 对象
  progress: 0,       // 0..1
  timeLeft: 0,
  pressNeeded: 0,
  holdTime: 0,       // 长按模式所需按住秒数
};

// 拔起飞行动画列表
const flyAnimations = [];
// 被偷后等待重长的萝卜
const regrowQueue = [];

let moleTimer = 5;
let rescue15 = false, rescue8 = false; // 残局保底时钟阈值旗标
let raidTimer = 20; // 突袭事件计时

// ================= 输入 =================
const keys = {};
const joy = { active: false, dx: 0, dy: 0, id: null };

window.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  if (e.code === 'Space') onPress();
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });
// 失焦/切后台时清空按键，避免"按键卡住"
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { for (const k in keys) keys[k] = false; }
});
// 按钮点击后移除焦点，防止后续按空格误触发按钮
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) b.blur();
});

const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

function onPress() {
  audio.ensure();
  if (GAME.state !== 'playing') return;
  if (PULL.active) {
    if (pullMode === 'mash') {
      // 记录连按节奏：基础均速自动上涨，连按越快加速越猛
      const now = performance.now();
      pressTimes.push(now);
      while (pressTimes.length && now - pressTimes[0] > 1000) pressTimes.shift();
      audio.press();
    }
    // hold 模式由主循环检测按住状态，这里不处理
  } else {
    // 尝试开始拔最近的成熟萝卜
    const r = findNearRipeRadish();
    if (r) startPull(r);
    else audio.hop();
  }
}

function findNearRipeRadish(range = 1.8) {
  const p = bunny.group.position;
  let best = null, bestD = range;
  for (const rad of radishes) {
    if (rad.data.state !== 'ripe') continue;
    const d = Math.hypot(rad.data.x - p.x, rad.data.z - p.z);
    if (d < bestD) { bestD = d; best = rad; }
  }
  return best;
}

function startPull(rad) {
  PULL.active = true;
  PULL.radish = rad;
  PULL.progress = 0.08;
  PULL.pressNeeded = Math.max(4, Math.round(rad.data.type.presses * DIFF.pressMult));
  // 均速拔取时长：压缩品种间差距（大萝卜不再离谱地难拔）
  PULL.holdTime = Math.max(1.2, rad.data.type.presses * 0.18) * DIFF.pressMult * DIFF.pullTimeMult;
  pressTimes.length = 0;
  PULL.timeLeft = (4 + rad.data.type.presses * 0.28) * DIFF.pullTimeMult * (pullMode === 'hold' ? 1.4 : 1);
  rad.data.state = 'pulling';
  rad.data.pullProgress = 0;
  bunny.state.pulling = true;
  // 面向萝卜
  bunny.group.rotation.y = Math.atan2(rad.data.x - bunny.group.position.x, rad.data.z - bunny.group.position.z);
  dom.pullUI.classList.remove('hidden');
  dom.pullName.textContent = `${rad.data.type.name} · ${rad.data.type.score}分`;
  if (pullMode === 'hold') {
    dom.pullLabel.textContent = isTouchDevice ? '按住「拔!」按钮蓄力!' : '按住 空格 蓄力拔萝卜!';
  } else {
    dom.pullLabel.textContent = isTouchDevice ? '狂点「拔!」按钮!' : '狂按 空格 拔萝卜!';
  }
  audio.tick();
}

function endPull() {
  PULL.active = false;
  pullTouchHold = false;
  if (PULL.radish && PULL.radish.data.state === 'pulling') {
    PULL.radish.data.state = 'ripe';
    PULL.radish.data.pullProgress = 0;
  }
  PULL.radish = null;
  bunny.state.pulling = false;
  dom.pullUI.classList.add('hidden');
}

// 掉在地上的赃萝卜：鼹鼠被截停后掉落，走过去拾起 = 直接拔出
const drops = [];
function radOfData(d) { return radishes.find(r => r.data === d); }
function dropRadishOnGround(d, x, z) {
  const rad = radOfData(d);
  if (!rad) return;
  d.state = 'dropped';
  d.mark.visible = false;
  d.plant.visible = true;
  d.plant.rotation.set(0, 0, 0);
  d.group.position.set(x, 0, z);
  drops.push({ rad, y: 1.05, vy: 0.6, bounces: 0 });
}
function updateDrops(dt, t) {
  const p = bunny.group.position;
  for (let i = drops.length - 1; i >= 0; i--) {
    const it = drops[i];
    const d = it.rad.data;
    it.vy -= 12 * dt;
    it.y += it.vy * dt;
    if (it.y <= 0.12) {
      it.y = 0.12;
      if (it.bounces < 1 && it.vy < -1.2) { it.vy = -it.vy * 0.35; it.bounces++; } // 落地弹一下
      else it.vy = 0;
    }
    d.plant.position.y = it.y;
    d.plant.rotation.z = it.vy !== 0 ? Math.sin(it.y * 9) * 0.12 : Math.sin(t * 3 + d.id) * 0.05;
    if (Math.hypot(d.group.position.x - p.x, d.group.position.z - p.z) < 0.9) {
      drops.splice(i, 1);
      succeedPull(it.rad); // 拾起作为直接拔出处理（连击/得分/回时/飞篮）
      spawnFloater(new THREE.Vector3(d.group.position.x, 1.8, d.group.position.z), '🥕 拾起!', 'big');
      fx.emit('star', new THREE.Vector3(d.group.position.x, 1.0, d.group.position.z), 6, { speed: 1.6, up: 2.0, size: 0.3, gravity: 3 });
    }
  }
}

function succeedPull(rad = PULL.radish) {
  const type = rad.data.type;
  endPull();

  // 连击
  GAME.combo += 1;
  GAME.comboTimer = 5;
  GAME.maxCombo = Math.max(GAME.maxCombo, GAME.combo);
  const comboMult = 1 + Math.min(GAME.combo - 1, 4) * 0.5; // 最高 x3
  const fertMult = GAME.fertTimer > 0 ? 2 : 1;
  const gained = Math.round(type.score * comboMult * fertMult);

  GAME.score += gained;
  GAME.radishCount += 1;

  // 动画 & 音效
  flyAnimations.push({ rad, t: 0 });
  rad.data.state = 'pulled';
  rad.data.regrowTimer = 2.5 + Math.random() * 2;
  audio.pop();
  if (GAME.combo >= 2) audio.combo(GAME.combo);

  const label = fertMult > 1 ? `+${gained} ✨x2` : `+${gained}`;
  const wp = rad.data.plant.getWorldPosition(new THREE.Vector3()); // 掉落在地的萝卜飘字跟随实际位置
  const by = wp.y;
  spawnFloater(wp.setY(by + 1.5), label, GAME.combo >= 3 ? 'big' : '');
  if (GAME.combo >= 2) {
    spawnFloater(wp.setY(by + 2.3), `连击 x${GAME.combo}!`, 'big');
  }
  // 拔萝卜回时间（橡皮筋）：越残越容易续，残局最高 ×2.5
  const timeBonus = pullTimeBonus(rad.data.type);
  if (timeBonus > 0) {
    GAME.timeLeft += timeBonus;
    spawnFloater(wp.setY(by + 3.0), `⏰ +${Math.round(timeBonus)}s`, 'time');
  }
  // juice：泥土爆发 + 星星 + hit-stop + FOV punch + 高连击旋转跳
  fx.emit('dirt', new THREE.Vector3(rad.data.x, 0.5, rad.data.z), 10, { speed: 2.4, up: 3.0, size: 0.3 });
  fx.emit('star', new THREE.Vector3(rad.data.x, 1.5, rad.data.z), 6, { speed: 1.6, up: 2.0, size: 0.3, gravity: 3, life: 0.7 });
  hitstop = 0.06;
  fovT = 0.18;
  if (GAME.combo >= 3) bunnySpin = 0.55;
  updateHud();
}

// 时间橡皮筋：剩余越少，回时越容易触发（残局 ×2.5）
const urgency = () => THREE.MathUtils.clamp((25 - GAME.timeLeft) / 25, 0, 1);
function pullTimeBonus(type) { return (type.time || 0) * (1 + urgency() * 1.5); }

// 残局保底时钟：跨过 15s/8s 阈值在玩家附近强制刷一个钟
function rescueClock() {
  const p = bunny.group.position;
  const x = THREE.MathUtils.clamp(p.x + 1.5, FIELD.minX + 1, FIELD.maxX - 1);
  const z = THREE.MathUtils.clamp(p.z + 1.5, FIELD.minZ + 1, FIELD.maxZ - 1);
  pickups.spawn('clock', x, z);
  spawnFloater(new THREE.Vector3(p.x, 2.4, p.z), '⏰ 快来拿钟!', 'time');
  audio.tick();
}

function failPull() {
  const rad = PULL.radish;
  endPull();
  if (rad) {
    rad.data.state = 'ripe';
    rad.data.growth = 1;
    rad.data.mark.visible = true;
  }
  GAME.combo = 0;
  GAME.comboTimer = 0;
  audio.fail();
  shake(0.1, 0.25);
  fx.emit('puff', new THREE.Vector3(bunny.group.position.x, 0.8, bunny.group.position.z), 5, { speed: 1.2, up: 1.4, size: 0.3, gravity: 1.5 });
  spawnFloater(new THREE.Vector3(bunny.group.position.x, 2, bunny.group.position.z), '哎呀，拔断了…', 'bad');
  updateHud();
}

// ================= 软碰撞（防穿模） =================
// 兔子与萝卜土堆、篮筐之间做圆形推出，避免身体穿过物体
function resolveCollisions() {
  const p = bunny.group.position;
  for (const rad of radishes) {
    const rr = (0.45 + rad.data.growth * 0.3) * rad.data.type.scale;
    const dx = p.x - rad.data.x, dz = p.z - rad.data.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      p.x = rad.data.x + (dx / d) * rr;
      p.z = rad.data.z + (dz / d) * rr;
    }
  }
  const br = 0.95; // 篮筐
  const bx = p.x - BASKET_POS.x, bz = p.z - BASKET_POS.z;
  const bd2 = bx * bx + bz * bz;
  if (bd2 < br * br && bd2 > 1e-6) {
    const bd = Math.sqrt(bd2);
    p.x = BASKET_POS.x + (bx / bd) * br;
    p.z = BASKET_POS.z + (bz / bd) * br;
  }
}

// ================= 飘字 =================
const projV = new THREE.Vector3();
function spawnFloater(worldPos, text, cls = '') {
  projV.copy(worldPos).project(camera);
  const x = (projV.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-projV.y * 0.5 + 0.5) * window.innerHeight;
  const el = document.createElement('div');
  el.className = `floater ${cls}`;
  el.style.setProperty('--rot', `${(Math.random() * 10 - 5).toFixed(1)}deg`);
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  dom.floaters.appendChild(el);
  setTimeout(() => el.remove(), 1000);
}

// ================= 鼹鼠事件 =================
function handleMoleEvent(kind, carryData, mole) {
  if (kind === 'stolen') {
    GAME.score = Math.max(0, GAME.score - DIFF.stealPenalty);
    GAME.combo = 0;
    GAME.comboTimer = 0;
    audio.steal();
    spawnFloater(new THREE.Vector3(carryData.x, 1.5, carryData.z), `-${DIFF.stealPenalty} 被鼹鼠偷走了!`, 'bad');
    // 萝卜被鼹鼠顶在头上带走（mole.js 负责顶载视觉）；逃掉则 escaped 事件让田里重长
    shake(0.22, 0.35);
    fx.emit('redstar', new THREE.Vector3(carryData.x, 1.2, carryData.z), 6, { speed: 1.8, up: 2.2, size: 0.3, gravity: 3 });
    updateHud();
  } else if (kind === 'recovered') {
    // 追夺截停：赃萝卜掉在地上（不再闪回坑里），走过去拾起=直接拔出
    audio.scare();
    dropRadishOnGround(carryData, mole.mesh.position.x, mole.mesh.position.z);
    spawnFloater(new THREE.Vector3(carryData.x, 1.8, carryData.z), '掉出来了! 快去捡!', 'big');
    fx.emit('star', new THREE.Vector3(carryData.x, 1.2, carryData.z), 10, { speed: 2, up: 2.4, size: 0.32, gravity: 3 });
  } else if (kind === 'dropped') {
    // 偷取中吓跑：萝卜同样掉在地上
    audio.scare();
    dropRadishOnGround(carryData, mole.mesh.position.x, mole.mesh.position.z);
    spawnFloater(new THREE.Vector3(carryData.x, 1.8, carryData.z), '萝卜掉地上了!', '');
    fx.emit('star', new THREE.Vector3(carryData.x, 1.2, carryData.z), 6, { speed: 1.6, up: 2, size: 0.3, gravity: 3 });
  } else if (kind === 'escaped') {
    // 带赃下洞逃走：原田里 3s 后重长
    regrowQueue.push({ data: carryData, timer: 3 });
    carryData.plant.visible = false;
  }
}

function checkMoleCollision() {
  const p = bunny.group.position;
  for (const m of moles.moles) {
    if (m.state === 'scared') continue;
    if (m.state === 'fleeing' && !m.carry) continue; // 空手逃跑的不追
    const d = Math.hypot(m.mesh.position.x - p.x, m.mesh.position.z - p.z);
    if (d < 1.1) {
      const wasFleeing = m.state === 'fleeing';
      if (moles.scareMole(m)) {
        if (wasFleeing) {
          m.recover = true; // 带赃逃跑被截 → 0.7s 后 recovered 双倍奖励
        } else if (!m.carry) {
          GAME.score += 5;
          spawnFloater(new THREE.Vector3(p.x, 2.2, p.z), '+5 哼!, 不许偷萝卜', '');
          updateHud();
        }
      }
    }
  }
}

// ================= 道具 =================
function handlePickup(kind, p) {
  pickups.collect(p);
  audio.powerup();
  fx.emit('star', new THREE.Vector3(p.x, 1.2, p.z), 8, { speed: 1.6, up: 2.2, size: 0.3, gravity: 2.5 });
  if (kind === 'water') {
    let n = 0;
    for (const rad of radishes) {
      if (rad.data.state === 'growing') {
        rad.data.growth = 1;
        rad.data.state = 'ripe';
        rad.data.mark.visible = true;
        n++;
      }
    }
    spawnFloater(new THREE.Vector3(p.x, 1.8, p.z), `💧 浇灌! ${n}根萝卜成熟`, 'big');
  } else if (kind === 'fert') {
    GAME.fertTimer = 8;
    dom.buff.classList.remove('hidden');
    dom.buffName.textContent = '双倍得分';
    spawnFloater(new THREE.Vector3(p.x, 1.8, p.z), '⭐ 化肥! 8秒双倍得分', 'big');
  } else if (kind === 'clock') {
    // 不设上限：时间可以攒，高手能把游戏一直续下去
    GAME.timeLeft += 8;
    spawnFloater(new THREE.Vector3(p.x, 1.8, p.z), '⏰ +8秒!', 'big');
  }
  updateHud();
}

// ================= HUD =================
function updateHud() {
  dom.score.textContent = GAME.score;
  dom.best.textContent = Math.max(GAME.best, GAME.score);
  if (GAME.combo >= 2) {
    dom.combo.classList.remove('hidden');
    dom.comboN.textContent = GAME.combo;
  } else {
    dom.combo.classList.add('hidden');
  }
}

function setTimeHud() {
  const t = Math.max(0, Math.ceil(GAME.timeLeft));
  dom.time.textContent = t;
  dom.time.classList.toggle('low', t <= 10);
}

// ================= 流程控制 =================
function startGame() {
  audio.ensure();
  audio.start();
  audio.startBgm();
  GAME.state = 'playing';
  GAME.score = 0;
  GAME.timeLeft = DIFF.time;
  GAME.radishCount = 0;
  GAME.combo = 0;
  GAME.comboTimer = 0;
  GAME.maxCombo = 0;
  GAME.fertTimer = 0;
  GAME.lastTickSec = -1;
  moleTimer = 6;
  rescue15 = false; rescue8 = false; raidTimer = 20;
  TUNING.growMult = DIFF.growMult;
  moles.setMax(DIFF.maxMoles);
  moles.setPullTimeMult(DIFF.pullTimeMult);
  bunny.group.position.set(0, 0, 7);
  bunny.state.stunned = 0;
  endPull();
  moles.clear();
  pickups.clear();
  drops.length = 0;
  fx.clear();
  resetCork();
  hitstop = 0; shakeTime = 0; fovT = 0; bunnySpin = 0;
  regrowQueue.length = 0;
  flyAnimations.length = 0;
  for (const rad of radishes) rad.reset();
  dom.buff.classList.add('hidden');
  dom.screenStart.classList.add('hidden');
  dom.screenOver.classList.add('hidden');
  dom.screenPause.classList.add('hidden');
  dom.hud.classList.remove('hidden');
  if (isTouchDevice) {
    dom.touch.classList.remove('hidden');
    dom.joyBase.classList.add('idle'); // 左下角常驻半透明摇杆提示
  }
  updateHud();
  setTimeHud();
}

function gameOver() {
  GAME.state = 'over';
  endPull();
  audio.gameover();
  audio.stopBgm();
  const isBest = GAME.score > GAME.best;
  if (isBest) {
    GAME.best = GAME.score;
    localStorage.setItem('bunnyRadishBest', String(GAME.best));
  }
  dom.overCount.textContent = GAME.radishCount;
  dom.overCombo.textContent = GAME.maxCombo;
  // 分数滚动 count-up
  const target = GAME.score;
  const t0 = performance.now();
  const countUp = (now) => {
    const k = Math.min(1, (now - t0) / 800);
    dom.overScore.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
    if (k < 1 && GAME.state === 'over') requestAnimationFrame(countUp);
  };
  requestAnimationFrame(countUp);
  // 三星评级逐个点亮
  let stars = 0;
  if (GAME.score >= DIFF.ranks[1]) stars = 3;
  else if (GAME.score >= DIFF.ranks[2]) stars = 2;
  else if (GAME.score >= DIFF.ranks[3]) stars = 1;
  document.querySelectorAll('#over-stars span').forEach((el, i) => {
    el.classList.remove('lit');
    if (i < stars) setTimeout(() => { el.classList.add('lit'); audio.tick(); }, 350 + i * 260);
  });
  dom.overBest.textContent = isBest ? '🎉 新纪录!' : `历史最佳: ${GAME.best}`;
  const [r400, r250, r150, r80] = DIFF.ranks;
  const ranks = [
    [r400, '👑 传说兔神!'], [r250, '🌟 拔萝卜大师!'], [r150, '🥇 菜园小能手!'],
    [r80, '🥈 努力的小白兔!'], [0, '🥉 再接再厉，胡萝卜在等你!'],
  ];
  dom.overRank.textContent = ranks.find(([min]) => GAME.score >= min)[1];
  dom.hud.classList.add('hidden');
  dom.touch.classList.add('hidden');
  dom.screenOver.classList.remove('hidden');
}

function togglePause() {
  if (GAME.state === 'playing') {
    GAME.state = 'paused';
    dom.screenPause.classList.remove('hidden');
    audio.stopBgm();
  } else if (GAME.state === 'paused') {
    GAME.state = 'playing';
    dom.screenPause.classList.add('hidden');
    audio.startBgm();
  }
}

function backToMenu() {
  GAME.state = 'menu';
  audio.stopBgm();
  endPull();
  moles.clear();
  pickups.clear();
  dom.screenPause.classList.add('hidden');
  dom.screenOver.classList.add('hidden');
  dom.hud.classList.add('hidden');
  dom.touch.classList.add('hidden');
  dom.screenStart.classList.remove('hidden');
  dom.bestLine.textContent = GAME.best > 0 ? `历史最佳: ${GAME.best} 分` : '';
}

// 难度选择
const DIFF_DESCS = {
  easy: '120秒 · 萝卜长得快 · 鼹鼠少且懒 · 拔取更轻松',
  normal: '90秒 · 标准节奏 · 经典挑战',
  hard: '60秒 · 鼹鼠成群出没 · 萝卜难拔 · 高手专用',
};
function refreshDiffUI() {
  document.querySelectorAll('.diff-btn').forEach(b => b.classList.toggle('active', b.dataset.diff === diffKey));
  $('diff-desc').textContent = DIFF_DESCS[diffKey];
}
document.querySelectorAll('.diff-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    diffKey = btn.dataset.diff;
    DIFF = DIFFICULTIES[diffKey];
    localStorage.setItem('bunnyRadishDiff', diffKey);
    refreshDiffUI();
    audio.ensure();
    audio.tick();
  });
});
refreshDiffUI();

// 拔萝卜方式选择
const MODE_DESCS = {
  mash: '基础均速自动上涨，连按加速——按得越快拔得越快，手速就是正义!',
  hold: '按住空格（或按住按钮）以均速蓄力，松手会回落，稳扎稳打',
};
function refreshModeUI() {
  document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === pullMode));
  $('mode-desc').textContent = MODE_DESCS[pullMode];
}
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    pullMode = btn.dataset.mode;
    localStorage.setItem('bunnyRadishPullMode', pullMode);
    refreshModeUI();
    audio.ensure();
    audio.tick();
  });
});
refreshModeUI();

// 小兔形象选择
const STYLE_DESCS = {
  classic: '最初的小白兔，圆润朴素',
  chibi: '大头大眼小身子，软萌担当',
  overall: '蓝色背带裤+小黄扣，下地干活版',
  ribbon: '耳朵上别只红蝴蝶结，乖',
  scarf: '红围巾小冒险家，风雪无阻',
};
function refreshStyleUI() {
  document.querySelectorAll('.style-btn').forEach(b => b.classList.toggle('active', b.dataset.style === bunnyStyle));
  $('style-desc').textContent = STYLE_DESCS[bunnyStyle] || '';
}
document.querySelectorAll('.style-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    bunnyStyle = btn.dataset.style;
    localStorage.setItem('bunnyRadishStyle', bunnyStyle);
    bunny.setStyle(bunnyStyle);
    refreshStyleUI();
    stylePreviewT = 2.2; // 推近看清新形象
    document.body.classList.add('style-preview'); // 卡片左移让出画面
    clearTimeout(stylePreviewTO);
    stylePreviewTO = setTimeout(() => document.body.classList.remove('style-preview'), 2300);
    audio.ensure();
    audio.tick();
  });
});
refreshStyleUI();

// 按钮
$('btn-start').addEventListener('click', startGame);
$('btn-retry').addEventListener('click', startGame);
$('btn-menu').addEventListener('click', backToMenu);
$('btn-resume').addEventListener('click', togglePause);
$('btn-quit').addEventListener('click', backToMenu);
$('btn-pause').addEventListener('click', togglePause);
$('btn-mute').addEventListener('click', () => {
  audio.ensure();
  const m = !audio.muted;
  audio.setMuted(m);
  $('btn-mute').textContent = m ? '🔇' : '🔊';
});

// ================= 触屏控制 =================
if (isTouchDevice) {
  // 长按不弹系统菜单，避免拖摇杆时被中断
  window.addEventListener('contextmenu', e => e.preventDefault());
  const zone = dom.joystickZone;
  const R = 45;
  zone.addEventListener('pointerdown', e => {
    e.preventDefault();
    const r = zone.getBoundingClientRect(); // 摇杆底座挂在 zone 下，坐标要转 zone 局部
    joy.active = true;
    joy.id = e.pointerId;
    joy.originX = e.clientX;
    joy.originY = e.clientY;
    dom.joyBase.classList.remove('idle');
    dom.joyBase.style.display = 'block';
    dom.joyBase.style.left = `${e.clientX - r.left - 60}px`;
    dom.joyBase.style.top = `${e.clientY - r.top - 60}px`;
    try { zone.setPointerCapture(e.pointerId); } catch (_) { /* 合成事件/边缘情况容错 */ }
  });
  zone.addEventListener('pointermove', e => {
    if (!joy.active || e.pointerId !== joy.id) return;
    let dx = e.clientX - joy.originX;
    let dy = e.clientY - joy.originY;
    const len = Math.hypot(dx, dy);
    if (len > R) { dx = dx / len * R; dy = dy / len * R; }
    joy.dx = dx / R;
    joy.dy = dy / R;
    dom.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  });
  const endJoy = e => {
    if (e.pointerId !== joy.id) return;
    joy.active = false;
    joy.dx = 0; joy.dy = 0;
    // 回到低位待机提示，玩家始终能看到摇杆在哪
    dom.joyBase.style.display = '';
    dom.joyBase.style.left = '';
    dom.joyBase.style.top = '';
    dom.joyBase.classList.add('idle');
    dom.joyKnob.style.transform = 'translate(-50%, -50%)';
  };
  zone.addEventListener('pointerup', endJoy);
  zone.addEventListener('pointercancel', endJoy);

  dom.btnPullTouch.addEventListener('pointerdown', e => {
    e.preventDefault();
    pullTouchHold = true;
    onPress();
  });
  const endTouchPull = () => { pullTouchHold = false; };
  dom.btnPullTouch.addEventListener('pointerup', endTouchPull);
  dom.btnPullTouch.addEventListener('pointercancel', endTouchPull);
  dom.btnPullTouch.addEventListener('pointerleave', endTouchPull);
}

// ================= 主循环 =================
const clock = new THREE.Clock();
let elapsed = 0;
const camOffset = new THREE.Vector3(0, 13.5, 10.5);
const camOffsetPull = new THREE.Vector3(0, 9.5, 7.5);
const camTarget = new THREE.Vector3();
const camLook = new THREE.Vector3();
const moveDir = new THREE.Vector3();

function updatePlaying(dt) {
  // --- 倒计时 ---
  GAME.timeLeft -= dt;
  // 残局保底时钟：越残越容易续
  if (GAME.timeLeft <= 15 && !rescue15) { rescue15 = true; rescueClock(); }
  if (GAME.timeLeft <= 8 && !rescue8) { rescue8 = true; rescueClock(); }
  const sec = Math.ceil(GAME.timeLeft);
  if (sec !== GAME.lastTickSec) {
    GAME.lastTickSec = sec;
    setTimeHud();
    if (sec <= 5 && sec > 0) audio.tick();
  }
  if (GAME.timeLeft <= 0) { gameOver(); return; }

  // --- 双倍得分 buff ---
  if (GAME.fertTimer > 0) {
    GAME.fertTimer -= dt;
    dom.buffT.textContent = Math.ceil(GAME.fertTimer);
    if (GAME.fertTimer <= 0) dom.buff.classList.add('hidden');
  }

  // --- 连击窗口 ---
  if (GAME.comboTimer > 0) {
    GAME.comboTimer -= dt;
    if (GAME.comboTimer <= 0 && GAME.combo > 0) {
      GAME.combo = 0;
      updateHud();
    }
  }

  // --- 移动 ---
  moveDir.set(0, 0, 0);
  if (keys['KeyW'] || keys['ArrowUp']) moveDir.z -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) moveDir.z += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) moveDir.x -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) moveDir.x += 1;
  if (joy.active && (Math.abs(joy.dx) > 0.15 || Math.abs(joy.dy) > 0.15)) {
    moveDir.x += joy.dx;
    moveDir.z += joy.dy;
  }
  // 拔萝卜过程中按任意移动键 → 取消拔萝卜（萝卜保持成熟可再拔），立即恢复移动
  if (PULL.active && moveDir.lengthSq() > 0.01) endPull();
  const moving = moveDir.lengthSq() > 0.01;
  if (moving) {
    moveDir.normalize();
    const speed = 6.5;
    bunny.group.position.x = THREE.MathUtils.clamp(bunny.group.position.x + moveDir.x * speed * dt, FIELD.minX, FIELD.maxX);
    bunny.group.position.z = THREE.MathUtils.clamp(bunny.group.position.z + moveDir.z * speed * dt, FIELD.minZ, FIELD.maxZ);
    if (bunnySpin > 0) bunny.group.rotation.y += dt * 16; // 高连击旋转跳
    else bunny.faceDirection(moveDir.x, moveDir.z);
    if (Math.random() < dt * 3) audio.hop();
    // 落地尘土
    dustTimer -= dt;
    if (dustTimer <= 0) {
      dustTimer = 0.22;
      fx.emit('puff', new THREE.Vector3(bunny.group.position.x, 0.12, bunny.group.position.z), 2,
        { speed: 0.7, up: 0.9, size: 0.2, gravity: 2.5, life: 0.35 });
    }
  }
  if (bunnySpin > 0) bunnySpin -= dt;
  resolveCollisions();

  // --- 拔萝卜 ---
  if (PULL.active) {
    PULL.timeLeft -= dt;
    if (pullMode === 'hold') {
      // 长按蓄力：按住以均速上涨，松手缓慢回落
      const held = !!keys['Space'] || pullTouchHold;
      if (held) {
        PULL.progress += dt / PULL.holdTime;
        holdSoundTimer -= dt;
        if (holdSoundTimer <= 0) { audio.press(); holdSoundTimer = 0.11; }
      } else {
        PULL.progress = Math.max(0, PULL.progress - dt * 0.35);
      }
    } else {
      // 连点模式：基础均速自动上涨 + 连按加速（3 次/秒起加，12 次/秒封顶 2 倍）
      const now = performance.now();
      while (pressTimes.length && now - pressTimes[0] > 1000) pressTimes.shift();
      const boost = Math.min(1, Math.max(0, (pressTimes.length - 3) / 9));
      PULL.progress += (dt / PULL.holdTime) * (1 + boost);
      if (boost > 0) {
        holdSoundTimer -= dt;
        if (holdSoundTimer <= 0) { audio.press(); holdSoundTimer = 0.15; }
      }
    }
    if (PULL.active && PULL.progress >= 1) succeedPull();
    // succeedPull 可能已在本帧结束拔取，需重新检查
    if (PULL.active) {
      PULL.radish.data.pullProgress = PULL.progress;
      dom.pullBar.style.width = `${Math.min(100, PULL.progress * 100)}%`;
      dom.pullBar.classList.toggle('hot', PULL.progress > 0.65);
      // 玩家走远则取消
      const d = Math.hypot(PULL.radish.data.x - bunny.group.position.x, PULL.radish.data.z - bunny.group.position.z);
      if (d > 2.6) {
        failPull();
      } else if (PULL.timeLeft <= 0) {
        failPull();
      }
    }
  }

  // --- 萝卜 ---
  for (const rad of radishes) rad.update(dt, elapsed);
  updateDrops(dt, elapsed);
  for (let i = regrowQueue.length - 1; i >= 0; i--) {
    const q = regrowQueue[i];
    q.timer -= dt;
    if (q.timer <= 0) {
      // 找到对应 radish 对象重置
      const rad = radishes.find(r => r.data === q.data);
      if (rad) rad.reset();
      regrowQueue.splice(i, 1);
    }
  }
  // 被拔走的萝卜自动重长
  for (const rad of radishes) {
    if (rad.data.state === 'pulled') {
      rad.data.regrowTimer -= dt;
      if (rad.data.regrowTimer <= 0) rad.reset();
    }
  }

  // --- 拔起飞行动画 ---
  for (let i = flyAnimations.length - 1; i >= 0; i--) {
    const f = flyAnimations[i];
    f.t += dt;
    const plant = f.rad.data.plant;
    plant.position.y += dt * (6 - f.t * 4);
    plant.rotation.y += dt * 10;
    plant.rotation.z = Math.sin(f.t * 20) * 0.3;
    // 弹性 pop：先放大 overshoot 再缩小飞走
    const pop = f.t < 0.12 ? 1 + Math.sin((f.t / 0.12) * Math.PI) * 0.3 : 1;
    const s = Math.max(0.01, 1 - Math.max(0, f.t - 0.1) * 1.2);
    plant.scale.setScalar(pop * s * (0.25 + f.rad.data.growth * 0.75));
    if (f.t > 0.85) {
      flyAnimations.splice(i, 1);
      // reset 由 regrowTimer 处理
    }
  }

  // --- 鼹鼠 ---
  moleTimer -= dt;
  if (moleTimer <= 0) {
    const ripeCount = radishes.filter(r => r.data.state === 'ripe').length;
    if (ripeCount >= 2) {
      const m = moles.spawnMole(radishes, bunny.group.position);
      if (m) audio.mole();
    }
    moleTimer = DIFF.moleGap[0] + Math.random() * (DIFF.moleGap[1] - DIFF.moleGap[0]);
  }
  // 突袭事件：normal/hard 每 22-32s 若成熟 ≥3 连刷 2 只
  raidTimer -= dt;
  if (raidTimer <= 0) {
    raidTimer = 22 + Math.random() * 10;
    if (diffKey !== 'easy') {
      const ripeN = radishes.filter(r => r.data.state === 'ripe').length;
      if (ripeN >= 3) {
        const a = moles.spawnMole(radishes, bunny.group.position);
        const b = moles.spawnMole(radishes, bunny.group.position);
        if (a || b) {
          spawnFloater(new THREE.Vector3(bunny.group.position.x, 2.6, bunny.group.position.z), '⚠ 鼠袭!', 'bad');
          audio.mole();
        }
      }
    }
  }
  moles.update(dt, elapsed, radishes, handleMoleEvent, camera, bunny.group.position);
  checkMoleCollision();
  minimap.update({
    radishes, moles: moles.moles, burrows: moles.burrows,
    plugged: i => moles.isPlugged(i), player: bunny.group.position, t: elapsed,
  });

  // --- 道具 ---
  pickups.checkCollision(bunny.group.position);
  pickups.update(dt, elapsed, handlePickup);

  // --- 塞子 ---
  updateCork(dt, elapsed);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  // hit-stop：拔中瞬间冻结 60ms，增强打击感
  let effDt = dt;
  if (hitstop > 0) { hitstop -= dt; effDt = 0; }

  world.update(effDt, elapsed);
  fx.update(effDt);

  if (GAME.state === 'playing') {
    updatePlaying(effDt);
  }

  // 兔子动画（菜单里也待机跳动）
  const moving = GAME.state === 'playing' && (keys['KeyW'] || keys['KeyA'] || keys['KeyS'] || keys['KeyD'] ||
    keys['ArrowUp'] || keys['ArrowDown'] || keys['ArrowLeft'] || keys['ArrowRight'] || (joy.active && (Math.abs(joy.dx) > 0.15 || Math.abs(joy.dy) > 0.15)));
  bunny.animate(GAME.state === 'paused' ? 0 : effDt, moving && !PULL.active, 1);

  // --- 相机 ---
  const bp = bunny.group.position;
  if (GAME.state === 'menu') {
    if (stylePreviewT > 0) {
      // 换形象预览：相机推近兔子，2 秒后回到环绕
      stylePreviewT -= dt;
      camTarget.set(bp.x + 2.4, 1.9, bp.z + 3.2);
      camera.position.lerp(camTarget, 0.08);
      // lookAt 往相机左侧偏，把兔子推到画面右侧（卡片左移让出的空档）
      camLook.lerp(new THREE.Vector3(bp.x - 1.44, 1.15, bp.z + 1.08), 0.1);
      camera.lookAt(camLook);
    } else {
      // 菜单：缓慢环绕
      const a = elapsed * 0.15;
      camTarget.set(Math.sin(a) * 16, 9, Math.cos(a) * 16);
      camera.position.lerp(camTarget, 0.03);
      camLook.lerp(new THREE.Vector3(0, 1, 0), 0.05);
      camera.lookAt(camLook);
    }
  } else if (window.__FREEZE_CAM__) {
    // 测试/截图模式：相机由外部控制
  } else {
    const off = PULL.active ? camOffsetPull : camOffset;
    camTarget.set(bp.x + off.x, off.y, bp.z + off.z);
    camera.position.lerp(camTarget, 1 - Math.pow(0.001, dt));
    camLook.lerp(new THREE.Vector3(bp.x, 1, bp.z), 1 - Math.pow(0.0001, dt));
    camera.lookAt(camLook);
  }

  // 震屏
  if (shakeTime > 0) {
    shakeTime -= dt;
    const k = Math.max(0, shakeTime / shakeDur);
    camera.position.x += (Math.random() - 0.5) * shakeAmp * k * 2;
    camera.position.y += (Math.random() - 0.5) * shakeAmp * k;
  }
  // FOV punch
  if (fovT > 0) {
    fovT -= dt;
    const k = Math.max(0, fovT / 0.18);
    camera.fov = 50 + Math.sin(k * Math.PI) * 5;
    camera.updateProjectionMatrix();
    if (fovT <= 0) { camera.fov = 50; camera.updateProjectionMatrix(); }
  }

  renderer.render(scene, camera);
}

// ================= 启动 =================
dom.bestLine.textContent = GAME.best > 0 ? `历史最佳: ${GAME.best} 分` : '';
dom.loading.classList.add('hidden');
updateHud();
setTimeHud();
animate();

// 调试钩子（自动化测试用）
window.__GAME__ = { GAME, PULL, radishes, moles, pickups, bunny, startGame, gameOver, camera, scene, THREE, fx,
  setPullMode: m => { pullMode = m; refreshModeUI(); },
  setBunnyStyle: k => { if (BUNNY_STYLES[k]) { bunnyStyle = k; bunny.setStyle(k); refreshStyleUI(); } },
  getBunnyStyle: () => bunnyStyle,
  spawnPickup: (k, x, z) => pickups.spawn(k, x, z),
  debugTimeBonus: () => pullTimeBonus({ time: 2 }),
  resetRescue: () => { rescue15 = false; rescue8 = false; },
  corkDebug: {
    spawn: (x, z) => {
      // 调试用强制刷新：场上已有塞子（自然刷新的）先清掉，保证新塞子真的落在脚边
      if (cork.ground) { scene.remove(cork.ground.mesh); cork.ground = null; }
      spawnCorkGround(x, z);
    },
    give: () => { cork.carried = true; dom.cork.classList.remove('hidden'); },
    state: () => ({ carried: cork.carried, ground: !!cork.ground, flying: cork.flying.length,
      open: moles.openBurrowCount(), plugged: moles.pluggedCount() }),
  } };