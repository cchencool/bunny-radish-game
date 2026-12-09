import * as THREE from 'three';

// 赛璐璐卡通风：统一调色板 / Toon 材质 / 反向壳描边 / 漫画贴图
export const ENABLE_OUTLINES = true;

export const THEME = {
  carrot: 0xff8a2a,
  carrotDeep: 0xe8590c,
  leaf: 0x58c445,
  leafDark: 0x3e9a2e,
  leafLight: 0x7ed957,
  soil: 0x8a5a3b,
  soilDark: 0x6f4a2d,
  soilWet: 0x5a3c25,
  cream: 0xfff6e8,
  white: 0xffffff,
  pink: 0xffb3c1,
  pinkDeep: 0xff8fab,
  sky: 0x6cc4ff,
  skyLow: 0xbfe7ff,
  grass: 0x74c94e,
  grassDark: 0x5aae3c,
  wood: 0xb0793f,
  woodDark: 0x8f5f2e,
  brown: 0x6b4a35,
  brownLight: 0xc9a88a,
  outline: 0x2b2320,
  gold: 0xffc53b,
  purple: 0xa06cf5,
  red: 0xf05448,
};

// ---- Toon 分色 gradientMap ----
let _gradient = null;
export function toonGradient(steps = 4) {
  if (_gradient) return _gradient;
  const data = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) {
    const v = Math.round(255 * (0.42 + 0.58 * (i / (steps - 1))));
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  _gradient = new THREE.DataTexture(data, steps, 1, THREE.RGBAFormat);
  _gradient.minFilter = THREE.NearestFilter;
  _gradient.magFilter = THREE.NearestFilter;
  _gradient.needsUpdate = true;
  return _gradient;
}

export function toonMat(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...opts });
}

// ---- 反向壳描边：子网格 + BackSide + 法线外扩（等宽） ----
export function addOutline(mesh, width = 0.018, color = THEME.outline) {
  if (!ENABLE_OUTLINES || !mesh.isMesh) return null;
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n\ttransformed += normal * ${width.toFixed(4)};`
    );
  };
  const outline = new THREE.Mesh(mesh.geometry, mat);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.raycast = () => {};
  mesh.add(outline);
  return outline;
}

// 给一组 mesh 批量描边
export function outlineAll(meshes, width = 0.018, color = THEME.outline) {
  for (const m of meshes) addOutline(m, width, color);
}

// ---- 漫画风 canvas 贴图工厂 ----
function canvasTexture(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let _texCache = {};
function cached(key, make) {
  if (!_texCache[key]) _texCache[key] = make();
  return _texCache[key];
}

// 碰撞烟团（白云+描边）
export const puffTex = () => cached('puff', () => canvasTexture(96, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  ctx.beginPath();
  const lobes = [[0, 0, 0.32], [-0.22, 0.08, 0.22], [0.22, 0.06, 0.24], [-0.08, -0.2, 0.2], [0.14, -0.16, 0.18]];
  for (const [x, y, r] of lobes) ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#2b2320';
  ctx.stroke();
}));

// 星星（金/红可换色）
export const starTex = (color = '#ffd43b') => cached('star' + color, () => canvasTexture(96, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = (i % 2 === 0 ? 0.42 : 0.18) * s;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#2b2320';
  ctx.stroke();
}));

// 泥土团
export const dirtTex = () => cached('dirt', () => canvasTexture(64, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  ctx.beginPath();
  ctx.arc(0, 0, 0.3 * s, 0, Math.PI * 2);
  ctx.arc(-0.18 * s, 0.1 * s, 0.2 * s, 0, Math.PI * 2);
  ctx.arc(0.18 * s, 0.12 * s, 0.18 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#7a5233';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#2b2320';
  ctx.stroke();
}));

// 花瓣
export const petalTex = () => cached('petal', () => canvasTexture(48, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.22 * s, 0.38 * s, 0.6, 0, Math.PI * 2);
  ctx.fillStyle = '#ffc9d6';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(43,35,32,0.7)';
  ctx.stroke();
}));

// 漫画太阳（带放射光线）
export const sunTex = () => cached('sun', () => canvasTexture(256, (ctx, s) => {
  ctx.translate(s / 2, s / 2);
  // 光线
  ctx.fillStyle = '#ffdd66';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0.30 * s, -0.05 * s);
    ctx.lineTo(0.48 * s, 0);
    ctx.lineTo(0.30 * s, 0.05 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // 圆盘
  ctx.beginPath();
  ctx.arc(0, 0, 0.30 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe066';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#f5a623';
  ctx.stroke();
}));