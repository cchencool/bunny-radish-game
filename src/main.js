import * as THREE from 'three';
import { buildWorld, FIELD, BASKET_POS } from './world.js';
import { createBunny, BUNNY_STYLES } from './bunny.js';
import { createRadish, TUNING } from './radish.js';
import { createMoleManager } from './mole.js';
import { createMinimap } from './minimap.js';
import { createPickupManager, EQUIP_KINDS, ITEM_META } from './pickups.js';
import { createFx } from './fx.js';
import { createHarvest } from './harvest.js';
import { applyCostume, OUTFIT_SLOTS, OUTFIT_PARTS, OUTFIT_PRESETS, matchedPreset, emptyOutfit, attachedParts } from './costume.js';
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
// 1-4 人：P1-P4 形象/配色各自独立（localStorage 按玩家存）
const DEFAULT_STYLES = ['ribbon', 'scarf', 'classic', 'chibi'];
const bunnyStyles = DEFAULT_STYLES.map((d, i) => {
  const k = localStorage.getItem('bunnyRadishStyle' + (i + 1));
  return BUNNY_STYLES[k] ? k : d;
});
let pMode = localStorage.getItem('bunnyRadishPMode');
if (pMode !== 'coop' && pMode !== 'vs') pMode = '1'; // 1 | coop | vs
let pCount = parseInt(localStorage.getItem('bunnyRadishPCount') || '2', 10);
if (![2, 3, 4].includes(pCount)) pCount = 2; // 多人人数（coop/vs 下 2-4）
const TINT_COLORS = [0xffffff, 0xffc9de, 0xe8c9a0, 0xbcc8d8]; // 白/粉/奶茶/灰蓝：4P 配色区分
let tintIdx = [0, 1, 2, 3];
const bunnyPool = [0, 1, 2, 3].map(i => createBunny(bunnyStyles[i]));
bunnyPool.forEach((b, i) => {
  b.group.position.set((i - 1.5) * 2.2, 0, 7);
  scene.add(b.group); // 仅活跃玩家可见（resetPlayers 控制）
});
const bunny = bunnyPool[0]; // P1 兼容别名（菜单待机 / 调试钩子）

// 配装（P1-P4 各自独立）：四部位自由组合 + 预设套装，localStorage 持久化
function loadOutfit(i) {
  const cfg = emptyOutfit();
  try {
    const raw = JSON.parse(localStorage.getItem('bunnyRadishOutfit' + (i + 1)) || 'null');
    if (raw && typeof raw === 'object') {
      for (const slot of OUTFIT_SLOTS) {
        const v = raw[slot.key];
        if (typeof v === 'string' && OUTFIT_PARTS[slot.key].some(p => p.id === v)) cfg[slot.key] = v;
      }
    }
  } catch (_) { /* 损坏数据按无配装处理 */ }
  return cfg;
}
function saveOutfit(i) {
  localStorage.setItem('bunnyRadishOutfit' + (i + 1), JSON.stringify(outfits[i]));
}
const outfits = [0, 1, 2, 3].map(i => loadOutfit(i));
bunnyPool.forEach((b, i) => applyCostume(b, outfits[i]));
const moles = createMoleManager(scene);
const pickups = createPickupManager(scene);
const minimap = createMinimap(document.getElementById('minimap'));
const fx = createFx(scene);
const harvest = createHarvest(scene); // 围栏外收获筐：拔走的萝卜越堆越高

// juice 状态
let hitstop = 0;
let shakeTime = 0, shakeDur = 0.001, shakeAmp = 0;
let fovT = 0;
let dustTimer = 0;
let stylePreviewT = 0; // 菜单里换形象时相机推近预览
let stylePreviewTO = 0;
function shake(amp, dur) { shakeAmp = amp; shakeDur = dur; shakeTime = dur; }

// ================= 塞子（堵鼹鼠洞） =================
// 捡拾塞子 → 靠近未塞的洞自动塞住；被塞的洞不出鼹鼠。
// 不变量：至少保留 2 个未塞的洞，否则鼹鼠把任意一个塞子推出来丢走。
const cork = { carrier: -1, ground: null, spawnT: 3, flying: [] }; // carrier: 携带者玩家 idx，-1 = 无人携带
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
  if (cork.ground || cork.carrier >= 0) return;
  const mesh = buildCorkMesh();
  mesh.position.set(x, 0.15, z);
  scene.add(mesh);
  cork.ground = { x, z, mesh, phase: Math.random() * 6 };
}

function plugBurrow(i) {
  cork.carrier = -1;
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
      if (!cork.ground && cork.carrier < 0) {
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
    // 任一玩家碰到即拾起（双人谁近谁拿）
    const picker = players.reduce((a, b) =>
      (Math.hypot(a.bunny.group.position.x - g.x, a.bunny.group.position.z - g.z) <=
       Math.hypot(b.bunny.group.position.x - g.x, b.bunny.group.position.z - g.z)) ? a : b);
    const d = Math.hypot(g.x - picker.bunny.group.position.x, g.z - picker.bunny.group.position.z);
    if (d < 1.0 && cork.carrier < 0) {
      scene.remove(g.mesh);
      cork.ground = null;
      cork.carrier = picker.idx;
      audio.powerup();
      spawnFloater(new THREE.Vector3(picker.bunny.group.position.x, 2, picker.bunny.group.position.z),
        `P${picker.idx + 1} 捡到塞子！`, 'big');
      dom.cork.textContent = `🪵 P${picker.idx + 1} 拿着塞子 → 去塞鼹鼠洞`;
      dom.cork.classList.remove('hidden');
    }
    return;
  }

  if (cork.carrier < 0) {
    cork.spawnT -= dt;
    // 塞子刷新更勤，保证随时有得捡
    if (cork.spawnT <= 0) {
      cork.spawnT = 8 + Math.random() * 6;
      spawnCorkGround(-11 + Math.random() * 22, -8 + Math.random() * 16);
    }
    return;
  }

  // 携带中：携带者靠近未塞的洞自动塞住
  const bp = players[cork.carrier].bunny.group.position;
  for (const b of moles.burrows) {
    if (moles.isPlugged(b.i)) continue;
    if (Math.hypot(b.x - bp.x, b.z - bp.z) < 1.1) { plugBurrow(b.i); break; }
  }
}

function resetCork() {
  cork.carrier = -1;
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
  pullUI2: $('pull-ui2'), pullBar2: $('pull-bar2'), pullLabel2: $('pull-label2'),
  pullUI3: $('pull-ui3'), pullBar3: $('pull-bar3'), pullLabel3: $('pull-label3'),
  pullUI4: $('pull-ui4'), pullBar4: $('pull-bar4'), pullLabel4: $('pull-label4'),
  score2: $('hud-score2'), score2Wrap: $('hud-score2-wrap'), pdot1: $('pdot1'), pdot2: $('pdot2'),
  score3: $('hud-score3'), score3Wrap: $('hud-score3-wrap'), pdot3: $('pdot3'),
  score4: $('hud-score4'), score4Wrap: $('hud-score4-wrap'), pdot4: $('pdot4'),
  floaters: $('floaters'), minimap: $('minimap'),
  screenStart: $('screen-start'), screenPause: $('screen-pause'), screenOver: $('screen-over'),
  overScore: $('over-score'), overCount: $('over-count'), overCombo: $('over-combo'),
  overRank: $('over-rank'), overBest: $('over-best'), bestLine: $('best-line'),
  touch: $('touch-controls'), joystickZone: $('joystick-zone'), joyBase: $('joystick-base'), joyKnob: $('joystick-knob'),
  btnPullTouch: $('btn-pull-touch'),
  loading: $('loading'),
};

const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;

// ================= 全屏（独立全屏，像 PPT 播放一样隐藏浏览器标签栏/地址栏） =================
const fsDocEl = document.documentElement;
function fsSupported() {
  return !!(fsDocEl.requestFullscreen || fsDocEl.webkitRequestFullscreen || fsDocEl.webkitRequestFullScreen);
}
function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement || document.webkitCurrentFullScreenElement);
}
function isStandaloneApp() {
  const mm = window.matchMedia;
  return !!(window.navigator.standalone === true
    || (mm && (mm('(display-mode: standalone)').matches || mm('(display-mode: fullscreen)').matches)));
}
async function enterFullscreen() {
  if (isFullscreen()) return true;
  if (!fsSupported()) return false;
  try {
    if (fsDocEl.requestFullscreen) await fsDocEl.requestFullscreen({ navigationUI: 'hide' });
    else if (fsDocEl.webkitRequestFullscreen) await fsDocEl.webkitRequestFullscreen();
    else if (fsDocEl.webkitRequestFullScreen) await fsDocEl.webkitRequestFullScreen();
    return true;
  } catch (_) { return false; } // 浏览器拒绝（无用户手势/策略禁止）时静默降级
}
async function exitFullscreen() {
  if (!isFullscreen()) return;
  try {
    if (document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
    else if (document.webkitCancelFullScreen) await document.webkitCancelFullScreen();
  } catch (_) { /* 忽略 */ }
}
async function toggleFullscreen() {
  if (isFullscreen()) await exitFullscreen();
  else await enterFullscreen();
  refreshFullscreenUI();
}
function refreshFullscreenUI() {
  const fs = isFullscreen();
  const canFs = fsSupported();
  const standalone = isStandaloneApp();
  document.body.classList.toggle('is-fullscreen', fs);
  document.body.classList.toggle('fs-unsupported', !canFs && !standalone);
  document.querySelectorAll('.fs-btn').forEach(btn => {
    btn.textContent = fs ? '⤢' : '⛶';
    btn.title = fs ? '退出全屏' : '全屏（隐藏浏览器标签栏）';
    btn.setAttribute('aria-label', btn.title);
  });
  document.querySelectorAll('.fs-btn-text').forEach(btn => {
    btn.textContent = fs ? '⤢ 退出全屏' : '⛶ 全屏游玩';
  });
  const hint = $('fs-hint');
  if (hint) hint.hidden = !(!canFs && !standalone);
  // 全屏/退出全屏后可用视口变化，主动校正画布尺寸（部分浏览器不触发 resize）
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}
document.addEventListener('fullscreenchange', refreshFullscreenUI);
document.addEventListener('webkitfullscreenchange', refreshFullscreenUI);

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
let autoPull = localStorage.getItem('bunnyRadishAutoPull') === '1'; // 正面贴近成熟萝卜自动开拔
let pullTouchHold = false; // 手机按钮按住状态
let holdSoundTimer = 0;
// 玩法模式：classic=限时挑战 | endless=时间无限+道具不消失（场上满额停刷） | practice=单萝卜单框搬移练习（无鼹鼠/道具/计时）
let gameMode = localStorage.getItem('bunnyRadishGameMode');
if (gameMode !== 'endless' && gameMode !== 'practice') gameMode = 'classic';
// 道具丰度：low=少（同屏最多 3、刷新慢）| normal=正常（默认，调整道具量之前的状态）| high=多（装备类加权、磁铁减刷）
let itemRich = localStorage.getItem('bunnyRadishItemRich');
if (itemRich !== 'low' && itemRich !== 'high') itemRich = 'normal';
function applyPickupConfig() {
  pickups.configure({ expire: gameMode !== 'endless', rich: itemRich });
}
// Joy-Con 握持：h=横持（默认，侧躺映射）/ v=竖持（竖直握姿，方向按键与摇杆整体顺时针转 90°）
let gpGrip = localStorage.getItem('bunnyRadishGpGrip') === 'v' ? 'v' : 'h';
// 练习模式的筐
let practiceBasket = null;

const GAME = {
  state: 'menu', // menu | playing | paused | over
  score: 0,
  timeLeft: DIFF.time,
  runTime: 0, // 持续/练习模式的已用时间（正计时）
  radishCount: 0,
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

// ================= 玩家（1-4 人：单人 / 协作 / 对战） =================
function makePull() {
  return { active: false, radish: null, progress: 0, timeLeft: 0, holdTime: 0 };
}
// 每名玩家独立：拔取状态 / 连击 / 分数（对战）/ 旋转跳
const players = [];
function makePlayer(idx) {
  return {
    idx,
    bunny: bunnyPool[idx],
    style: bunnyStyles[idx],
    tint: TINT_COLORS[tintIdx[idx]],
    score: 0, pulls: 0,
    combo: 0, comboTimer: 0, maxCombo: 0,
    pull: makePull(),
    pressTimes: [],
    autoPull: false, // 当前拔取是否由「自动开拔」触发（长按模式自动蓄力）
    autoCd: 0, // 自动开拔冷却，避免刚取消/失败后立刻重新触发
    spin: 0,
    moving: false,
    slots: [null, null], // 装备格：最多 2 件道具
    hintT: 0,
    carry: null, // 练习模式：头顶扛着的萝卜 { rad }
  };
}
function resetPlayers() {
  players.length = 0;
  players.push(makePlayer(0));
  if (pMode !== '1') for (let i = 1; i < pCount; i++) players.push(makePlayer(i));
  for (const pl of players) {
    pl.bunny.setStyle(pl.style);
    pl.bunny.setTint(pl.tint);
    applyCostume(pl.bunny, outfits[pl.idx]); // setStyle 重建 rig 后重新挂配装
  }
  bunnyPool.forEach((b, i) => { b.group.visible = i < players.length; });
}
resetPlayers(); // 菜单待机：按所选模式预览兔子

function playerMid() {
  let x = 0, z = 0;
  for (const pl of players) { x += pl.bunny.group.position.x; z += pl.bunny.group.position.z; }
  return { x: x / players.length, z: z / players.length };
}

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
  if (e.code === 'Space') onPress(0);
  if (e.code === 'Enter' || e.code === 'NumpadEnter') onPress(players.length > 1 ? 1 : 0);
  if (e.code === 'KeyR' && players.length > 2) onPress(2);
  if (e.code === 'KeyO' && players.length > 3) onPress(3);
  if (e.code === 'KeyX') discardFor(0);
  if (e.code === 'ShiftRight' || e.code === 'Numpad0') discardFor(players.length > 1 ? 1 : 0);
  if (e.code === 'KeyV' && players.length > 2) discardFor(2);
  if (e.code === 'Semicolon' && players.length > 3) discardFor(3);
  if (e.code === 'KeyP' || e.code === 'Escape') {
    // 连接界面 / 配装页优先响应返回关闭，其余情况才切换暂停
    if (gpScreenOpen) { closeGamepadScreen(); return; }
    if (outfitOpen) { closeOutfitScreen(); return; }
    togglePause();
  }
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

// P1 WASD / P2 方向键 / P3 TFGH / P4 IJKL（4 人各占一块键区，互不冲突）
const KEYMAPS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
  { up: 'KeyT', down: 'KeyG', left: 'KeyF', right: 'KeyH' },
  { up: 'KeyI', down: 'KeyK', left: 'KeyJ', right: 'KeyL' },
];
// 各玩家拔取键（hold 模式按住判定用；边沿触发在 keydown 里）
const HOLD_KEYS = [['Space'], ['Enter', 'NumpadEnter'], ['KeyR'], ['KeyO']];

function readMoveDir(pl) {
  const d = { x: 0, z: 0 };
  const km = KEYMAPS[pl.idx];
  if (players.length === 1) {
    // 单人：WASD 与方向键都归 P1
    if (keys.KeyW || keys.ArrowUp) d.z -= 1;
    if (keys.KeyS || keys.ArrowDown) d.z += 1;
    if (keys.KeyA || keys.ArrowLeft) d.x -= 1;
    if (keys.KeyD || keys.ArrowRight) d.x += 1;
  } else {
    if (keys[km.up]) d.z -= 1;
    if (keys[km.down]) d.z += 1;
    if (keys[km.left]) d.x -= 1;
    if (keys[km.right]) d.x += 1;
  }
  if (pl.idx === 0 && joy.active && (Math.abs(joy.dx) > 0.15 || Math.abs(joy.dy) > 0.15)) {
    d.x += joy.dx;
    d.z += joy.dy;
  }
  // 手柄（Switch Joy-Con / Pro 手柄）：左摇杆/十字键
  const gp = readGamepad(pl);
  d.x += gp.x;
  d.z += gp.z;
  return d;
}

// ================= 手柄（Switch Joy-Con 单只横持 / Switch Pro / 通用手柄） =================
// 每个手柄按槽位（gp.index）分配角色 P1-P4，可在「手柄连接」界面确认/互换；
// 新接上的手柄默认按最低空闲角色位自动分配（多个 Joy-Con 各控一只兔）。
// 移动 = 左摇杆(0/1) 或十字键(12-15)；拔 = A/B/SL/SR(0,1,4,5) 等；丢弃 = 摇杆按下(10,11)；菜单 = -(8)/+(9)
const GP_MENU_BTNS = [8, 9];
const gpState = [0, 1, 2, 3].map(() => ({ prev: {}, pullNow: false }));
// 分配表：内存中按当前槽位 slot -> playerIdx（-1 表示不控制）；
// 持久化按「设备身份 deviceKey」存储，避免断开重连 / index 变化 / 刷新页面后角色错位。
const gpStored = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem('bunnyRadishGpAssign') || '{}');
    if (raw && raw.v === 2 && raw.byId && typeof raw.byId === 'object') {
      const byId = {};
      for (const k in raw.byId) {
        const v = raw.byId[k];
        if (Number.isInteger(v) && v >= -1 && v <= 3) byId[k] = v;
      }
      return { byId, legacy: {} };
    }
    // 旧版格式：{ "0": 0, "1": 1 }（按槽位），首次刷新时迁移到设备身份
    const legacy = {};
    for (const k in raw) {
      const v = raw[k];
      if (Number.isInteger(v) && v >= -1 && v <= 3) legacy[k] = v;
    }
    return { byId: {}, legacy };
  } catch (_) { return { byId: {}, legacy: {} }; }
})();
const gpAssign = {}; // 当前帧：slot -> playerIdx
const gpAssignById = gpStored.byId; // 设备身份 deviceKey -> playerIdx
const gpLegacySlot = gpStored.legacy; // 旧版按槽位分配（一次性迁移）
let gpEntries = []; // 当前连接的手柄 [{ slot, gp, info, profile, deviceKey, virtualHalf? }]
let gpIgnoredPairs = 0; // 本帧被过滤的 Joy-Con 合并款数量
let gpIgnoredDupPairs = 0; // 本帧被去重的重复 Joy-Con 组合条目数量（保留任天堂原生接口那条）
let gpDiagText = ''; // 连接界面底部：浏览器原始槽位占用情况诊断
let gpKnownKeys = new Set(); // 上一帧已识别设备身份 key（检测热插拔新增）
let gpHotplugText = ''; // 连接界面顶部热插拔提示
let gpRescanTimers = [];
const gpMenuPrev = {}; // slot -> 菜单键上一帧状态（边沿触发）
let gpSig = null; // 连接/分配签名，变化时刷新摘要与界面
let gpScreenOpen = false;
let gpStep = 1; // 连接界面步骤：1 确认手柄 / 2 分配角色
let gpNextArmed = false; // 步骤 1 达到最小确认数后，松开确认键才允许按键推进到步骤 2
let gpNewlyConfirm = false; // 本帧刚确认了新手柄：该次按键视为确认输入，不推进步骤
const gpConfirmed = {}; // 本次打开界面已确认的手柄：`slot|id` -> true
let gpFocus = null; // 手柄菜单导航当前高亮的元素
const gpNavState = {}; // slot -> { confirm, back, dir, timer } 菜单导航边沿状态

function saveGpAssign() {
  try {
    localStorage.setItem('bunnyRadishGpAssign', JSON.stringify({ v: 2, byId: gpAssignById }));
  } catch (_) { /* 隐私模式忽略 */ }
}

// 从 id 提取任天堂产品号（2006=L / 2007=R / 2009=Pro / 200e=握把或合并款）；仅在 id 含任天堂特征时采信
function gpProductId(id) {
  if (!/nintendo|joy-?con|pro\s*controller|057e/i.test(id)) return '';
  const m = id.match(/\b(2006|2007|2009|200e)\b/i);
  return m ? m[1].toLowerCase() : '';
}

// 识别手柄类型（按 id 名称 / 任天堂厂商号 057e + 产品号；兼容「Vendor: 057e Product: 2009」这类分离写法）
function classifyGamepad(gp) {
  const id = String(gp.id || '');
  const low = id.toLowerCase();
  const pid = gpProductId(id);
  const isJc = /joy-?con/i.test(low) || pid === '2006' || pid === '2007';
  // 合并款：Chrome 名称为「Joy-Con L+R」（产品号 200e，握把/复合设备），macOS 类别为「Nintendo Switch JoyCon (L/R)」。
  // 与两只独立 Joy-Con 同时出现时需过滤，避免同一组 Joy-Con 被当成两个玩家。
  if (pid === '200e' || (isJc && (
    /\bpair\b/i.test(low) || /combined/i.test(low)
    || /joy-?con\s*l\s*[+\/&]\s*r/i.test(id)
    || /\(\s*l\s*[+\/&]\s*r\s*\)/i.test(id)
    || /\(\s*l\s*\)\s*[+&\/]\s*\(?\s*r/i.test(id)
    || /(left|左)\s*[+\/&]\s*(right|右)/i.test(id)))) {
    return { kind: 'joycon-pair', side: '', label: 'Joy-Con 组合', badge: '左右合并' };
  }
  // Switch Joy-Con 单只：L=057e:2006，R=057e:2007
  if (isJc) {
    let side = '';
    if (pid === '2006' || /\(\s*l\s*\)|joy-?con[\s_-]*l\b|\bleft\b|左/i.test(id)) side = 'L';
    else if (pid === '2007' || /\(\s*r\s*\)|joy-?con[\s_-]*r\b|\bright\b|右/i.test(id)) side = 'R';
    return {
      kind: 'joycon', side,
      label: side ? `Joy-Con (${side})` : 'Joy-Con 单只',
      badge: side ? `横持 ${side === 'L' ? '左' : '右'} Joy-Con` : '横持模式',
    };
  }
  // Switch Pro 手柄：057e:2009
  if (/pro\s*controller/i.test(low) || pid === '2009') {
    return { kind: 'pro', side: '', label: 'Switch Pro 手柄', badge: '标准模式' };
  }
  return {
    kind: 'generic', side: '',
    label: id ? id.replace(/\s*\(.*$/, '').slice(0, 26) || '通用手柄' : '通用手柄',
    badge: '标准映射',
  };
}

// 过滤被浏览器误暴露成手柄的键盘/鼠标/触控板/无线键鼠接收器等非手柄 HID（如 Wireless Link-KM）
function isNonGamepadDevice(info, gp) {
  if (!info || info.kind !== 'generic') return false;
  const id = String((gp && gp.id) || '');
  const low = id.toLowerCase();
  // 明确是常见通用手柄的保留
  if (/xbox|dualshock|dualsense|playstation|gamepad|game controller|8bitdo|hori|stadia|steam/i.test(low)) return false;
  return /\b(keyboard|kbd|mouse|touchpad|trackpad|presenter|remote)\b|link[-_ ]?km\b/i.test(low);
}

// 肩键并入：保证 ZL/L/ZR/R 四族肩键（标准索引 4-7）都能触发拔取
function mergeShoulders(btns) {
  return Array.from(new Set([...(btns || []), 4, 5, 6, 7]));
}
// Joy-Con 配置收尾：肩键补全（竖持的整体 90° 旋转在 readGamepad 输出端统一处理，避免 dirMap 二次旋转）
function finishJoyconProfile(prof) {
  prof.pullBtns = mergeShoulders(prof.pullBtns);
  return prof;
}

// 游戏内按钮不再控制移动，改为触发拔取：把方向键/十字键并入拔取键集合。
// 菜单确认仍只认肩键（menuConfirmBtns），避免方向键在菜单里被当成确认键。
function mergeDirToPull(prof) {
  prof.menuConfirmBtns = (prof.pullBtns || []).slice();
  const btns = new Set(prof.pullBtns || []);
  if (prof.dirMap) for (const d of prof.dirMap) btns.add(d.b);
  if (prof.dpad) { btns.add(12); btns.add(13); btns.add(14); btns.add(15); }
  prof.pullBtns = Array.from(btns);
  return prof;
}

function profileFor(info, gp) {
  return mergeDirToPull(profileForRaw(info, gp));
}

function profileForRaw(info, gp) {
  // Chrome 任天堂驱动对单只 Joy-Con 已重映射为「横持」标准布局（id 带 Vendor: 057e Product: 2007 等）：
  // 摇杆与按键都已由浏览器旋转，此时不能再自行旋转，否则方向会错。
  // 而 iOS/macOS WebKit 的 GameController.framework 标准映射（id 无任天堂产品号）不做横持重映射，
  // 且 ABXY 按标签顺序映射为 A=0 / B=1 / X=2 / Y=3；这类环境需要由游戏自行旋转并按横持位置映射。
  const standard = String((gp && gp.mapping) || '') === 'standard';
  const pid = gpProductId(String((gp && gp.id) || ''));
  if (info.kind === 'joycon') {
    if (standard && pid) {
      // 浏览器已做横持重映射的单只 Joy-Con：
      // 摇杆直接是标准左摇杆；面板/方向按钮 0-3 已旋转成菱形（0 下 / 1 右 / 2 左 / 3 上），
      // 同样可用于方向控制；肩键（SL/SR→4/5、ZL/ZR→6/7、L/R→8）用于拔萝卜。
      const prof = {
        axesRot: 'none',
        pullBtns: [4, 5, 6, 7, 8],
        dropBtns: [10, 11],
        dpad: false,
        dirMap: [
          { b: 0, x: 0, z: 1 },  // 下
          { b: 1, x: 1, z: 0 },  // 右
          { b: 2, x: -1, z: 0 }, // 左
          { b: 3, x: 0, z: -1 }, // 上
        ],
        // 标准映射下单只 Joy-Con 的 8 号键是 L/R 肩键（会误触暂停），菜单键只认 9（-/+）
        menuBtns: [9],
        // 菜单导航专用：浏览器横持重映射后的标准索引（0 下 / 1 右 / 2 左 / 3 上）；
        // 确认：L 下 / R X（索引 1），返回：L 上 / R B（索引 2），上：L 右 / R Y（索引 3），下：L 左 / R A（索引 0）
        menuNav: { confirm: [1], back: [2], up: [3], down: [0] },
        standard,
      };
      return finishJoyconProfile(prof);
    }
    const isL = info.side === 'L';
    const isR = info.side === 'R';
    // 无产品号（WebKit/GameController 标准映射）按标签序 A=0/B=1/X=2/Y=3；
    // 任天堂驱动但 mapping 为空时仍按竖直布局 B=0/A=1/Y=2/X=3。
    const gcLabel = !pid;
    const rightDirs = gcLabel
      ? [
        { b: 0, x: 0, z: 1 },   // A → 屏幕下
        { b: 1, x: -1, z: 0 },  // B → 屏幕左
        { b: 2, x: 1, z: 0 },   // X → 屏幕右
        { b: 3, x: 0, z: -1 },  // Y → 屏幕上
      ]
      : [
        { b: 0, x: -1, z: 0 },  // B → 屏幕左
        { b: 1, x: 0, z: 1 },   // A → 屏幕下
        { b: 2, x: 0, z: -1 },  // Y → 屏幕上
        { b: 3, x: 1, z: 0 },   // X → 屏幕右
      ];
    const prof = {
      axesRot: isL ? 'L' : isR ? 'R' : 'none',
      axesAny: standard && !pid,
      // 肩键用于拔取，面板/方向按钮只用于方向控制
      pullBtns: standard && !pid ? [4, 5, 6, 7] : isL ? [4, 6, 18, 19] : isR ? [5, 7, 20, 21] : [4, 5, 6, 7],
      dropBtns: [10, 11],
      dpad: false,
      dirMap: isL
        ? [
          { b: 12, x: -1, z: 0 }, // 物理上 → 屏幕左
          { b: 13, x: 1, z: 0 },  // 物理下 → 屏幕右
          { b: 14, x: 0, z: 1 },  // 物理左 → 屏幕下
          { b: 15, x: 0, z: -1 }, // 物理右 → 屏幕上
        ]
        : isR ? rightDirs : undefined,
      menuBtns: isL ? [8] : isR ? [9] : [8, 9],
      // 仅菜单导航使用（游戏内方向按钮映射不作用于菜单）
      menuNav: isL
        ? { confirm: [13], back: [12], up: [15], down: [14] }
        : isR
          ? (gcLabel
            ? { confirm: [2], back: [1], up: [3], down: [0] } // X 确认 / B 返回 / Y 上 / A 下
            : { confirm: [3], back: [0], up: [2], down: [1] })
          : null,
      standard,
    };
    return finishJoyconProfile(prof);
  }
  if (info.kind === 'pro') {
    return {
      axesRot: 'none', pullBtns: [0, 1, 4, 5, 6, 7], dropBtns: [10, 11], dpad: true,
      menuBtns: [8, 9], standard,
    };
  }
  // 通用手柄 / 仅存在合并款 Joy-Con 时：走标准映射（左摇杆 + 十字键 + A/B/L/R）
  return {
    axesRot: 'none', pullBtns: [0, 1, 4, 5, 6, 7], dropBtns: [10, 11], dpad: true,
    menuBtns: [8, 9], standard,
  };
}

// 确认手柄用：同一 slot 且同一设备 id 才视为已确认
function gpKeyOf(e) { return `${e.slot}|${e.gp.id || ''}`; }
function isGpConfirmed(e) { return !!gpConfirmed[gpKeyOf(e)]; }
// 最小需确认的手柄数：单人 1 个（给 P1 用）；多人 = 人数-1（P1 默认键盘/触屏）。
// 以已连接数为上限，多余的手柄不必逐一确认即可进入步骤 2
function requiredGpConfirm() {
  const base = pMode === '1' ? 1 : Math.max(1, pCount - 1);
  return Math.min(base, gpEntries.length);
}
function gpConfirmEnough() {
  return gpEntries.length > 0 && gpEntries.filter(isGpConfirmed).length >= requiredGpConfirm();
}
// 手柄是否有新输入（相对打开界面时的快照）：打开界面那一下按键/推摇杆不算，避免误确认
function gpInputSnapshot(e) {
  const menu = e.profile.menuBtns || [8, 9];
  const btns = [];
  const gpb = e.gp.buttons || [];
  for (let i = 0; i < gpb.length; i++) {
    // 部分驱动只上报 value/touched 而 pressed 不翻转，一并视为按下
    const b = gpb[i];
    if (!menu.includes(i) && b && (b.pressed || b.value > 0.5 || b.touched)) btns.push(i);
  }
  const axes = e.gp.axes || [];
  let ax = 0;
  for (let i = 0; i < axes.length; i++) ax = Math.max(ax, Math.abs(axes[i] || 0));
  return { btns, ax };
}
const gpInputBase = new Map(); // slot -> 打开界面时的输入快照

// 卡片底部调试信息：index / id / mapping / 按键轴数量（便于排查非标准映射与合并款）
function gpRawText(e) {
  const gp = e.rawGp || e.gp;
  const nb = gp.buttons ? gp.buttons.length : 0;
  const na = gp.axes ? gp.axes.length : 0;
  let rot;
  if (e.virtualHalf) {
    rot = e.virtualHalf === 'L'
      ? '组合拆分·左半(横持映射:摇杆+方向键 / 肩键拔)'
      : '组合拆分·右半(横持映射:摇杆+ABXY方向 / 肩键拔)';
  } else if (e.profile.axesRot !== 'none') {
    rot = `游戏旋转 ${e.profile.axesRot}`;
  } else if (e.info.kind === 'joycon' && e.profile.standard) {
    rot = '浏览器已横持重映射';
  } else {
    rot = '不旋转';
  }
  const idx = e.rawSlot !== undefined ? e.rawSlot : e.slot;
  return `#${idx} · ${gp.id || '未知设备'} · mapping: ${gp.mapping || '未声明'} · ${nb} 键 / ${na} 轴 · 摇杆: ${rot}`;
}

// 读取摇杆原始轴：WebKit 单只 Joy-Con 的摇杆可能落在 axes0/1 或 axes2/3，自动选偏移更大的一组
function gpReadAxes(gp, prof) {
  const axes = (gp && gp.axes) || [];
  let ox = 0;
  if (prof && prof.axesAny) {
    const l = Math.hypot(axes[0] || 0, axes[1] || 0);
    const r = Math.hypot(axes[2] || 0, axes[3] || 0);
    if (r > l) ox = 2;
  }
  return { ax: axes[ox] || 0, az: axes[ox + 1] || 0 };
}

// 把浏览器的「Joy-Con (L/R) / Joy-Con L+R」合并条目虚拟拆成左右两只独立 Joy-Con：
// 左半 = 左摇杆(axes0,1) + 十字键(12-15) + L/ZL(4,6) + L3(10) + −(8)
// 右半 = 右摇杆(axes2,3) + ABXY(0-3) + R/ZR(5,7) + R3(11) + +(9)
// 这样即使浏览器合并上报，两只 Joy-Con 也能各自控制一名角色，并可再与 Pro 手柄同时使用。
function gpSplitButtons(rawGp, half) {
  const rawBtns = rawGp.buttons || [];
  // 左半独占：L/ZL(4,6)、−(8)、L3(10)、方向键(12-15)、SL/SR(18,19)
  // 右半独占：ABXY(0-3)、R/ZR(5,7)、+(9)、R3(11)、SL/SR(20,21)
  const owned = half === 'L'
    ? new Set([4, 6, 8, 10, 12, 13, 14, 15, 18, 19])
    : new Set([0, 1, 2, 3, 5, 7, 9, 11, 20, 21]);
  const len = Math.max(rawBtns.length, 22);
  const arr = [];
  for (let i = 0; i < len; i++) {
    const pressed = owned.has(i) && !!(rawBtns[i] && rawBtns[i].pressed);
    arr.push({ pressed, value: pressed ? 1 : 0 });
  }
  return arr;
}

function makeSplitJoycon(pairEntry, half) {
  const rawGp = pairEntry.gp;
  const base = pairEntry.slot;
  const axesRaw = rawGp.axes || [];
  const axes = half === 'L'
    ? [axesRaw[0] || 0, axesRaw[1] || 0]
    : [axesRaw[2] || 0, axesRaw[3] || 0];
  const view = {
    id: rawGp.id || '',
    mapping: rawGp.mapping || '',
    index: rawGp.index,
    connected: rawGp.connected !== false,
    axes,
    buttons: gpSplitButtons(rawGp, half),
  };
  const info = {
    kind: 'joycon', side: half,
    label: `Joy-Con (${half})`,
    badge: `组合拆分 · 横持${half === 'L' ? '左' : '右'} Joy-Con`,
  };
  const isL = half === 'L';
  // WebKit/GameController 标准映射（id 无任天堂产品号）按标签序 A=0 / B=1 / X=2 / Y=3；
  // Chrome 任天堂合并设备（id 带 057e / 200e）按竖直布局 B=0 / A=1 / Y=2 / X=3。
  const gcLabel = !gpProductId(String(rawGp.id || ''));
  // 按「单只 Joy-Con 横持」映射：
  // 左半（逆时针 90°）：摇杆 x=原Y, y=-原X；方向键 12/13/14/15（物理上/下/左/右）→ 屏幕 左/右/下/上；
  // 右半（顺时针 90°）：摇杆 x=-原Y, y=原X；ABXY → 屏幕上/下/左/右（Y 上 / A 下 / B 左 / X 右）；
  // 肩键（L/ZL、R/ZR 以及 SL/SR）+ 方向按钮用于拔萝卜；移动只认摇杆。
  const profile = mergeDirToPull(finishJoyconProfile({
    axesRot: isL ? 'L' : 'R',
    pullBtns: isL ? [4, 6, 18, 19] : [5, 7, 20, 21],
    dropBtns: [isL ? 10 : 11],
    dpad: false,
    // 方向按钮映射仅在游戏中生效（gpMenuDir 不读取 dirMap）
    dirMap: isL
      ? [
        { b: 12, x: -1, z: 0 }, // 物理上 → 屏幕左
        { b: 13, x: 1, z: 0 },  // 物理下 → 屏幕右
        { b: 14, x: 0, z: 1 },  // 物理左 → 屏幕下
        { b: 15, x: 0, z: -1 }, // 物理右 → 屏幕上
      ]
      : gcLabel
        ? [
          { b: 0, x: 0, z: 1 },   // A → 屏幕下
          { b: 1, x: -1, z: 0 },  // B → 屏幕左
          { b: 2, x: 1, z: 0 },   // X → 屏幕右
          { b: 3, x: 0, z: -1 },  // Y → 屏幕上
        ]
        : [
          { b: 0, x: -1, z: 0 },  // B → 屏幕左
          { b: 1, x: 0, z: 1 },   // A → 屏幕下
          { b: 2, x: 0, z: -1 },  // Y → 屏幕上
          { b: 3, x: 1, z: 0 },   // X → 屏幕右
        ],
    menuBtns: [isL ? 8 : 9],
    // 菜单导航专用：L 下/R X 确认，L 上/R B 返回，L 右/R Y 上，L 左/R A 下
    menuNav: isL
      ? { confirm: [13], back: [12], up: [15], down: [14] }
      : gcLabel
        ? { confirm: [2], back: [1], up: [3], down: [0] } // X 确认 / B 返回 / Y 上 / A 下
        : { confirm: [3], back: [0], up: [2], down: [1] },
    standard: true,
    splitHalf: half,
  }));
  return {
    slot: base * 10 + (half === 'L' ? 1 : 2),
    gp: view,
    info, profile,
    rawGp,
    rawSlot: base,
    virtualHalf: half,
  };
}

function refreshGpNotes() {
  const hot = $('gp-hotplug-note');
  if (hot) {
    hot.hidden = !gpHotplugText;
    hot.textContent = gpHotplugText;
  }
  const diag = $('gp-diag');
  if (diag) diag.textContent = gpDiagText;
}

// 每帧调用：刷新连接列表、过滤合并款、恢复/自动分配、确认检测、菜单键边沿、菜单导航、连接界面实时输入
function refreshGamepads(dt = 0.016) {
  let raw = [];
  try { raw = navigator.getGamepads ? navigator.getGamepads() : []; } catch (_) { raw = []; }
  const rawLen = Math.max(raw.length || 0, 4);
  const slotStatus = [];
  for (let i = 0; i < rawLen; i++) {
    const g = raw[i];
    if (!g) slotStatus.push(`#${i}空`);
    else if (g.connected === false) slotStatus.push(`#${i}未就绪`);
    else slotStatus.push(`#${i}${typeof g.index === 'number' && g.index !== i ? `(index ${g.index})` : ''}已连接`);
  }
  const detected = [];
  const usedSlots = new Set();
  const seenPads = new Set();
  for (let i = 0; i < rawLen; i++) {
    const gp = raw[i];
    if (!gp || gp.connected === false) continue;
    if (seenPads.has(gp)) continue; // 同一对象被重复暴露时只取一次
    seenPads.add(gp);
    const info = classifyGamepad(gp);
    if (isNonGamepadDevice(info, gp)) continue; // 忽略键盘/鼠标等非手柄 HID
    let slot = (typeof gp.index === 'number') ? gp.index : i;
    // 极少数环境会出现两个条目共用同一 index：给后者分配合成槽位，避免分配互相覆盖
    if (usedSlots.has(slot)) {
      let s = slot + 100;
      while (usedSlots.has(s)) s += 100;
      slot = s;
    }
    usedSlots.add(slot);
    detected.push({ slot, gp, info, profile: profileFor(info, gp), rawGp: gp, rawSlot: slot });
  }
  // 处理合并款 Joy-Con：
  // ① 同时存在独立 Joy-Con 条目 → 忽略合并款，避免同一组 Joy-Con 重复占位；
  // ② 只有合并款（很多浏览器/系统把两只 Joy-Con 合并成一个条目）→ 虚拟拆成左右两只独立 Joy-Con 使用；
  // ③ macOS 上同一组 Joy-Con 可能同时被任天堂原生驱动（带 057e/200e、按键更全）与系统 GameController
  //    （如 Joy-Con (L/R) (STANDARD GAMEPAD)）各上报一遍 → 优先保留原生接口条目，忽略重复的那套。
  const hasIndividualJc = detected.some(e => e.info.kind === 'joycon');
  const pairEntries = detected.filter(e => e.info.kind === 'joycon-pair');
  const keptPairs = new Set();
  if (!hasIndividualJc && pairEntries.length) {
    const nativePairs = pairEntries.filter(e => !!gpProductId(String(e.gp.id || '')));
    for (const e of (nativePairs.length ? nativePairs : pairEntries)) keptPairs.add(e);
  }
  const list = [];
  gpIgnoredPairs = 0;
  gpIgnoredDupPairs = 0;
  for (const e of detected) {
    if (e.info.kind === 'joycon-pair') {
      if (hasIndividualJc) {
        gpIgnoredPairs++;
        continue;
      }
      if (!keptPairs.has(e)) {
        gpIgnoredDupPairs++;
        continue;
      }
      list.push(makeSplitJoycon(e, 'L'), makeSplitJoycon(e, 'R'));
      continue;
    }
    list.push(e);
  }
  gpDiagText = `浏览器原始接口：${slotStatus.join(' · ')} · 可用手柄 ${list.length} 个`;
  if (list.length === 0) {
    gpDiagText += ' · 未检测到手柄：Pro 无线请确认系统蓝牙已连接、按一下 A/B/L/R 唤醒、关闭 Switch 主机防抢连；仍为空可重启 Chrome 或插 USB 对比排查';
  }
  // 设备身份 key：类型 + 左右 + id（同 id 的多个手柄用序号区分），用于跨重连/刷新保持角色
  const occ = {};
  for (const e of list) {
    const base = `${e.info.kind}:${e.info.side || ''}:${e.gp.id || ''}`;
    const n = occ[base] || 0;
    occ[base] = n + 1;
    e.deviceKey = `${base}#${n}`;
  }
  // 分配顺序：优先按设备身份恢复（byId）→ 旧版槽位（一次性迁移）→ 最低空闲角色位
  const used = new Set();
  const resolved = new Array(list.length).fill(undefined);
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const fromId = gpAssignById[e.deviceKey];
    let a;
    if (Number.isInteger(fromId) && fromId >= -1 && fromId <= 3) a = fromId;
    else if (Number.isInteger(gpLegacySlot[e.slot]) && gpLegacySlot[e.slot] >= -1 && gpLegacySlot[e.slot] <= 3) a = gpLegacySlot[e.slot];
    if (a !== undefined && a >= 0) {
      if (used.has(a)) a = undefined; // 同一角色冲突：稍后按最低空闲补
      else used.add(a);
    }
    resolved[i] = a;
  }
  for (let i = 0; i < list.length; i++) {
    if (resolved[i] === undefined) {
      let free = 0;
      while (free < 4 && used.has(free)) free++;
      resolved[i] = free < 4 ? free : -1;
      if (free < 4) used.add(free);
    }
  }
  // 重建当前帧槽位分配表，并同步到设备身份表
  for (const k in gpAssign) delete gpAssign[k];
  for (let i = 0; i < list.length; i++) {
    gpAssign[list[i].slot] = resolved[i];
    if (list[i].deviceKey) gpAssignById[list[i].deviceKey] = resolved[i];
  }
  // 热插拔检测：连接界面开着时出现新设备 → 提示并回到步骤 1 重新确认
  const hasNewDevice = list.some(e => e.deviceKey && !gpKnownKeys.has(e.deviceKey));
  if (hasNewDevice && gpScreenOpen) {
    const newLabels = list.filter(e => e.deviceKey && !gpKnownKeys.has(e.deviceKey)).map(e => e.info.label);
    gpHotplugText = `检测到新连接：${newLabels.join('、')}，请按任意键确认`;
    if (gpStep === 2) {
      gpStep = 1;
      setGpFocus(null);
      applyGpStepUI();
    }
  }
  gpKnownKeys = new Set(list.map(e => e.deviceKey));
  gpEntries = list;
  // 步骤 1：任意手柄有新输入（相对打开时快照的边沿）→ 自动确认对应卡片
  gpNewlyConfirm = false;
  if (gpScreenOpen && gpStep === 1) {
    let newly = false;
    for (const e of list) {
      if (isGpConfirmed(e)) continue;
      const base = gpInputBase.get(e.slot) || gpInputSnapshot(e);
      const now = gpInputSnapshot(e);
      const fresh = now.btns.some(i => !base.btns.includes(i)) || (now.ax > 0.25 && base.ax <= 0.25);
      gpInputBase.set(e.slot, now);
      if (fresh) {
        gpConfirmed[gpKeyOf(e)] = true;
        newly = true;
      }
    }
    gpNewlyConfirm = newly;
    if (newly) {
      renderGpConfirmList();
      if (gpConfirmEnough() && gpFocus && gpFocus.id === 'btn-gp-refresh') setGpFocus($('btn-gp-next'));
    }
  }
  pollGpMenuButtons(list);
  pollGpMenuNav(dt);
  const sig = list.map(e => `${e.slot}|${e.gp.id || ''}|${gpAssign[e.slot]}`).join(';');
  if (sig !== gpSig) {
    gpSig = sig;
    if (list.length > 0) saveGpAssign(); // 无手柄连接时先不写回，保留旧版槽位配置等待首次识别
    updateGpSummary();
    if (gpScreenOpen) {
      if (gpStep === 1) renderGpConfirmList();
      else { renderGpList(); updateGpPlan(); }
    }
  }
  if (gpScreenOpen) updateGpLive();
}

// +/- 菜单键：边沿触发
function pollGpMenuButtons(list) {
  let pressed = false;
  for (const e of list) {
    const gp = e.gp;
    const b = i => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
    const now = (e.profile.menuBtns || GP_MENU_BTNS).some(b);
    if (now && !gpMenuPrev[e.slot]) pressed = true;
    gpMenuPrev[e.slot] = now;
  }
  if (pressed) onGamepadMenuButton();
}

function onGamepadMenuButton() {
  if (gpScreenOpen) {
    // 连接界面：步骤 2 先退回步骤 1，步骤 1 再关闭返回
    if (gpStep === 2) goGpStep(1);
    else closeGamepadScreen();
    return;
  }
  if (GAME.state === 'playing' || GAME.state === 'paused') togglePause();
  else if (GAME.state === 'over') backToMenu();
}

function gamepadEntryFor(idx) {
  for (const e of gpEntries) if (gpAssign[e.slot] === idx) return e;
  return null;
}

function readGamepad(pl) {
  const out = { x: 0, z: 0 };
  const entry = gamepadEntryFor(pl.idx);
  const st = gpState[pl.idx];
  st.pullNow = false;
  if (!entry) return out;
  const gp = entry.gp;
  const prof = entry.profile;
  const dz = 0.25;
  let { ax, az } = gpReadAxes(gp, prof);
  // 单只 Joy-Con 横持：旋转摇杆坐标系（L 逆时针 90°：x=ay, z=-ax；R 顺时针 90°：x=-ay, z=ax）
  if (prof.axesRot === 'L') { const t = ax; ax = az; az = -t; }
  else if (prof.axesRot === 'R') { const t = ax; ax = -az; az = t; }
  if (Math.abs(ax) > dz) out.x += ax;
  if (Math.abs(az) > dz) out.z += az;
  const b = i => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
  // 游戏内移动只认摇杆；方向/ face 按钮不再移动，改在 profile 层并入拔取键
  // 竖持：Joy-Con 摇杆向量整体顺时针转 90°，横持不受影响
  if (gpGrip === 'v' && entry.info.kind === 'joycon') {
    const t = out.x; out.x = -out.z; out.z = t;
  }
  // 拔取：边沿触发 onPress（连点模式逐次计），hold 模式另查按住状态
  st.pullNow = prof.pullBtns.some(b);
  for (const i of prof.pullBtns) {
    const now = b(i);
    if (now && !st.prev['p' + i]) onPress(pl.idx);
    st.prev['p' + i] = now;
  }
  for (const i of prof.dropBtns) {
    const now = b(i);
    if (now && !st.prev['d' + i]) discardFor(pl.idx);
    st.prev['d' + i] = now;
  }
  return out;
}

// 从菜单/暂停切回游戏时，把当前按住的键记为「已按下」，避免确认键残留触发拔取/丢弃
function primeGpInputs() {
  for (const pl of players) {
    const st = gpState[pl.idx];
    st.pullNow = false;
    st.prev = {};
    const entry = gamepadEntryFor(pl.idx);
    if (!entry) continue;
    const b = i => !!(entry.gp.buttons && entry.gp.buttons[i] && entry.gp.buttons[i].pressed);
    for (const i of entry.profile.pullBtns) st.prev['p' + i] = b(i);
    for (const i of entry.profile.dropBtns) st.prev['d' + i] = b(i);
  }
}

// ---------- 手柄连接界面（Switch 风格两步：① 确认手柄 → ② 分配角色） ----------
function applyGpStepUI() {
  $('gp-step1').hidden = gpStep !== 1;
  $('gp-step2').hidden = gpStep !== 2;
  $('gp-step-dot1').classList.toggle('active', gpStep === 1);
  $('gp-step-dot2').classList.toggle('active', gpStep === 2);
  $('gp-step-dot1').classList.toggle('done', gpStep === 2);
  $('gp-step-tip').textContent = gpStep === 1
    ? '步骤 1 / 2 · 按每只手柄任意键，确认它已连接'
    : '步骤 2 / 2 · 选择每只手柄控制的角色（P1-P4）';
}

function goGpStep(n) {
  if (n === 2 && !gpConfirmEnough()) return;
  if (n === 2) gpHotplugText = '';
  gpStep = n;
  setGpFocus(null);
  applyGpStepUI();
  if (n === 1) {
    gpInputBase.clear();
    for (const e of gpEntries) gpInputBase.set(e.slot, gpInputSnapshot(e));
    renderGpConfirmList();
  } else {
    renderGpList();
    updateGpPlan();
  }
  ensureGpFocus($('screen-gamepad'));
  audio.ensure();
  audio.tick();
}

function openGamepadScreen() {
  if (GAME.state !== 'menu' && GAME.state !== 'paused') return;
  dom.screenStart.classList.add('hidden');
  dom.screenPause.classList.add('hidden');
  $('screen-gamepad').classList.remove('hidden');
  gpScreenOpen = true;
  gpStep = 1;
  gpHotplugText = '';
  for (const k in gpConfirmed) delete gpConfirmed[k]; // 每次打开都先确认手柄
  setGpFocus(null);
  refreshGamepads();
  // 记录打开瞬间的输入状态：用于边沿判定，避免"打开界面那一下按键"被当成确认输入
  gpInputBase.clear();
  for (const e of gpEntries) gpInputBase.set(e.slot, gpInputSnapshot(e));
  applyGpStepUI();
  renderGpConfirmList();
  updateGpSummary();
  ensureGpFocus($('screen-gamepad'));
}

function closeGamepadScreen() {
  if (!gpScreenOpen) return;
  gpScreenOpen = false;
  $('screen-gamepad').classList.add('hidden');
  setGpFocus(null);
  if (GAME.state === 'paused') dom.screenPause.classList.remove('hidden');
  else if (GAME.state === 'menu') dom.screenStart.classList.remove('hidden');
}

function updateGpSummary() {
  const badge = $('gp-count-badge');
  const sum = $('gp-summary');
  if (!badge || !sum) return;
  const n = gpEntries.length;
  badge.textContent = String(n);
  badge.classList.toggle('zero', n === 0);
  if (!n) {
    sum.textContent = '未检测到手柄 · 蓝牙连接 Joy-Con 横持 / Switch Pro 后自动识别';
    return;
  }
  const parts = gpEntries.map(e => {
    const a = gpAssign[e.slot];
    return `${e.info.label} → ${a >= 0 ? 'P' + (a + 1) : '未分配'}`;
  });
  let tip = '';
  if (GAME.state === 'menu' && pMode === '1' && gpEntries.some(e => gpAssign[e.slot] >= 1)) {
    tip = ' · 点「手柄连接」确认后自动设为多人';
  }
  sum.textContent = `已连接 ${n} 个手柄：${parts.join('，')}${tip}`;
}

// 步骤 1：确认已连接的手柄（按任意键点亮卡片）
function renderGpConfirmList() {
  const listEl = $('gp-confirm-list');
  const emptyEl = $('gp-empty');
  if (!listEl) return;
  listEl.innerHTML = '';
  emptyEl.hidden = gpEntries.length > 0;
  const mergeNote = $('gp-merge-note');
  if (mergeNote) {
    const notes = [];
    if (gpIgnoredPairs) notes.push(`已自动忽略 ${gpIgnoredPairs} 个「Joy-Con 合并款」条目，避免与独立 Joy-Con 重复占用角色`);
    if (gpIgnoredDupPairs) notes.push(`已自动忽略 ${gpIgnoredDupPairs} 个重复上报的 Joy-Con 组合条目（已保留任天堂原生接口）`);
    mergeNote.hidden = notes.length === 0;
    mergeNote.textContent = notes.join('；');
  }
  refreshGpNotes();
  gpEntries.forEach((e, i) => {
    const ok = isGpConfirmed(e);
    const item = document.createElement('div');
    item.className = 'gp-item gp-confirm' + (ok ? ' confirmed' : '');
    item.dataset.slot = String(e.slot);
    const head = document.createElement('div');
    head.className = 'gp-head';
    const num = document.createElement('span');
    num.className = 'gp-num';
    num.textContent = `手柄 ${i + 1}`;
    const name = document.createElement('span');
    name.className = 'gp-name';
    name.textContent = e.info.label;
    const badge = document.createElement('span');
    badge.className = 'gp-type-badge';
    badge.textContent = e.info.badge;
    const state = document.createElement('span');
    state.className = 'gp-confirm-state';
    state.textContent = ok ? '✅ 已确认' : '按任意键确认…';
    head.append(num, name, badge, state);
    item.appendChild(head);
    const live = document.createElement('div');
    live.className = 'gp-live';
    live.textContent = ok ? '已确认 ✓' : '按任意键 / 推动摇杆确认…';
    item.appendChild(live);
    const raw = document.createElement('div');
    raw.className = 'gp-raw';
    raw.textContent = gpRawText(e);
    item.appendChild(raw);
    item.addEventListener('click', () => confirmGpSlot(e.slot));
    listEl.appendChild(item);
  });
  updateGpConfirmProgress();
  updateGpLive();
}

function confirmGpSlot(slot) {
  const e = gpEntries.find(x => x.slot === slot);
  if (!e) return;
  const key = gpKeyOf(e);
  if (gpConfirmed[key]) return;
  gpConfirmed[key] = true;
  audio.ensure();
  audio.tick();
  renderGpConfirmList();
  if (gpConfirmEnough()) setGpFocus($('btn-gp-next'));
}

function updateGpConfirmProgress() {
  const total = gpEntries.length;
  const done = gpEntries.filter(isGpConfirmed).length;
  const req = requiredGpConfirm();
  const tip = $('gp-step-tip');
  if (tip) {
    tip.textContent = total
      ? `步骤 1 / 2 · 按手柄任意键确认连接（已确认 ${done} / ${total}，当前模式至少需 ${req} 个）`
      : '步骤 1 / 2 · 未检测到手柄，请连接后点「重新检测」';
  }
  const next = $('btn-gp-next');
  if (next) next.disabled = !gpConfirmEnough();
}

// 步骤 2：按下「完成」时按分配结果自动调整人数/模式（仅在主菜单生效）
function gpPlannedSetup() {
  let maxAssigned = -1;
  for (const e of gpEntries) {
    const a = gpAssign[e.slot];
    if (a > maxAssigned) maxAssigned = a;
  }
  let willMode = pMode;
  let willCount = pCount;
  if (GAME.state === 'menu' && maxAssigned >= 1) {
    const need = Math.min(4, maxAssigned + 1);
    if (willCount < need) willCount = Math.max(2, need);
    if (willMode === '1') willMode = 'coop';
  }
  return { maxAssigned, willMode, willCount };
}

function updateGpPlan() {
  const planEl = $('gp-plan');
  if (!planEl) return;
  const parts = [];
  for (let p = 0; p < 4; p++) {
    const es = gpEntries.filter(e => gpAssign[e.slot] === p);
    if (es.length) parts.push(`P${p + 1} ← ${es.map(e => e.info.label).join(' / ')}`);
  }
  const { willMode, willCount } = gpPlannedSetup();
  let extra = '';
  if (GAME.state === 'menu' && (willMode !== pMode || willCount !== pCount)) {
    const modeName = willMode === 'coop' ? '协作' : willMode === 'vs' ? '对战' : '单人';
    extra = ` · 确认后自动设为 ${willCount} 人${modeName}`;
  } else if (GAME.state === 'paused') {
    extra = ' · 对局中修改人数请返回主菜单';
  }
  planEl.textContent = (parts.length ? `角色分配：${parts.join('，')}` : '尚未分配角色') + extra;
}

function applyGpSetup() {
  if (GAME.state !== 'menu') return;
  let maxAssigned = -1;
  for (const e of gpEntries) {
    const a = gpAssign[e.slot];
    if (a > maxAssigned) maxAssigned = a;
  }
  if (maxAssigned < 1) return;
  const need = Math.min(4, maxAssigned + 1);
  let changed = false;
  if (pCount < need) {
    pCount = need;
    localStorage.setItem('bunnyRadishPCount', String(pCount));
    changed = true;
  }
  if (pMode === '1') {
    pMode = 'coop';
    localStorage.setItem('bunnyRadishPMode', pMode);
    changed = true;
  }
  if (changed) {
    resetPlayers();
    refreshPUI();
  }
}

function renderGpList() {
  const listEl = $('gp-list');
  if (!listEl) return;
  // 记录手柄导航当前高亮的分配按钮，重建后恢复（避免确认分配后焦点跳走）
  const focusPlayer = (gpFocus && gpFocus.dataset && gpFocus.dataset.player !== undefined)
    ? { slot: gpFocus.dataset.slot, player: gpFocus.dataset.player } : null;
  listEl.innerHTML = '';
  gpEntries.forEach((e, i) => {
    const a = gpAssign[e.slot];
    const item = document.createElement('div');
    item.className = 'gp-item';
    item.dataset.slot = String(e.slot);
    // 头部：编号 + 名称 + 类型徽章
    const head = document.createElement('div');
    head.className = 'gp-head';
    const num = document.createElement('span');
    num.className = 'gp-num';
    num.textContent = `手柄 ${i + 1}`;
    const name = document.createElement('span');
    name.className = 'gp-name';
    name.textContent = e.info.label;
    const badge = document.createElement('span');
    badge.className = 'gp-type-badge';
    badge.textContent = e.info.badge;
    head.append(num, name, badge);
    item.appendChild(head);
    // 角色分配按钮：P1-P4 / 不控制
    const assign = document.createElement('div');
    assign.className = 'gp-assign';
    const lab = document.createElement('span');
    lab.className = 'gp-assign-label';
    lab.textContent = '控制角色';
    assign.appendChild(lab);
    for (let p = 0; p < 4; p++) {
      const btn = document.createElement('button');
      btn.className = 'gp-player-btn' + (a === p ? ' active' : '');
      btn.dataset.slot = String(e.slot);
      btn.dataset.player = String(p);
      btn.textContent = 'P' + (p + 1);
      assign.appendChild(btn);
    }
    const none = document.createElement('button');
    none.className = 'gp-player-btn' + (a < 0 ? ' active' : '');
    none.dataset.slot = String(e.slot);
    none.dataset.player = '-1';
    none.textContent = '不控制';
    assign.appendChild(none);
    item.appendChild(assign);
    // 实时输入测试提示
    const live = document.createElement('div');
    live.className = 'gp-live';
    live.textContent = '按任意键 / 推动摇杆测试…';
    item.appendChild(live);
    const raw = document.createElement('div');
    raw.className = 'gp-raw';
    raw.textContent = gpRawText(e);
    item.appendChild(raw);
    listEl.appendChild(item);
  });
  listEl.querySelectorAll('.gp-player-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      setGpAssign(+btn.dataset.slot, +btn.dataset.player);
      audio.ensure();
      audio.tick();
    });
  });
  if (focusPlayer) {
    const again = listEl.querySelector(
      `.gp-item[data-slot="${focusPlayer.slot}"] .gp-player-btn[data-player="${focusPlayer.player}"]`);
    if (again) setGpFocus(again);
  }
  updateGpLive();
  updateGpPlan();
}

function setGpAssign(slot, target) {
  const prev = gpAssign[slot];
  if (target >= 0 && target !== prev) {
    // 目标角色已被另一只手柄占用 → 双方互换
    for (const e of gpEntries) {
      if (e.slot !== slot && gpAssign[e.slot] === target) {
        gpAssign[e.slot] = (prev !== undefined ? prev : -1);
        if (e.deviceKey) gpAssignById[e.deviceKey] = gpAssign[e.slot];
      }
    }
  }
  gpAssign[slot] = target;
  const self = gpEntries.find(e => e.slot === slot);
  if (self && self.deviceKey) gpAssignById[self.deviceKey] = target;
  saveGpAssign();
  gpSig = '';
  updateGpSummary();
  renderGpList();
}

function resetGpAssign() {
  for (const k in gpAssign) delete gpAssign[k];
  for (const k in gpAssignById) delete gpAssignById[k];
  for (const k in gpLegacySlot) delete gpLegacySlot[k];
  gpSig = '';
  refreshGamepads();
  saveGpAssign();
  if (gpScreenOpen) {
    if (gpStep === 1) renderGpConfirmList();
    else { renderGpList(); updateGpPlan(); }
  }
}

function updateGpLive() {
  if (!gpScreenOpen) return;
  document.querySelectorAll('#gp-confirm-list .gp-item, #gp-list .gp-item').forEach(item => {
    const slot = +item.dataset.slot;
    const e = gpEntries.find(x => x.slot === slot);
    const liveEl = item.querySelector('.gp-live');
    if (!e) return;
    const gp = e.gp;
    const pressed = [];
    const btns = gp.buttons || [];
    for (let i = 0; i < btns.length; i++) if (btns[i] && btns[i].pressed) pressed.push(i);
    let { ax, az: ay } = gpReadAxes(gp, e.profile);
    if (e.profile.axesRot === 'L') { const t = ax; ax = ay; ay = -t; }
    else if (e.profile.axesRot === 'R') { const t = ax; ax = -ay; ay = t; }
    const active = pressed.length > 0 || Math.abs(ax) > 0.3 || Math.abs(ay) > 0.3;
    item.classList.toggle('active', active);
    if (liveEl) {
      const isConfirm = item.classList.contains('gp-confirm');
      if (isConfirm) {
        const ok = isGpConfirmed(e);
        if (ok) {
          liveEl.textContent = pressed.length
            ? `已确认 ✓ · 按键 ${pressed.map(i => '#' + i).join(' ')}`
            : '已确认 ✓';
        } else {
          liveEl.textContent = active
            ? '检测到输入，正在确认…'
            : '按任意键 / 推动摇杆确认…';
        }
        return;
      }
      let msg = '按任意键 / 推动摇杆测试…';
      if (pressed.length) msg = `按键 ${pressed.map(i => '#' + i).join(' ')}`;
      else if (Math.abs(ax) > 0.3 || Math.abs(ay) > 0.3) msg = `摇杆 (${ax.toFixed(1)}, ${ay.toFixed(1)})`;
      liveEl.textContent = active ? msg : '按任意键 / 推动摇杆测试…';
    }
  });
}

// ---------- P1 手柄菜单导航（摇杆/十字键 选择 · 拔取键 确认 · 摇杆按下 返回） ----------
function activeGpMenuRoot() {
  if (outfitOpen) return $('screen-outfit');
  if (gpScreenOpen) return $('screen-gamepad');
  for (const id of ['screen-pause', 'screen-over', 'screen-start']) {
    const el = $(id);
    if (el && !el.classList.contains('hidden')) return el;
  }
  return null;
}

function gpFocusables(root) {
  return Array.from(root.querySelectorAll('button, [href], input, select, textarea, [tabindex]'))
    .filter(el => !el.disabled && el.tabIndex !== -1 && el.getClientRects().length > 0);
}

function setGpFocus(el) {
  if (gpFocus === el) return;
  if (gpFocus) gpFocus.classList.remove('gp-focus');
  gpFocus = el || null;
  if (gpFocus) {
    gpFocus.classList.add('gp-focus');
    try { gpFocus.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (_) { /* 忽略 */ }
  }
}

function ensureGpFocus(root) {
  if (gpFocus && root.contains(gpFocus) && gpFocus.getClientRects().length > 0 && !gpFocus.disabled) return;
  const els = gpFocusables(root);
  const ids = (gpScreenOpen && gpStep === 1)
    ? (gpConfirmEnough() ? ['btn-gp-next', 'btn-gp-refresh'] : ['btn-gp-refresh'])
    : ['btn-start', 'btn-outfit-close', 'btn-resume', 'btn-gp-done', 'btn-retry'];
  const preferred = ids.map(id => $(id)).find(el => el && els.includes(el));
  setGpFocus(preferred || els[0] || null);
}

function moveGpFocus(root, dir) {
  if (!gpFocus) return;
  const els = gpFocusables(root);
  const cur = gpFocus.getBoundingClientRect();
  const cx = cur.left + cur.width / 2, cy = cur.top + cur.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of els) {
    if (el === gpFocus) continue;
    const r = el.getBoundingClientRect();
    const ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    let primary, perp;
    if (dir === 'left') { primary = cx - ex; perp = Math.abs(ey - cy); }
    else if (dir === 'right') { primary = ex - cx; perp = Math.abs(ey - cy); }
    else if (dir === 'up') { primary = cy - ey; perp = Math.abs(ex - cx); }
    else { primary = ey - cy; perp = Math.abs(ex - cx); }
    if (primary <= 2) continue;
    const score = primary + perp * 1.6;
    if (score < bestScore) { bestScore = score; best = el; }
  }
  if (best) setGpFocus(best);
}

function gpMenuConfirmDown(entry) {
  const prof = entry.profile;
  const gp = entry.gp;
  const b = i => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
  const confirmBtns = prof.menuConfirmBtns || prof.pullBtns || [];
  return !!(prof.menuNav && prof.menuNav.confirm && prof.menuNav.confirm.some(b)) || confirmBtns.some(b);
}

function gpMenuBackDown(entry) {
  const prof = entry.profile;
  const gp = entry.gp;
  const b = i => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
  return !!(prof.menuNav && prof.menuNav.back && prof.menuNav.back.some(b)) || prof.dropBtns.some(b);
}

function gpMenuDir(entry) {
  const prof = entry.profile;
  const gp = entry.gp;
  const b = i => !!(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed);
  // Joy-Con 菜单导航：使用专用 menuNav，游戏内 dirMap 不参与菜单方向
  if (prof.menuNav) {
    const mn = prof.menuNav;
    const has = k => !!(mn[k] && mn[k].some(b));
    if (has('up')) return 'up';
    if (has('down')) return 'down';
    if (has('left')) return 'left';
    if (has('right')) return 'right';
  }
  if (prof.dpad) {
    if (b(12)) return 'up';
    if (b(13)) return 'down';
    if (b(14)) return 'left';
    if (b(15)) return 'right';
  }
  let { ax, az } = gpReadAxes(gp, prof);
  // 与 gameplay 相同的 Joy-Con 横持坐标旋转
  if (prof.axesRot === 'L') { const t = ax; ax = az; az = -t; }
  else if (prof.axesRot === 'R') { const t = ax; ax = -az; az = t; }
  const dz = 0.55;
  if (Math.abs(ax) > dz || Math.abs(az) > dz) {
    if (Math.abs(ax) >= Math.abs(az)) return ax < 0 ? 'left' : 'right';
    return az < 0 ? 'up' : 'down';
  }
  return '';
}

function activateGpFocus() {
  if (!gpFocus || gpFocus.disabled) return;
  gpFocus.click();
}

function onGpBackNav() {
  if (outfitOpen) { closeOutfitScreen(); return; }
  if (gpScreenOpen) {
    // 步骤 2 摇杆按下回上一步；步骤 1 摇杆按下用于确认当前手柄，不返回
    if (gpStep === 2) goGpStep(1);
    return;
  }
  if (GAME.state === 'paused') { togglePause(); return; }
  if (GAME.state === 'over') backToMenu();
}

// 游戏进行中同步菜单导航边沿状态：切回菜单/暂停时不会因为上一轮残留状态吞掉第一次按键
function primeGpNavStates() {
  for (const entry of gpEntries) {
    const st = gpNavState[entry.slot] || (gpNavState[entry.slot] = { confirm: false, back: false, dir: '', timer: 0 });
    st.confirm = gpMenuConfirmDown(entry);
    st.back = gpMenuBackDown(entry);
    st.dir = gpMenuDir(entry);
    st.timer = 0.14;
  }
}

function pollGpMenuNav(dt) {
  if (GAME.state === 'playing') {
    if (gpFocus) setGpFocus(null);
    primeGpNavStates();
    return;
  }
  if (gpScreenOpen && gpStep === 1) {
    // 步骤 1：手柄按键用于确认各自卡片；全部确认且所有手柄松开确认键后，任意手柄再按确认键可推进到步骤 2
    const root = $('screen-gamepad');
    ensureGpFocus(root);
    if (!gpEntries.length) return;
    let anyConfirmNow = false;
    let anyConfirmEdge = false;
    for (const entry of gpEntries) {
      const st = gpNavState[entry.slot] || (gpNavState[entry.slot] = { confirm: false, back: false, dir: '', timer: 0 });
      const confirmNow = gpMenuConfirmDown(entry);
      const backNow = gpMenuBackDown(entry);
      const confirmEdge = confirmNow && !st.confirm;
      st.confirm = confirmNow;
      st.back = backNow;
      st.dir = '';
      if (confirmNow) anyConfirmNow = true;
      if (confirmEdge) anyConfirmEdge = true;
    }
    if (!gpConfirmEnough()) gpNextArmed = false;
    else if (!anyConfirmNow) gpNextArmed = true;
    if (anyConfirmEdge && !gpNewlyConfirm && gpConfirmEnough() && gpNextArmed && gpFocus && gpFocus.id === 'btn-gp-next') {
      activateGpFocus();
    }
    return;
  }
  const root = activeGpMenuRoot();
  if (!root) { if (gpFocus) setGpFocus(null); return; }
  if (!gpEntries.length) return;
  ensureGpFocus(root);
  // 菜单控制对所有已连接手柄生效（不再只认 P1 的手柄）：任意角色都可移动焦点、确认、返回
  let doConfirm = false;
  let doBack = false;
  let dirIntent = '';
  for (const entry of gpEntries) {
    const st = gpNavState[entry.slot] || (gpNavState[entry.slot] = { confirm: false, back: false, dir: '', timer: 0 });
    const confirmNow = gpMenuConfirmDown(entry);
    const backNow = gpMenuBackDown(entry);
    const confirmEdge = confirmNow && !st.confirm;
    const backEdge = backNow && !st.back;
    st.confirm = confirmNow;
    st.back = backNow;
    if (confirmEdge) { st.dir = ''; doConfirm = true; }
    if (backEdge) { st.dir = ''; doBack = true; }
    const dir = gpMenuDir(entry);
    if (dir) {
      // 方向键按住连发：缩短首次等待与重复间隔，Joy-Con 按键菜单移动更跟手
      if (dir !== st.dir) { st.dir = dir; st.timer = 0.14; if (!dirIntent) dirIntent = dir; }
      else {
        st.timer -= dt;
        if (st.timer <= 0) { st.timer = 0.065; if (!dirIntent) dirIntent = dir; }
      }
    } else {
      st.dir = '';
    }
  }
  if (doConfirm) { activateGpFocus(); return; }
  if (doBack) { onGpBackNav(); return; }
  if (dirIntent) moveGpFocus(root, dirIntent);
}

function onPress(idx = 0) {
  audio.ensure();
  if (GAME.state !== 'playing') return;
  const pl = players[idx];
  if (!pl) return;
  if (pl.pull.active) {
    if (pullMode === 'mash') {
      // 记录连按节奏：基础均速自动上涨，连按越快加速越猛
      const now = performance.now();
      pl.pressTimes.push(now);
      while (pl.pressTimes.length && now - pl.pressTimes[0] > 1000) pl.pressTimes.shift();
      audio.press();
    }
    // hold 模式由主循环检测按住状态，这里不处理
  } else {
    // 尝试开始拔最近的成熟萝卜
    const r = findNearRipeRadish(pl);
    if (r) startPull(pl, r);
    else audio.hop();
  }
}

function findNearRipeRadish(pl, range = 1.8) {
  const p = pl.bunny.group.position;
  let best = null, bestD = range;
  for (const rad of radishes) {
    if (rad.data.state !== 'ripe') continue;
    const d = Math.hypot(rad.data.x - p.x, rad.data.z - p.z);
    if (d < bestD) { bestD = d; best = rad; }
  }
  return best;
}

// 自动开拔：正面贴近成熟萝卜时返回目标（距离更近，且要求兔子正面朝向萝卜；
// 移动中则要求移动方向也朝向萝卜，避免路过擦边自动开拔）
const AUTO_PULL_RANGE = 1.5;
const AUTO_PULL_FACE_DOT = 0.45;
function findAutoPullRadish(pl, moving, md) {
  const b = pl.bunny;
  const p = b.group.position;
  const fx = Math.sin(b.group.rotation.y), fz = Math.cos(b.group.rotation.y);
  const ml = Math.hypot(md.x, md.z);
  let best = null, bestD = AUTO_PULL_RANGE;
  for (const rad of radishes) {
    if (rad.data.state !== 'ripe') continue;
    const dx = rad.data.x - p.x, dz = rad.data.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d > bestD || d < 1e-4) continue;
    const face = (dx * fx + dz * fz) / d;
    if (face < AUTO_PULL_FACE_DOT) continue;
    if (moving) {
      const toward = (dx * md.x + dz * md.z) / (d * ml);
      if (toward < 0.35) continue;
    }
    bestD = d; best = rad;
  }
  return best;
}

// 每名玩家一套拔取 UI（P2-P4 依次叠放）
const pullUIs = [
  { wrap: dom.pullUI, label: dom.pullLabel, bar: dom.pullBar, name: dom.pullName },
  { wrap: dom.pullUI2, label: dom.pullLabel2, bar: dom.pullBar2, name: null },
  { wrap: dom.pullUI3, label: dom.pullLabel3, bar: dom.pullBar3, name: null },
  { wrap: dom.pullUI4, label: dom.pullLabel4, bar: dom.pullBar4, name: null },
];
function startPull(pl, rad) {
  const P = pl.pull;
  P.active = true;
  P.radish = rad;
  P.progress = 0.08;
  // 均速拔取时长：压缩品种间差距（大萝卜不再离谱地难拔）
  P.holdTime = Math.max(1.2, rad.data.type.presses * 0.18) * DIFF.pressMult * DIFF.pullTimeMult;
  pl.pressTimes.length = 0;
  P.timeLeft = (4 + rad.data.type.presses * 0.28) * DIFF.pullTimeMult * (pullMode === 'hold' ? 1.4 : 1);
  rad.data.state = 'pulling';
  rad.data.pullProgress = 0;
  pl.bunny.state.pulling = true;
  // 面向萝卜
  pl.bunny.group.rotation.y = Math.atan2(rad.data.x - pl.bunny.group.position.x, rad.data.z - pl.bunny.group.position.z);
  const ui = pullUIs[pl.idx];
  ui.wrap.classList.remove('hidden');
  if (ui.name) ui.name.textContent = `${rad.data.type.name} · ${rad.data.type.score}分`;
  const keyName = ['空格', 'Enter', 'R', 'O'][pl.idx] || '空格';
  if (pl.autoPull) {
    ui.label.textContent = '✨ 自动开拔中…';
  } else if (pullMode === 'hold') {
    ui.label.textContent = isTouchDevice && pl.idx === 0 ? '按住「拔!」按钮蓄力!' : `按住 ${keyName} 蓄力拔萝卜!`;
  } else {
    ui.label.textContent = isTouchDevice && pl.idx === 0 ? '狂点「拔!」按钮!' : `狂按 ${keyName} 拔萝卜!`;
  }
  audio.tick();
}

function endPull(pl = players[0]) {
  if (!pl) return;
  const P = pl.pull;
  const wasAuto = !!pl.autoPull;
  pl.autoPull = false;
  if (wasAuto) pl.autoCd = 0.6;
  P.active = false;
  if (pl.idx === 0) pullTouchHold = false;
  if (P.radish && P.radish.data.state === 'pulling') {
    P.radish.data.state = 'ripe';
    P.radish.data.pullProgress = 0;
  }
  P.radish = null;
  pl.bunny.state.pulling = false;
  pullUIs[pl.idx].wrap.classList.add('hidden');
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
    // 任一玩家走近即拾起
    const picker = players.find(pl => Math.hypot(
      d.group.position.x - pl.bunny.group.position.x,
      d.group.position.z - pl.bunny.group.position.z) < 0.9);
    if (picker) {
      drops.splice(i, 1);
      succeedPull(it.rad, picker); // 拾起作为直接拔出处理（连击/得分/回时/飞篮）
      spawnFloater(new THREE.Vector3(d.group.position.x, 1.8, d.group.position.z), '🥕 拾起!', 'big');
      fx.emit('star', new THREE.Vector3(d.group.position.x, 1.0, d.group.position.z), 6, { speed: 1.6, up: 2.0, size: 0.3, gravity: 3 });
    }
  }
}

function succeedPull(rad, pl = players[0]) {
  const type = rad.data.type;
  endPull(pl);
  // 练习模式：拔出后扛在头上，自己走回筐边放框才算分
  if (gameMode === 'practice') {
    practiceCarryStart(pl, rad);
    return;
  }

  // 连击（按玩家独立计）
  pl.combo += 1;
  pl.comboTimer = 5;
  pl.maxCombo = Math.max(pl.maxCombo, pl.combo);
  GAME.maxCombo = Math.max(GAME.maxCombo, pl.combo);
  const comboMult = 1 + Math.min(pl.combo - 1, 4) * 0.5; // 最高 x3
  const fertMult = GAME.fertTimer > 0 ? 2 : 1;
  const gained = Math.round(type.score * comboMult * fertMult);

  pl.pulls += 1;
  if (pMode === 'vs') pl.score += gained; // 对战各算各的
  else { GAME.score += gained; pl.score += gained; }
  GAME.radishCount += 1;

  // 动画 & 音效
  flyAnimations.push({ rad, t: 0 });
  rad.data.state = 'pulled';
  rad.data.regrowTimer = 2.5 + Math.random() * 2;
  // 拔走的萝卜收进围栏外收获筐：一直堆、越堆越高越大
  harvest.add(type);
  fx.emit('star', new THREE.Vector3(harvest.x, 1.4, harvest.z), 6, { speed: 1.8, up: 2.4, size: 0.3, gravity: 3, life: 0.7 });
  audio.pop();
  if (pl.combo >= 2) audio.combo(pl.combo);

  const label = fertMult > 1 ? `+${gained} ✨x2` : `+${gained}`;
  const wp = rad.data.plant.getWorldPosition(new THREE.Vector3()); // 掉落在地的萝卜飘字跟随实际位置
  const by = wp.y;
  spawnFloater(wp.setY(by + 1.5), label, pl.combo >= 3 ? 'big' : '');
  if (pl.combo >= 2) {
    spawnFloater(wp.setY(by + 2.3), `连击 x${pl.combo}!`, 'big');
  }
  // 拔萝卜回时间（橡皮筋）：越残越容易续，残局最高 ×2.5（仅经典模式）
  if (gameMode === 'classic') {
    const timeBonus = pullTimeBonus(rad.data.type);
    if (timeBonus > 0) {
      GAME.timeLeft += timeBonus;
      spawnFloater(wp.setY(by + 3.0), `⏰ +${Math.round(timeBonus)}s`, 'time');
    }
  }
  // juice：泥土爆发 + 星星 + hit-stop + FOV punch + 高连击旋转跳
  fx.emit('dirt', new THREE.Vector3(rad.data.x, 0.5, rad.data.z), 10, { speed: 2.4, up: 3.0, size: 0.3 });
  fx.emit('star', new THREE.Vector3(rad.data.x, 1.5, rad.data.z), 6, { speed: 1.6, up: 2.0, size: 0.3, gravity: 3, life: 0.7 });
  hitstop = 0.06;
  fovT = 0.18;
  if (pl.combo >= 3) pl.spin = 0.55;
  updateHud();
}

// 练习模式：把萝卜从田里移到兔子头顶扛着
function practiceCarryStart(pl, rad) {
  const plant = rad.data.plant;
  if (plant.parent) plant.parent.remove(plant);
  pl.bunny.group.add(plant);
  plant.position.set(0, 2.05, 0);
  plant.rotation.set(0, 0, 0);
  plant.scale.setScalar(0.6);
  plant.visible = true;
  rad.data.state = 'carried';
  rad.data.mark.visible = false;
  pl.carry = { rad };
  fx.emit('star', new THREE.Vector3(rad.data.x, 1.5, rad.data.z), 6, { speed: 1.6, up: 2, size: 0.3, gravity: 3, life: 0.7 });
  audio.pop();
}

// 练习模式：随机位置重新种一根即熟萝卜（避开练习筐，防止被筐子遮住/重叠而无法拔出）
function respawnPracticeRadish(rad) {
  const bp = practiceBasket;
  const SAFE_R = 3.2; // 离筐中心的安全半径（筐宽约 1.7 + 萝卜半径余量）
  let x = 0, z = 0, ok = false;
  for (let i = 0; i < 48; i++) {
    x = -11 + Math.random() * 22;
    z = -7.5 + Math.random() * 15;
    if (!bp || Math.hypot(x - bp.x, z - bp.z) >= SAFE_R) { ok = true; break; }
  }
  if (!ok) {
    // 极端情况兜底：取四角里离筐最远的一点
    const corners = [[-11, -7.5], [11, -7.5], [-11, 7.5], [11, 7.5]];
    const far = bp
      ? corners.reduce((a, b) => (Math.hypot(a[0] - bp.x, a[1] - bp.z) >= Math.hypot(b[0] - bp.x, b[1] - bp.z) ? a : b))
      : corners[0];
    [x, z] = far;
  }
  rad.data.x = x;
  rad.data.z = z;
  rad.reset();
  rad.data.growth = 1;
  rad.data.state = 'ripe';
  rad.data.mark.visible = true;
  rad.data.group.position.set(rad.data.x, 0, rad.data.z);
  rad.mesh.visible = true;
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

function failPull(pl = players[0]) {
  const rad = pl.pull.radish;
  endPull(pl);
  if (rad) {
    rad.data.state = 'ripe';
    rad.data.growth = 1;
    rad.data.mark.visible = true;
  }
  pl.combo = 0;
  pl.comboTimer = 0;
  audio.fail();
  shake(0.1, 0.25);
  fx.emit('puff', new THREE.Vector3(pl.bunny.group.position.x, 0.8, pl.bunny.group.position.z), 5, { speed: 1.2, up: 1.4, size: 0.3, gravity: 1.5 });
  spawnFloater(new THREE.Vector3(pl.bunny.group.position.x, 2, pl.bunny.group.position.z), '哎呀，拔断了…', 'bad');
  updateHud();
}

// ================= 软碰撞（防穿模） =================
// 兔子与萝卜土堆、篮筐之间做圆形推出，避免身体穿过物体
function resolveCollisions(p) {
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
  // 练习筐（含随数量放大）：按矩形推出，避免穿模
  if (practiceBasket) {
    const bs = practiceBasket.crateScale;
    const hw = 1.2 * bs + 0.42, hh = 0.95 * bs + 0.42; // 筐半宽/半深 + 兔子半径
    const dx = p.x - practiceBasket.x, dz = p.z - practiceBasket.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hh) {
      const px = hw - Math.abs(dx), pz = hh - Math.abs(dz);
      if (px < pz) p.x = practiceBasket.x + (dx < 0 ? -hw : hw);
      else p.z = practiceBasket.z + (dz < 0 ? -hh : hh);
    }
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
    if (pMode === 'vs' && players.length > 1) {
      // 对战：扣分归最近事发地的玩家
      const mp = mole.mesh.position;
      const pl = players.reduce((a, b) =>
        (Math.hypot(a.bunny.group.position.x - mp.x, a.bunny.group.position.z - mp.z) <=
         Math.hypot(b.bunny.group.position.x - mp.x, b.bunny.group.position.z - mp.z)) ? a : b);
      pl.score = Math.max(0, pl.score - DIFF.stealPenalty);
      pl.combo = 0;
      pl.comboTimer = 0;
    } else {
      GAME.score = Math.max(0, GAME.score - DIFF.stealPenalty);
      for (const p of players) { p.combo = 0; p.comboTimer = 0; }
    }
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
  } else if (kind === 'escaped') {
    // 带赃下洞逃走：原田里 3s 后重长
    regrowQueue.push({ data: carryData, timer: 3 });
    carryData.plant.visible = false;
  }
}

function checkMoleCollision() {
  for (const pl of players) {
    const p = pl.bunny.group.position;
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
            if (pMode === 'vs') pl.score += 5; else GAME.score += 5;
            spawnFloater(new THREE.Vector3(p.x, 2.2, p.z), '+5 哼!, 不许偷萝卜', '');
            updateHud();
          }
        }
      }
    }
  }
}

// ================= 道具 =================
function handlePickup(kind, p) {
  // 可装备道具：有空槽才捡得到；满槽必须丢弃（提示节流 1s）
  if (EQUIP_KINDS.includes(kind)) {
    const pl = players.reduce((a, b) =>
      (Math.hypot(a.bunny.group.position.x - p.x, a.bunny.group.position.z - p.z) <=
       Math.hypot(b.bunny.group.position.x - p.x, b.bunny.group.position.z - p.z)) ? a : b);
    const si = pl.slots.findIndex(s => !s);
    if (si < 0) {
      if (pl.hintT <= 0) {
        pl.hintT = 1;
        spawnFloater(new THREE.Vector3(pl.bunny.group.position.x, 2.2, pl.bunny.group.position.z),
          '装备格满了! 按 X 丢弃', 'bad');
      }
      return;
    }
    // 持续模式：道具有效持续时间翻倍
    pl.slots[si] = { key: kind, t: ITEM_META[kind].dur * (gameMode === 'endless' ? 2 : 1) };
    pickups.collect(p);
    audio.powerup();
    fx.emit('star', new THREE.Vector3(p.x, 1.2, p.z), 8, { speed: 1.6, up: 2.2, size: 0.3, gravity: 2.5 });
    spawnFloater(new THREE.Vector3(p.x, 1.8, p.z),
      `${ITEM_META[kind].icon} ${ITEM_META[kind].name}! ${ITEM_META[kind].desc}`, 'big');
    updateSlotHud();
    return;
  }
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
const tintCss = c => `#${c.toString(16).padStart(6, '0')}`;
function updateHud() {
  updateSlotHud();
  const vs = pMode === 'vs' && players.length > 1;
  const scoreEls = [dom.score2, dom.score3, dom.score4];
  const wraps = [dom.score2Wrap, dom.score3Wrap, dom.score4Wrap];
  const dots = [dom.pdot2, dom.pdot3, dom.pdot4];
  if (vs) {
    dom.score.textContent = players[0].score;
    dom.pdot1.hidden = false;
    dom.pdot1.style.background = tintCss(players[0].tint);
    for (let i = 0; i < 3; i++) {
      const on = (i + 1) < players.length;
      wraps[i].hidden = !on;
      dots[i].hidden = !on;
      if (on) {
        scoreEls[i].textContent = players[i + 1].score;
        dots[i].style.background = tintCss(players[i + 1].tint);
      }
    }
  } else {
    dom.score.textContent = GAME.score;
    for (let i = 0; i < 3; i++) { wraps[i].hidden = true; dots[i].hidden = true; }
  }
  dom.best.textContent = Math.max(GAME.best, GAME.score);
  const combo = players.reduce((m, p) => Math.max(m, p.combo), 0);
  if (combo >= 2) {
    dom.combo.classList.remove('hidden');
    dom.comboN.textContent = combo;
  } else {
    dom.combo.classList.add('hidden');
  }
  // 雷达/装备格绝对定位，需避开左侧分数面板（人数多时面板变高，否则盖住分数行）
  const hl = document.querySelector('.hud-left');
  const mmTop = 14 + hl.offsetHeight + 8;
  dom.minimap.style.top = mmTop + 'px';
  $('slot-ui').style.top = (mmTop + 126) + 'px';
}

// ================= 装备格（最多 2 件，满则丢弃才能捡） =================
const slotEls = [
  [document.getElementById('slot-0-0'), document.getElementById('slot-0-1')],
  [document.getElementById('slot-1-0'), document.getElementById('slot-1-1')],
  [document.getElementById('slot-2-0'), document.getElementById('slot-2-1')],
  [document.getElementById('slot-3-0'), document.getElementById('slot-3-1')],
];
function hasItem(pl, key) { return pl.slots.some(s => s && s.key === key); }
function updateSlotHud() {
  for (let i = 2; i <= 4; i++) {
    const row = document.getElementById(`slot-row${i}`);
    const hide = players.length < i;
    if (row.hidden !== hide) row.hidden = hide;
  }
  for (const pl of players) {
    for (let i = 0; i < 2; i++) {
      const el = slotEls[pl.idx][i];
      const s = pl.slots[i];
      if (s) {
        const meta = ITEM_META[s.key];
        const html = `${meta.icon}<span class="t">${Math.ceil(s.t)}</span>`;
        if (el._slotHtml !== html) {
          el._slotHtml = html;
          el.classList.add('filled');
          el.innerHTML = html;
        }
      } else if (el._slotHtml !== '') {
        el._slotHtml = '';
        el.classList.remove('filled');
        el.innerHTML = '';
      }
    }
  }
}
// 丢弃：效果立即结束、道具消失
function discardFor(idx) {
  const pl = players[idx];
  if (!pl || GAME.state !== 'playing') return;
  const i = pl.slots.findIndex(s => s);
  if (i < 0) return;
  const it = pl.slots[i];
  pl.slots[i] = null;
  audio.fail();
  spawnFloater(new THREE.Vector3(pl.bunny.group.position.x, 2, pl.bunny.group.position.z),
    `丢弃了${ITEM_META[it.key].name}`, '');
  updateSlotHud();
}

function setTimeHud() {
  if (gameMode === 'classic') {
    const t = Math.max(0, Math.ceil(GAME.timeLeft));
    dom.time.textContent = t;
    dom.time.classList.toggle('low', t <= 10);
  } else {
    // 持续/练习：正计时，不倒计时
    dom.time.textContent = Math.floor(GAME.runTime);
    dom.time.classList.remove('low');
  }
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
  GAME.maxCombo = 0;
  GAME.fertTimer = 0;
  GAME.lastTickSec = -1;
  moleTimer = 6;
  rescue15 = false; rescue8 = false; raidTimer = 20;
  TUNING.growMult = DIFF.growMult;
  moles.setMax(DIFF.maxMoles);
  moles.setPullTimeMult(DIFF.pullTimeMult);
  resetPlayers();
  primeGpInputs();
  // 出生点：1-4 人各占一块，互不挤占
  const SPOTS = {
    1: [[0, 7]],
    2: [[-2.5, 7], [2.5, 7]],
    3: [[-3.8, 6.6], [0, 8], [3.8, 6.6]],
    4: [[-4.4, 6.4], [-1.5, 8], [1.5, 8], [4.4, 6.4]],
  };
  const spots = SPOTS[players.length] || SPOTS[1];
  players.forEach((pl, i) => {
    pl.bunny.group.position.set(spots[i][0], 0, spots[i][1]);
    pl.bunny.state.stunned = 0;
    pl.spin = 0;
    pl.moving = false;
  });
  moles.clear();
  pickups.clear();
  drops.length = 0;
  fx.clear();
  resetCork();
  hitstop = 0; shakeTime = 0; fovT = 0;
  regrowQueue.length = 0;
  flyAnimations.length = 0;
  harvest.reset(); // 新一局收获筐重新堆
  for (const rad of radishes) rad.reset();
  // --- 玩法模式分支 ---
  GAME.runTime = 0;
  applyPickupConfig();
  if (practiceBasket) { practiceBasket.destroy(); practiceBasket = null; }
  harvest.setVisible(gameMode !== 'practice');
  if (gameMode === 'practice') {
    // 场上只留一根萝卜：随机位置即熟；其余隐藏；练习筐随机摆放
    const active = radishes[Math.floor(Math.random() * radishes.length)];
    for (const rad of radishes) {
      if (rad === active) continue;
      rad.data.state = 'off';
      rad.mesh.visible = false;
    }
    practiceBasket = createHarvest(scene, {
      x: -6 + Math.random() * 12,
      z: -5 + Math.random() * 10,
      sign: false,
      small: true,
    });
    respawnPracticeRadish(active);
  }
  dom.buff.classList.add('hidden');
  document.getElementById('slot-ui').classList.remove('hidden');
  updateSlotHud();
  dom.screenStart.classList.add('hidden');
  dom.screenOver.classList.add('hidden');
  dom.screenPause.classList.add('hidden');
  $('screen-gamepad').classList.add('hidden');
  $('screen-outfit').classList.add('hidden');
  outfitOpen = false;
  gpScreenOpen = false;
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
  for (const pl of players) endPull(pl);
  audio.gameover();
  audio.stopBgm();
  const isBest = pMode === '1' && GAME.score > GAME.best;
  if (isBest) {
    GAME.best = GAME.score;
    localStorage.setItem('bunnyRadishBest', String(GAME.best));
  }
  dom.overCount.textContent = GAME.radishCount;
  dom.overCombo.textContent = GAME.maxCombo;
  $('over-harvest').textContent = harvest.count;
  const vs = pMode === 'vs' && players.length > 1;
  // 分数滚动 count-up（对战取最高分）
  const target = vs ? Math.max(...players.map(p => p.score)) : GAME.score;
  const t0 = performance.now();
  const countUp = (now) => {
    const k = Math.min(1, (now - t0) / 800);
    dom.overScore.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
    if (k < 1 && GAME.state === 'over') requestAnimationFrame(countUp);
  };
  requestAnimationFrame(countUp);
  // 三星评级逐个点亮
  let stars = 0;
  if (target >= DIFF.ranks[1]) stars = 3;
  else if (target >= DIFF.ranks[2]) stars = 2;
  else if (target >= DIFF.ranks[3]) stars = 1;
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
  if (vs) {
    // 2-4 人胜负：并列第一即平局
    const maxS = Math.max(...players.map(p => p.score));
    const winners = players.filter(p => p.score === maxS).map(p => p.idx + 1);
    dom.overRank.textContent = winners.length > 1
      ? `🤝 平局! P${winners.join(' / P')} 并列第一`
      : `🏆 P${winners[0]} 获胜!`;
  } else {
    dom.overRank.textContent = ranks.find(([min]) => target >= min)[1];
  }
  dom.hud.classList.add('hidden');
  dom.touch.classList.add('hidden');
  document.getElementById('slot-ui').classList.add('hidden');
  dom.screenOver.classList.remove('hidden');
}

function togglePause() {
  // 手柄连接界面打开时，P/Esc/手柄 +/- 先关闭该界面（不直接继续游戏）
  if (gpScreenOpen) { closeGamepadScreen(); return; }
  if (GAME.state === 'playing') {
    GAME.state = 'paused';
    dom.screenPause.classList.remove('hidden');
    audio.stopBgm();
  } else if (GAME.state === 'paused') {
    GAME.state = 'playing';
    dom.screenPause.classList.add('hidden');
    audio.startBgm();
    primeGpInputs();
  }
}

function backToMenu() {
  GAME.state = 'menu';
  audio.stopBgm();
  for (const pl of players) endPull(pl);
  for (const pl of players) {
    if (pl.carry) { // 练习模式扛着的萝卜归还原位
      pl.carry.rad.data.group.add(pl.carry.rad.data.plant);
      pl.carry = null;
    }
  }
  moles.clear();
  pickups.clear();
  if (practiceBasket) { practiceBasket.destroy(); practiceBasket = null; }
  harvest.setVisible(true);
  harvest.reset();
  dom.screenPause.classList.add('hidden');
  dom.screenOver.classList.add('hidden');
  $('screen-gamepad').classList.add('hidden');
  $('screen-outfit').classList.add('hidden');
  outfitOpen = false;
  gpScreenOpen = false;
  dom.hud.classList.add('hidden');
  dom.touch.classList.add('hidden');
  document.getElementById('slot-ui').classList.add('hidden');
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

// 自动开拔开关（主菜单选项，本地记忆）
function refreshAutoPullUI() {
  document.querySelectorAll('.autopull-btn').forEach(b => b.classList.toggle('active', b.dataset.auto === (autoPull ? '1' : '0')));
  $('autopull-row').title = autoPull
    ? '已开启：正面贴近成熟萝卜自动开拔；推方向朝萝卜可保持，反向/侧向移动取消'
    : '已关闭：按拔取键 / 手柄肩键开始拔萝卜';
}
document.querySelectorAll('.autopull-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    autoPull = btn.dataset.auto === '1';
    localStorage.setItem('bunnyRadishAutoPull', autoPull ? '1' : '0');
    refreshAutoPullUI();
    audio.ensure();
    audio.tick();
  });
});
refreshAutoPullUI();

// ---------- 玩法模式：经典 / 持续 / 练习 ----------
const GAME_MODE_DESCS = {
  classic: '限时挑战：倒计时结束结算；道具 12 秒后消失；鼹鼠来袭',
  endless: '持续模式：时间无限、道具不消失、效果时长 ×2；场上空了 3s 内必出新道具；道具多少见「道具丰度」',
  practice: '练习模式：只有 1 根萝卜和 1 个框，无鼹鼠/道具/计时；拔出后自己扛回框边放框计分，练方向控制',
};
function refreshGameModeUI() {
  document.querySelectorAll('.game-btn').forEach(b => b.classList.toggle('active', b.dataset.gm === gameMode));
  $('game-mode-desc').textContent = GAME_MODE_DESCS[gameMode];
}
document.querySelectorAll('.game-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    gameMode = btn.dataset.gm;
    localStorage.setItem('bunnyRadishGameMode', gameMode);
    refreshGameModeUI();
    audio.ensure();
    audio.tick();
  });
});
refreshGameModeUI();

// ---------- 道具丰度：少 / 正常 / 多 ----------
const RICH_DESCS = {
  low: '少：场上道具更少（最多 3 个）、刷新更慢——专注拔萝卜的纯净节奏',
  normal: '正常：标准道具节奏（默认），即拾即用与装备类道具均衡搭配',
  high: '多：装备类道具（铲子/跳跳鞋/磁铁）加权多刷；磁铁出率已下调，别想一直吸铁',
};
function refreshRichUI() {
  document.querySelectorAll('.rich-btn').forEach(b => b.classList.toggle('active', b.dataset.rich === itemRich));
  $('rich-desc').textContent = RICH_DESCS[itemRich];
}
document.querySelectorAll('.rich-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    itemRich = btn.dataset.rich;
    localStorage.setItem('bunnyRadishItemRich', itemRich);
    refreshRichUI();
    if (GAME.state === 'playing' || GAME.state === 'paused') applyPickupConfig();
    audio.ensure();
    audio.tick();
  });
});
refreshRichUI();

// ---------- Joy-Con 握持：横持 / 竖持 ----------
function refreshGripUI() {
  document.querySelectorAll('.grip-btn').forEach(b => b.classList.toggle('active', b.dataset.grip === gpGrip));
  $('grip-desc').textContent = gpGrip === 'v'
    ? '竖持：方向按键与摇杆按竖直握姿整体旋转 90°（顶键=上）；肩键仍为拔取键'
    : '横持（默认）：方向按键按侧躺握姿映射';
}
document.querySelectorAll('.grip-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    gpGrip = btn.dataset.grip;
    localStorage.setItem('bunnyRadishGpGrip', gpGrip);
    refreshGripUI();
    audio.ensure();
    audio.tick();
  });
});
refreshGripUI();

// 小兔形象选择（P1-P4 各自独立）
let lastStyleKey = bunnyStyles[0]; // 跟随最后一次点击的形象
let previewBunny = null; // 换形象时相机推近预览的兔子
// 配装页「形象」选项（保留蝴蝶结）；与主菜单形象&配色去重后统一在此配置
const STYLE_BTNS = [
  { id: 'classic', icon: '🐰', name: '经典' },
  { id: 'chibi', icon: '🍡', name: 'Q版' },
  { id: 'overall', icon: '🩳', name: '背带裤' },
  { id: 'ribbon', icon: '🎀', name: '蝴蝶结' },
  { id: 'scarf', icon: '🧣', name: '围巾' },
];
const TINT_NAMES = ['白', '粉', '奶茶', '灰蓝'];
function setOutfitStyle(i, styleId) {
  bunnyStyles[i] = styleId;
  localStorage.setItem('bunnyRadishStyle' + (i + 1), styleId);
  bunnyPool[i].setStyle(styleId);
  applyCostume(bunnyPool[i], outfits[i]); // setStyle 重建 rig 后重新挂配装
  for (const pl of players) if (pl.idx === i) pl.style = styleId;
  lastStyleKey = styleId;
  previewBunny = bunnyPool[i];
  stylePreviewT = 2.2; // 推近看清新形象
  refreshOutfitUI();
  audio.ensure();
  audio.tick();
}
function setOutfitTint(i, ti) {
  tintIdx[i] = ti;
  bunnyPool[i].setTint(TINT_COLORS[ti]);
  for (const pl of players) if (pl.idx === i) pl.tint = TINT_COLORS[ti];
  refreshOutfitUI();
  audio.ensure();
  audio.tick();
}
// 玩家人数（2-4，coop/vs 下生效）
function refreshCountUI() {
  document.querySelectorAll('.count-btn').forEach(b => b.classList.toggle('active', +b.dataset.count === pCount));
}
document.querySelectorAll('.count-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    pCount = +btn.dataset.count;
    localStorage.setItem('bunnyRadishPCount', String(pCount));
    resetPlayers(); // 菜单待机同步预览全部玩家
    refreshPUI();
    if (outfitOpen) refreshOutfitUI();
    audio.ensure();
    audio.tick();
  });
});
// 玩家模式：单人 / 协作 / 对战（人数 2-4）
const KEY_HINTS = ['P1 WASD+空格', 'P2 方向键+Enter', 'P3 TFGH+R', 'P4 IJKL+O'];
function pDescText() {
  if (pMode === '1') return '单人经典节奏，WASD 或方向键 + 空格';
  const what = pMode === 'coop' ? '共享总分、分工协作（拔萝卜/塞洞/捡道具）' : '各算各的分，时间结束比总分定胜负';
  return `${pCount} 只兔同片田，${what}（${KEY_HINTS.slice(0, pCount).join(' / ')}）`;
}
function refreshPUI() {
  document.querySelectorAll('.p-btn').forEach(b => b.classList.toggle('active', b.dataset.p === pMode));
  $('p-desc').textContent = pDescText();
  const multi = pMode !== '1';
  $('count-box').hidden = !multi;
  refreshCountUI();
}
document.querySelectorAll('.p-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    pMode = btn.dataset.p;
    localStorage.setItem('bunnyRadishPMode', pMode);
    resetPlayers(); // 菜单待机同步预览全部玩家
    refreshPUI();
    if (outfitOpen) refreshOutfitUI();
    audio.ensure();
    audio.tick();
  });
});
refreshPUI();

// ---------- 配装界面 ----------
let outfitOpen = false;
let outfitPlayer = 0;
let outfitCat = 'head';
let outfitAngle = 0.7; // 试衣相机绕兔子的水平角（拖动可 360° 观看）
let outfitDrag = null;
function applyOutfitToPlayer(i) {
  applyCostume(bunnyPool[i], outfits[i]);
}
function outfitDescText(i) {
  const parts = [];
  for (const slot of OUTFIT_SLOTS) {
    const p = outfits[i][slot.key] && OUTFIT_PARTS[slot.key].find(x => x.id === outfits[i][slot.key]);
    parts.push(p ? p.name : '无');
  }
  return `P${i + 1} 当前：${parts.join(' + ')}`;
}
function setOutfitPart(i, slotKey, partId) {
  outfits[i][slotKey] = partId;
  saveOutfit(i);
  applyOutfitToPlayer(i);
  refreshOutfitUI();
  audio.ensure();
  audio.tick();
}
function refreshOutfitUI() {
  // 玩家页签（仅多人显示）
  const pRow = $('outfit-players');
  pRow.innerHTML = '';
  if (pMode !== '1') {
    for (let i = 0; i < pCount; i++) {
      const b = document.createElement('button');
      b.className = 'outfit-ptab' + (i === outfitPlayer ? ' active' : '');
      b.textContent = `P${i + 1}`;
      b.addEventListener('click', () => { outfitPlayer = i; refreshOutfitUI(); audio.ensure(); audio.tick(); });
      pRow.appendChild(b);
    }
  }
  // 形象（保留蝴蝶结）与配色：与主菜单形象&配色去重后统一在此配置
  const styleRow = $('outfit-style');
  styleRow.innerHTML = '';
  for (const s of STYLE_BTNS) {
    const b = document.createElement('button');
    b.className = 'outfit-item' + (bunnyStyles[outfitPlayer] === s.id ? ' active' : '');
    b.dataset.style = s.id;
    b.innerHTML = `<span class="oi">${s.icon}</span><span>${s.name}</span>`;
    b.addEventListener('click', () => setOutfitStyle(outfitPlayer, s.id));
    styleRow.appendChild(b);
  }
  const tintRow = $('outfit-tint');
  tintRow.innerHTML = '';
  TINT_COLORS.forEach((c, ti) => {
    const b = document.createElement('button');
    b.className = 'tint-btn' + (tintIdx[outfitPlayer] === ti ? ' active' : '');
    b.dataset.tint = String(ti);
    b.style.background = '#' + c.toString(16).padStart(6, '0');
    b.title = TINT_NAMES[ti];
    b.addEventListener('click', () => setOutfitTint(outfitPlayer, ti));
    tintRow.appendChild(b);
  });
  // 预设套装
  const presetRow = $('outfit-presets');
  presetRow.innerHTML = '';
  const matched = matchedPreset(outfits[outfitPlayer]);
  for (const p of OUTFIT_PRESETS) {
    const b = document.createElement('button');
    b.className = 'outfit-preset' + (matched === p.id ? ' active' : '');
    b.textContent = `${p.icon} ${p.name}`;
    b.addEventListener('click', () => {
      outfits[outfitPlayer] = { ...p.parts };
      saveOutfit(outfitPlayer);
      applyOutfitToPlayer(outfitPlayer);
      refreshOutfitUI();
      audio.ensure();
      audio.tick();
    });
    presetRow.appendChild(b);
  }
  // 部位页签
  const catRow = $('outfit-cats');
  catRow.innerHTML = '';
  for (const slot of OUTFIT_SLOTS) {
    const b = document.createElement('button');
    b.className = 'outfit-cat' + (outfitCat === slot.key ? ' active' : '');
    b.textContent = `${slot.icon} ${slot.name}`;
    b.addEventListener('click', () => { outfitCat = slot.key; refreshOutfitUI(); audio.ensure(); audio.tick(); });
    catRow.appendChild(b);
  }
  // 当前部位部件（含「无」）
  const cur = outfits[outfitPlayer];
  const itemRow = $('outfit-items');
  itemRow.innerHTML = '';
  const none = document.createElement('button');
  none.className = 'outfit-item' + (!cur[outfitCat] ? ' active' : '');
  none.innerHTML = `<span class="oi">🚫</span><span>无</span>`;
  none.addEventListener('click', () => setOutfitPart(outfitPlayer, outfitCat, null));
  itemRow.appendChild(none);
  for (const part of OUTFIT_PARTS[outfitCat]) {
    const b = document.createElement('button');
    b.className = 'outfit-item' + (cur[outfitCat] === part.id ? ' active' : '');
    b.innerHTML = `<span class="oi">${part.icon}</span><span>${part.name}</span>`;
    b.addEventListener('click', () => setOutfitPart(outfitPlayer, outfitCat, part.id));
    itemRow.appendChild(b);
  }
  $('outfit-desc').textContent = outfitDescText(outfitPlayer);
}
function openOutfitScreen() {
  outfitOpen = true;
  outfitPlayer = 0; // 每次打开默认回到 P1，避免上次选择残留
  outfitAngle = 0.7;
  dom.screenStart.classList.add('hidden');
  $('screen-outfit').classList.remove('hidden');
  document.body.classList.add('outfit-view');
  refreshOutfitUI();
}
function closeOutfitScreen() {
  outfitOpen = false;
  outfitDrag = null;
  $('screen-outfit').classList.add('hidden');
  document.body.classList.remove('outfit-view');
  if (GAME.state === 'menu') dom.screenStart.classList.remove('hidden');
}
// 拖动画面空白处（卡片以外）360° 旋转试衣兔子
const outfitScreenEl = $('screen-outfit');
outfitScreenEl.addEventListener('pointerdown', e => {
  if (!outfitOpen) return;
  if (e.target.closest('.outfit-card')) return;
  outfitDrag = { id: e.pointerId, x: e.clientX, angle: outfitAngle };
  outfitScreenEl.setPointerCapture(e.pointerId);
});
outfitScreenEl.addEventListener('pointermove', e => {
  if (!outfitDrag || e.pointerId !== outfitDrag.id) return;
  outfitAngle = outfitDrag.angle - (e.clientX - outfitDrag.x) * 0.011;
});
const endOutfitDrag = e => { if (outfitDrag && e.pointerId === outfitDrag.id) outfitDrag = null; };
outfitScreenEl.addEventListener('pointerup', endOutfitDrag);
outfitScreenEl.addEventListener('pointercancel', endOutfitDrag);
$('btn-outfit-menu').addEventListener('click', () => { audio.ensure(); audio.tick(); openOutfitScreen(); });
$('btn-outfit-close').addEventListener('click', () => { audio.ensure(); audio.tick(); closeOutfitScreen(); });

// 按钮
$('btn-start').addEventListener('click', () => { enterFullscreen().then(refreshFullscreenUI); startGame(); });
$('btn-retry').addEventListener('click', () => { enterFullscreen().then(refreshFullscreenUI); startGame(); });
// 全屏切换（独立全屏，隐藏浏览器标签栏）
for (const id of ['btn-fs-hud', 'btn-fs-menu', 'btn-fs-pause', 'btn-fs-over']) {
  $(id).addEventListener('click', () => { audio.ensure(); audio.tick(); toggleFullscreen(); });
}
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
// 手柄连接界面（步骤 1 确认手柄 → 步骤 2 分配角色）
$('btn-gp-menu').addEventListener('click', () => { audio.ensure(); audio.tick(); openGamepadScreen(); });
$('btn-gp-pause').addEventListener('click', () => { audio.ensure(); audio.tick(); openGamepadScreen(); });
$('btn-gp-next').addEventListener('click', () => goGpStep(2));
$('btn-gp-back').addEventListener('click', () => goGpStep(1));
$('btn-gp-done').addEventListener('click', () => {
  audio.ensure(); audio.tick();
  applyGpSetup();
  closeGamepadScreen();
});
$('btn-gp-refresh').addEventListener('click', () => {
  gpSig = '';
  refreshGamepads();
  if (gpStep === 1) renderGpConfirmList();
  else { renderGpList(); updateGpPlan(); }
  audio.ensure();
  audio.tick();
});
$('btn-gp-reset').addEventListener('click', () => {
  resetGpAssign();
  audio.ensure();
  audio.tick();
});
// 连接界面退出：任一步骤都可关闭返回上级（主菜单/暂停），无需全部确认
document.querySelectorAll('.gp-close-btn').forEach(b => {
  b.addEventListener('click', () => { audio.ensure(); audio.tick(); closeGamepadScreen(); });
});
// 连接/断开时立即刷新并延时补扫（部分浏览器如 WebKit 的 HID 手柄连接事件有约 500ms 延迟，
// 或 event 早于 getGamepads 更新，多次补扫确保 Joy-Con + Pro 同时连接时能及时发现新柄）
function scheduleGpRescans() {
  for (const t of gpRescanTimers) clearTimeout(t);
  gpRescanTimers = [120, 450, 900, 1600].map(ms => setTimeout(() => {
    gpSig = '';
    refreshGamepads(0);
    if (gpScreenOpen) {
      if (gpStep === 1) renderGpConfirmList();
      else { renderGpList(); updateGpPlan(); }
    }
  }, ms));
}
window.addEventListener('gamepadconnected', () => {
  gpSig = '';
  refreshGamepads(0);
  scheduleGpRescans();
});
window.addEventListener('gamepaddisconnected', (e) => {
  const gp = e && e.gamepad;
  gpSig = '';
  refreshGamepads(0);
  if (gpScreenOpen && gp) {
    const info = classifyGamepad(gp);
    gpHotplugText = `手柄已断开：${info.label}`;
    if (gpStep === 1) renderGpConfirmList();
    else { renderGpList(); updateGpPlan(); }
  }
  scheduleGpRescans();
});
// 切回页面/窗口时强制补扫一次，避免后台标签页暂停 rAF 期间漏掉新连接的手柄
window.addEventListener('focus', () => { gpSig = ''; refreshGamepads(0); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    gpSig = '';
    refreshGamepads(0);
    scheduleGpRescans();
  }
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
function updatePlaying(dt) {
  // --- 计时：经典倒计时；持续/练习正计时不结束 ---
  if (gameMode === 'classic') {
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
  } else {
    GAME.runTime += dt;
    const sec = Math.floor(GAME.runTime);
    if (sec !== GAME.lastTickSec) { GAME.lastTickSec = sec; setTimeHud(); }
  }

  // --- 双倍得分 buff ---
  if (GAME.fertTimer > 0) {
    GAME.fertTimer -= dt;
    dom.buffT.textContent = Math.ceil(GAME.fertTimer);
    if (GAME.fertTimer <= 0) dom.buff.classList.add('hidden');
  }

  // --- 连击窗口 ---
  for (const pl of players) {
    if (pl.comboTimer > 0) {
      pl.comboTimer -= dt;
      if (pl.comboTimer <= 0 && pl.combo > 0) {
        pl.combo = 0;
        updateHud();
      }
    }
  }

  // --- 移动 & 拔萝卜（按玩家独立结算） ---
  let slotHudDirty = false;
  for (const pl of players) {
    const b = pl.bunny;
    const P = pl.pull;
    const md = readMoveDir(pl);
    const hasMoveInput = md.x !== 0 || md.z !== 0;
    // 自动开拔中仍朝萝卜方向推方向 → 保持拔取并停下；改向/离开才取消
    let autoKeep = false;
    if (P.active && pl.autoPull && autoPull && hasMoveInput && P.radish) {
      const rdx = P.radish.data.x - b.group.position.x;
      const rdz = P.radish.data.z - b.group.position.z;
      const rl = Math.hypot(rdx, rdz) || 1;
      const ml = Math.hypot(md.x, md.z) || 1;
      autoKeep = (md.x * rdx + md.z * rdz) / (rl * ml) > 0.2;
    }
    // 拔萝卜过程中按任意移动键 → 取消拔萝卜（萝卜保持成熟可再拔），自动开拔朝萝卜方向推进除外
    if (P.active && hasMoveInput && !autoKeep) endPull(pl);
    const moving = hasMoveInput && !autoKeep;
    pl.moving = moving;
    if (moving) {
      const len = Math.hypot(md.x, md.z);
      const dx = md.x / len, dz = md.z / len;
      const speed = 6.5 * (hasItem(pl, 'shoes') ? 1.45 : 1); // 跳跳鞋
      b.group.position.x = THREE.MathUtils.clamp(b.group.position.x + dx * speed * dt, FIELD.minX, FIELD.maxX);
      b.group.position.z = THREE.MathUtils.clamp(b.group.position.z + dz * speed * dt, FIELD.minZ, FIELD.maxZ);
      if (pl.spin > 0) b.group.rotation.y += dt * 16; // 高连击旋转跳
      else b.faceDirection(dx, dz);
      if (Math.random() < dt * 3) audio.hop();
      // 落地尘土
      dustTimer -= dt;
      if (dustTimer <= 0) {
        dustTimer = 0.22;
        fx.emit('puff', new THREE.Vector3(b.group.position.x, 0.12, b.group.position.z), 2,
          { speed: 0.7, up: 0.9, size: 0.2, gravity: 2.5, life: 0.35 });
      }
    }
    if (pl.spin > 0) pl.spin -= dt;
    resolveCollisions(b.group.position);
    // 装备格倒计时：每帧按实际剩余时间刷新 HUD（内部做文本缓存，仅在数字变化时写 DOM）
    pl.hintT -= dt;
    for (let i = 0; i < 2; i++) {
      const s = pl.slots[i];
      if (s) {
        s.t -= dt;
        if (s.t <= 0) pl.slots[i] = null;
        slotHudDirty = true;
      }
    }

    // 自动开拔：选项开启时，正面贴近成熟萝卜且朝其移动/停稳 → 自动开始拔取
    if (pl.autoCd > 0) pl.autoCd -= dt;
    if (autoPull && !P.active && pl.autoCd <= 0) {
      const rad = findAutoPullRadish(pl, moving, md);
      if (rad) {
        pl.autoPull = true;
        startPull(pl, rad);
        pl.moving = false;
      }
    } else if (!autoPull && pl.autoPull) {
      pl.autoPull = false; // 关闭选项后停止自动蓄力
    }

    // --- 拔萝卜 ---
    if (P.active) {
      P.timeLeft -= dt;
      if (pullMode === 'hold') {
        // 长按蓄力：按住以均速上涨，松手缓慢回落（P1-P4 各认各的拔取键；自动开拔视为按住）
        const held = HOLD_KEYS[pl.idx].some(c => keys[c])
          || (pl.idx === 0 && pullTouchHold)
          || gpState[pl.idx].pullNow
          || (autoPull && pl.autoPull);
        const shovelMult = hasItem(pl, 'shovel') ? 1.7 : 1; // 铁锹
        if (held) {
          P.progress += (dt / P.holdTime) * shovelMult;
          holdSoundTimer -= dt;
          if (holdSoundTimer <= 0) { audio.press(); holdSoundTimer = 0.11; }
        } else {
          P.progress = Math.max(0, P.progress - dt * 0.35);
        }
      } else {
        // 连点模式：基础均速自动上涨 + 连按加速（3 次/秒起加，12 次/秒封顶 2 倍）
        const now = performance.now();
        while (pl.pressTimes.length && now - pl.pressTimes[0] > 1000) pl.pressTimes.shift();
        const boost = Math.min(1, Math.max(0, (pl.pressTimes.length - 3) / 9));
        const shovelMult = hasItem(pl, 'shovel') ? 1.7 : 1; // 铁锹
        P.progress += (dt / P.holdTime) * (1 + boost) * shovelMult;
        if (boost > 0) {
          holdSoundTimer -= dt;
          if (holdSoundTimer <= 0) { audio.press(); holdSoundTimer = 0.15; }
        }
      }
      if (P.active && P.progress >= 1) succeedPull(P.radish, pl);
      // succeedPull 可能已在本帧结束拔取，需重新检查
      if (P.active) {
        P.radish.data.pullProgress = P.progress;
        const ui = pullUIs[pl.idx];
        ui.bar.style.width = `${Math.min(100, P.progress * 100)}%`;
        ui.bar.classList.toggle('hot', P.progress > 0.65);
        // 玩家走远则取消
        const d = Math.hypot(P.radish.data.x - b.group.position.x, P.radish.data.z - b.group.position.z);
        if (d > 2.6) {
          failPull(pl);
        } else if (P.timeLeft <= 0) {
          failPull(pl);
        }
      }
    }
    // 磁铁：吸走身边成熟萝卜（拾起即拔出结算）
    if (hasItem(pl, 'magnet')) {
      for (const rad of radishes) {
        if (rad.data.state !== 'ripe') continue;
        const d = Math.hypot(rad.data.x - b.group.position.x, rad.data.z - b.group.position.z);
        if (d < 2.5) {
          succeedPull(rad, pl);
          spawnFloater(new THREE.Vector3(rad.data.x, 1.6, rad.data.z), '🧲 吸!', '');
        }
      }
    }

    // 练习模式：扛着萝卜走到筐边自动放框计分，并随机补种下一根
    if (gameMode === 'practice' && pl.carry && practiceBasket) {
      const bp = practiceBasket;
      const rad = pl.carry.rad;
      const d = Math.hypot(bp.x - b.group.position.x, bp.z - b.group.position.z);
      if (d < 1.5) {
        const mult = GAME.fertTimer > 0 ? 2 : 1;
        const gained = Math.round(rad.data.type.score * mult);
        pl.pulls += 1;
        GAME.score += gained;
        pl.score += gained;
        GAME.radishCount += 1;
        practiceBasket.add(rad.data.type);
        rad.data.group.add(rad.data.plant); // 萝卜归还田里对象
        respawnPracticeRadish(rad);
        pl.carry = null;
        spawnFloater(new THREE.Vector3(bp.x, 2.2, bp.z), `+${gained} 🧺 入筐`, 'big');
        fx.emit('star', new THREE.Vector3(bp.x, 1.4, bp.z), 8, { speed: 1.8, up: 2.4, size: 0.3, gravity: 3, life: 0.7 });
        audio.pop();
        updateHud();
      } else {
        rad.data.plant.position.y = 2.05 + Math.sin(elapsed * 6) * 0.06; // 扛着上下微晃
      }
    }
  }

  // 装备格倒计时 HUD：仅在有道具或本帧刚过期时刷新，避免 0.2s 节流造成显示提前/滞后，也不空转 DOM
  if (slotHudDirty) updateSlotHud();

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
  harvest.update(dt); // 收获筐：萝卜 pop-in 弹性 + 整筐放大回落
  if (practiceBasket) practiceBasket.update(dt); // 练习小筐同样做萝卜 pop-in 与整筐放大回落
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

  // --- 鼹鼠（练习模式无鼹鼠） ---
  if (gameMode !== 'practice') {
  moleTimer -= dt;
  if (moleTimer <= 0) {
    const ripeCount = radishes.filter(r => r.data.state === 'ripe').length;
    if (ripeCount >= 2) {
      const m = moles.spawnMole(radishes, playerMid());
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
        const mid = playerMid();
        const a = moles.spawnMole(radishes, mid);
        const b = moles.spawnMole(radishes, mid);
        if (a || b) {
          spawnFloater(new THREE.Vector3(mid.x, 2.6, mid.z), '⚠ 鼠袭!', 'bad');
          audio.mole();
        }
      }
    }
  }
  // 沙漏：全场鼹鼠慢动作+「沉重」外观；保护伞：鼹鼠偷不动萝卜 + 萝卜头顶加伞罩
  const slowMoles = players.some(pl => hasItem(pl, 'hourglass'));
  const umbrellaActive = players.some(pl => hasItem(pl, 'umbrella'));
  moles.setHeavyAll(slowMoles);
  for (const rad of radishes) rad.data.umbrella.visible = umbrellaActive && rad.mesh.visible && rad.data.state !== 'pulled';
  moles.update(dt * (slowMoles ? 0.5 : 1), elapsed, radishes, handleMoleEvent, camera, playerMid(),
    () => umbrellaActive);
  checkMoleCollision();
  }
  minimap.update({
    radishes, moles: moles.moles, burrows: moles.burrows,
    plugged: i => moles.isPlugged(i), players, t: elapsed,
  });

  // --- 道具（练习模式无道具） ---
  if (gameMode !== 'practice') {
    // 收集判定按玩家各自做（near 标志是单布尔，多人共用会被覆盖）
    pickups.update(dt, elapsed, null);
    for (const pl of players) {
      for (const p of [...pickups.list]) {
        const d = Math.hypot(p.x - pl.bunny.group.position.x, p.z - pl.bunny.group.position.z);
        if (d < 1.0) handlePickup(p.kind, p);
      }
    }
    // --- 塞子 ---
    updateCork(dt, elapsed);
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  // 手柄系统：刷新连接/角色分配 + 菜单键(+/−)边沿 + P1 菜单导航 + 连接界面实时输入
  refreshGamepads(dt);

  // hit-stop：拔中瞬间冻结 60ms，增强打击感
  let effDt = dt;
  if (hitstop > 0) { hitstop -= dt; effDt = 0; }

  world.update(effDt, elapsed);
  fx.update(effDt);

  if (GAME.state === 'playing') {
    // 兜底：单帧异常只跳过本帧，不让整个渲染循环卡死（错误仍抛到 console 供测试捕获）
    try {
      updatePlaying(effDt);
    } catch (err) {
      console.error('updatePlaying frame error', err);
    }
  }

  // 兔子动画（菜单里也待机跳动）
  for (const pl of players) {
    pl.bunny.animate(GAME.state === 'paused' ? 0 : effDt,
      GAME.state === 'playing' && pl.moving && !pl.pull.active, 1);
  }

  // --- 相机 ---
  const bp = (previewBunny || bunny).group.position;
  if (GAME.state === 'menu') {
    if (outfitOpen) {
      // 配装试衣：相机绕兔子水平环绕（拖动可 360°），并把视点偏到兔子左侧，
      // 使兔子落在画面右半、与左侧菜单错开，不被遮挡
      const bp = bunnyPool[outfitPlayer].group.position;
      const R = 4.6;
      const a = outfitAngle;
      camTarget.set(bp.x + Math.sin(a) * R, 1.9, bp.z + Math.cos(a) * R);
      camera.position.lerp(camTarget, 0.12);
      const rx = Math.cos(a), rz = -Math.sin(a); // 相机水平右方向
      camLook.lerp(new THREE.Vector3(bp.x - rx * 1.8, 0.85, bp.z - rz * 1.8), 0.14);
      camera.lookAt(camLook);
    } else if (stylePreviewT > 0) {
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
    // 多人运镜：取所有玩家位置的包围盒，等权重取景——
    // 中心=包围盒中心（每个角色贡献相同），距离按 FOV 自适应拉远，保证人人都在画面里
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const pl of players) {
      const p = pl.bunny.group.position;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const mid = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
    const halfW = (maxX - minX) / 2 + 2.2; // 画面留边
    const halfD = (maxZ - minZ) / 2 + 2.6;
    const anyPull = players.some(pl => pl.pull.active);
    const off = anyPull ? camOffsetPull : camOffset;
    // 由视锥估算所需视距：横向按水平 FOV，纵向按俯视角压缩后的等效深度
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const tanH = tanV * Math.max(0.5, camera.aspect);
    const need = Math.max(halfW / tanH, halfD / (tanV * 0.9)) * 1.1;
    const base = Math.hypot(off.y - 1, off.z);
    const k = Math.max(1, Math.min(3.2, need / base));
    camTarget.set(mid.x + off.x * k, off.y * (1 + (k - 1) * 0.5), mid.z + off.z * k);
    camera.position.lerp(camTarget, 1 - Math.pow(0.001, dt));
    camLook.lerp(new THREE.Vector3(mid.x, 1, mid.z), 1 - Math.pow(0.0001, dt));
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
refreshFullscreenUI();
animate();

// 调试钩子（自动化测试用）
window.__GAME__ = { GAME, radishes, moles, pickups, bunny, players, onPress, startGame, gameOver, camera, scene, THREE, fx,
  harvest, outfits, succeedPull, attachedCostume: attachedParts,
  get PULL() { return players[0].pull; },
  setPMode: m => { pMode = m; resetPlayers(); refreshPUI(); },
  setPCount: n => { if ([2, 3, 4].includes(n)) { pCount = n; localStorage.setItem('bunnyRadishPCount', String(n)); resetPlayers(); refreshPUI(); } },
  backToMenu,
  setPullMode: m => { pullMode = m; refreshModeUI(); },
  setAutoPull: v => { autoPull = !!v; refreshAutoPullUI(); },
  getAutoPull: () => autoPull,
  getGameMode: () => gameMode,
  setGameMode: m => { gameMode = m; refreshGameModeUI(); },
  getItemRich: () => itemRich,
  setItemRich: v => {
    if (!['low', 'normal', 'high'].includes(v)) return;
    itemRich = v;
    localStorage.setItem('bunnyRadishItemRich', v);
    refreshRichUI();
    if (GAME.state === 'playing' || GAME.state === 'paused') applyPickupConfig();
  },
  refreshCostume: i => applyOutfitToPlayer(i),
  setOutfitAngle: a => { outfitAngle = a; },
  getGpGrip: () => gpGrip,
  setGpGrip: g => { gpGrip = g; refreshGripUI(); },
  get practiceBasket() { return practiceBasket; },
  moveDir: i => readMoveDir(players[i]),
  gpPull: i => gpState[i].pullNow,
  setBunnyStyle: k => {
    if (!BUNNY_STYLES[k]) return;
    bunnyStyles[0] = k;
    localStorage.setItem('bunnyRadishStyle1', k);
    bunnyPool[0].setStyle(k);
    applyCostume(bunnyPool[0], outfits[0]); // setStyle 重建 rig 后重新挂配装
    if (players[0]) players[0].style = k;
    lastStyleKey = k;
    if (outfitOpen) refreshOutfitUI();
  },
  getBunnyStyle: () => bunnyStyles[0],
  spawnPickup: (k, x, z) => pickups.spawn(k, x, z),
  debugTimeBonus: () => pullTimeBonus({ time: 2 }),
  resetRescue: () => { rescue15 = false; rescue8 = false; },
  corkDebug: {
    spawn: (x, z) => {
      // 调试用强制刷新：场上已有塞子（自然刷新的）先清掉，保证新塞子真的落在脚边
      if (cork.ground) { scene.remove(cork.ground.mesh); cork.ground = null; }
      spawnCorkGround(x, z);
    },
    give: () => { cork.carrier = 0; dom.cork.classList.remove('hidden'); },
    state: () => ({ carried: cork.carrier >= 0, carrier: cork.carrier, ground: !!cork.ground, flying: cork.flying.length,
      open: moles.openBurrowCount(), plugged: moles.pluggedCount() }),
  },
  gpDebug: {
    state: () => ({
      assigned: gpEntries.map(e => ({
        slot: e.slot, player: gpAssign[e.slot], kind: e.info.kind, side: e.info.side,
        label: e.info.label, badge: e.info.badge, confirmed: isGpConfirmed(e),
        deviceKey: e.deviceKey || '', mapping: (e.rawGp || e.gp).mapping || '',
        standard: !!e.profile.standard, axesRot: e.profile.axesRot,
        virtualHalf: e.virtualHalf || '', split: !!e.virtualHalf,
        rawSlot: e.rawSlot !== undefined ? e.rawSlot : e.slot,
      })),
      ignoredPairs: gpIgnoredPairs,
      ignoredDupPairs: gpIgnoredDupPairs,
      screenOpen: gpScreenOpen,
      step: gpStep,
    }),
    assign: (slot, player) => setGpAssign(slot, player),
    reset: resetGpAssign,
    open: openGamepadScreen,
    close: closeGamepadScreen,
  } };
