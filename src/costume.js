// 配装系统：头部 / 手持 / 背部 / 衣服 四个部位部件，可自由组合，也有预设套装
import * as THREE from 'three';
import { toonMat, addOutline } from './theme.js';

export const OUTFIT_SLOTS = [
  { key: 'head', name: '头部', icon: '🎩' },
  { key: 'hand', name: '手持', icon: '🥕' },
  { key: 'back', name: '背部', icon: '🎒' },
  { key: 'clothes', name: '衣服', icon: '👕' },
];

function leafTuft(g, y, s = 1) {
  for (let i = 0; i < 3; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.045 * s, 0.22 * s, 5), toonMat(0x4caf50));
    const a = (i / 3) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.05 * s, y, Math.sin(a) * 0.05 * s);
    leaf.rotation.set(Math.sin(a) * 0.45, 0, -Math.cos(a) * 0.45);
    g.add(leaf);
  }
}

// 头部部件：挂 headGroup（头球心 (0,1.28,0.28)，半径 0.42）
const HEAD_PARTS = [
  {
    id: 'strawhat', name: '草帽', icon: '👒',
    build() {
      const g = new THREE.Group();
      const straw = toonMat(0xe8c063);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 0.06, 18), straw);
      brim.position.set(0, 1.6, 0.26);
      brim.castShadow = true;
      addOutline(brim, 0.015);
      g.add(brim);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), straw);
      dome.scale.y = 0.7;
      dome.position.set(0, 1.66, 0.26);
      addOutline(dome, 0.015);
      g.add(dome);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.32, 0.08, 14), toonMat(0xe8443b));
      band.position.set(0, 1.68, 0.26);
      g.add(band);
      return g;
    },
  },
  {
    id: 'wizardhat', name: '法师帽', icon: '🧙',
    build() {
      const g = new THREE.Group();
      const purple = toonMat(0x5b4bd8);
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.05, 16), purple);
      brim.position.set(0, 1.64, 0.26);
      addOutline(brim, 0.015);
      g.add(brim);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.72, 12), purple);
      cone.position.set(0, 2.0, 0.24);
      cone.rotation.x = -0.08;
      cone.castShadow = true;
      addOutline(cone, 0.015);
      g.add(cone);
      const star = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toonMat(0xffd43b));
      star.position.set(0, 2.36, 0.21);
      g.add(star);
      return g;
    },
  },
  {
    id: 'helmet', name: '骑士盔', icon: '🛡️',
    build() {
      const g = new THREE.Group();
      const steel = toonMat(0xb9c2cc);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), steel);
      dome.position.set(0, 1.32, 0.28);
      dome.castShadow = true;
      addOutline(dome, 0.015);
      g.add(dome);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.1), new THREE.MeshBasicMaterial({ color: 0x2b2320 }));
      visor.position.set(0, 1.4, 0.62);
      g.add(visor);
      const plume = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.3, 8), toonMat(0xd8342c));
      plume.position.set(0, 1.86, 0.24);
      g.add(plume);
      return g;
    },
  },
  {
    id: 'goggles', name: '飞行镜', icon: '🥽',
    build() {
      const g = new THREE.Group();
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 8, 20), toonMat(0x6b4a2b));
      band.rotation.x = Math.PI / 2 - 0.4;
      band.position.set(0, 1.5, 0.28);
      g.add(band);
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 14), toonMat(0x8a6a3b));
        rim.position.set(side * 0.17, 1.52, 0.58);
        g.add(rim);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), toonMat(0x9fd8ff, { transparent: true, opacity: 0.85 }));
        lens.scale.z = 0.5;
        lens.position.set(side * 0.17, 1.52, 0.58);
        g.add(lens);
      }
      return g;
    },
  },
  {
    id: 'flowercrown', name: '花环', icon: '🌸',
    build() {
      const g = new THREE.Group();
      const colors = [0xff8fab, 0xffd43b, 0xffffff, 0xff8fab, 0xffd43b, 0xffffff];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toonMat(colors[i]));
        f.position.set(Math.cos(a) * 0.4, 1.58, 0.28 + Math.sin(a) * 0.4);
        g.add(f);
      }
      return g;
    },
  },
];

// 手持部件：挂右臂 arms[1]（爪尖约 (0,-0.53,0)，随手臂摆动/前伸）
const HAND_PARTS = [
  {
    id: 'carrot', name: '胡萝卜', icon: '🥕',
    build() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.32, 8), toonMat(0xff7a1a));
      body.position.set(0, 0.02, 0);
      body.castShadow = true;
      addOutline(body, 0.01);
      g.add(body);
      leafTuft(g, 0.22, 0.9);
      g.position.set(0, -0.5, 0.1);
      g.rotation.x = 0.3;
      return g;
    },
  },
  {
    id: 'rake', name: '小耙子', icon: '🧹',
    build() {
      const g = new THREE.Group();
      const wood = toonMat(0x8a5a2b);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 6), wood);
      shaft.position.set(0, -0.12, 0);
      g.add(shaft);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.04), toonMat(0x6b4a2b));
      bar.position.set(0, -0.36, 0);
      g.add(bar);
      for (const x of [-0.08, 0, 0.08]) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.09, 5), toonMat(0x6b4a2b));
        tooth.rotation.x = Math.PI;
        tooth.position.set(x, -0.42, 0);
        g.add(tooth);
      }
      g.position.set(0, -0.5, 0.1);
      g.rotation.x = 0.25;
      return g;
    },
  },
  {
    id: 'wand', name: '魔法棒', icon: '🪄',
    build() {
      const g = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.4, 6), toonMat(0x5b4030));
      stick.position.set(0, 0.04, 0);
      g.add(stick);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toonMat(0xffd43b));
      tip.position.set(0, 0.26, 0);
      g.add(tip);
      g.position.set(0, -0.5, 0.1);
      g.rotation.x = 0.35;
      return g;
    },
  },
  {
    id: 'balloon', name: '气球', icon: '🎈',
    build() {
      const g = new THREE.Group();
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      str.position.set(0, 0.25, 0);
      g.add(str);
      const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), toonMat(0xff5d8f));
      balloon.scale.y = 1.15;
      balloon.position.set(0, 0.62, 0);
      balloon.castShadow = true;
      addOutline(balloon, 0.012);
      g.add(balloon);
      g.position.set(0, -0.5, 0.08);
      return g;
    },
  },
  {
    id: 'brush', name: '画笔', icon: '🖌️',
    build() {
      const g = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.34, 6), toonMat(0x8a5a2b));
      stick.position.set(0, 0.02, 0);
      g.add(stick);
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 8), toonMat(0xb9c2cc));
      ferrule.position.set(0, 0.21, 0);
      g.add(ferrule);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 8), toonMat(0x4bb3f0));
      tip.position.set(0, 0.29, 0);
      g.add(tip);
      g.position.set(0, -0.5, 0.1);
      g.rotation.x = 0.3;
      return g;
    },
  },
];

// 背部部件：挂 rig（身体球心 (0,0.62,0)，z 半径约 0.63）
const BACK_PARTS = [
  {
    id: 'backpack', name: '双肩包', icon: '🎒',
    build() {
      const g = new THREE.Group();
      const main = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.5, 0.22), toonMat(0x8a5a2b));
      main.position.set(0, 0.68, -0.72);
      main.castShadow = true;
      addOutline(main, 0.015);
      g.add(main);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.24), toonMat(0x6b4a2b));
      flap.position.set(0, 0.86, -0.72);
      addOutline(flap, 0.012);
      g.add(flap);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.08), toonMat(0xa9743d));
      pocket.position.set(0, 0.58, -0.85);
      g.add(pocket);
      for (const side of [-1, 1]) {
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.44, 0.05), toonMat(0x6b4a2b));
        strap.position.set(side * 0.24, 0.82, -0.28);
        strap.rotation.x = 0.5;
        g.add(strap);
      }
      return g;
    },
  },
  {
    id: 'wings', name: '小翅膀', icon: '🪽',
    build() {
      const g = new THREE.Group();
      const white = toonMat(0xffffff);
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        const big = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.5, 8), white);
        big.scale.z = 0.3;
        big.rotation.z = side * 1.9;
        big.position.set(side * 0.16, 0.1, 0);
        big.castShadow = true;
        addOutline(big, 0.012);
        wing.add(big);
        const small = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.3, 8), white);
        small.scale.z = 0.3;
        small.rotation.z = side * 1.5;
        small.position.set(side * 0.1, -0.1, 0);
        wing.add(small);
        wing.position.set(side * 0.16, 0.78, -0.62);
        g.add(wing);
      }
      return g;
    },
  },
  {
    id: 'rocket', name: '火箭包', icon: '🚀',
    build() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.42, 10), toonMat(0x9aa4b0));
      body.position.set(0, 0.7, -0.7);
      body.castShadow = true;
      addOutline(body, 0.012);
      g.add(body);
      for (const side of [-1, 1]) {
        const noz = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 8), toonMat(0x5b6470));
        noz.rotation.x = Math.PI;
        noz.position.set(side * 0.09, 0.46, -0.7);
        g.add(noz);
        const flame = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.16, 8), toonMat(0xffa63b));
        flame.rotation.x = Math.PI;
        flame.position.set(side * 0.09, 0.36, -0.7);
        g.add(flame);
      }
      return g;
    },
  },
  {
    id: 'tailbow', name: '兔尾结', icon: '🐰',
    build() {
      const g = new THREE.Group();
      const pink = toonMat(0xff8fab);
      for (const side of [-1, 1]) {
        const loop = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), pink);
        loop.scale.set(1, 0.65, 0.5);
        loop.position.x = side * 0.13;
        loop.rotation.z = side * 0.4;
        addOutline(loop, 0.012);
        g.add(loop);
      }
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), toonMat(0xe03131));
      g.add(knot);
      g.position.set(0, 0.62, -0.74);
      return g;
    },
  },
  {
    id: 'flag', name: '小旗子', icon: '🚩',
    build() {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.7, 6), toonMat(0x8a5a2b));
      pole.position.set(0.24, 0.95, -0.6);
      pole.rotation.z = -0.12;
      g.add(pole);
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), toonMat(0xe8443b, { side: THREE.DoubleSide }));
      cloth.position.set(0.4, 1.18, -0.6);
      cloth.rotation.y = 0.35;
      addOutline(cloth, 0.01);
      g.add(cloth);
      return g;
    },
  },
];

// 衣服部件：挂 rig（套在身体外圈）
const CLOTHES_PARTS = [
  {
    id: 'cape', name: '红斗篷', icon: '🦸',
    build() {
      const g = new THREE.Group();
      // 肩线披垂斗篷：顶边搭在肩上（向后包到 ±105° 盖住肩头），往下是一片
      // 只披在后背的长条片状（前/侧下方完全敞开，手臂与腿脚不受束缚），
      // 下摆到 y=0.06 形成长披垂；每行弧半径/后移/包角按身体椭球三挤压档、
      // 尾巴、头型、手臂、脚掌的最坏包络 + 间隙取值，任何动画极值下不穿模
      const SEGA = 24, SEGY = 16;
      const HEM = 0.06;
      // 行表 [v, 弧半径 R, 弧心 z, 半包角(度)]：v=0 肩线贴体 → v=1 下摆外扩后飘；
      // 顶边紧贴肩背（间隙 0.05-0.1），往下弧心后移 + 半径增大避开尾巴并展开下摆
      const ROWS = [
        [0.00, 0.61, -0.08, 100],
        [0.15, 0.63, -0.13, 96],
        [0.30, 0.65, -0.19, 92],
        [0.60, 0.66, -0.20, 86],
        [1.00, 0.70, -0.22, 80],
      ];
      const lerpTab = (v, get) => {
        for (let i = 0; i < ROWS.length - 1; i++) {
          const a = ROWS[i], b = ROWS[i + 1];
          if (v >= a[0] && v <= b[0]) return get(a) + (get(b) - get(a)) * (v - a[0]) / (b[0] - a[0]);
        }
        return get(ROWS[ROWS.length - 1]);
      };
      const pos = [], idx = [];
      for (let i = 0; i <= SEGA; i++) {
        const fu = i / SEGA;                       // 0 左缘 → 0.5 正后 → 1 右缘
        for (let j = 0; j <= SEGY; j++) {
          const v = j / SEGY;
          const R = lerpTab(v, r => r[1]);
          const zc = lerpTab(v, r => r[2]);
          const pmax = lerpTab(v, r => r[3]) * Math.PI / 180;
          const phi = (fu * 2 - 1) * pmax;         // φ=0 正后，±pmax 两侧肩缘
          const yTop = 0.92 + 0.06 * Math.cos(phi) * Math.cos(phi); // 肩线：侧 0.92 后 0.98
          const y = yTop + (HEM - yTop) * v;
          // 片状弧面：背面外鼓、两侧收边，正面完全敞开
          pos.push(R * Math.sin(phi), y, zc - R * Math.cos(phi));
        }
      }
      for (let i = 0; i < SEGA; i++) {
        for (let j = 0; j < SEGY; j++) {
          const a = i * (SEGY + 1) + j, b = a + SEGY + 1, c = a + 1, d = a + SEGY + 2;
          idx.push(a, b, c, b, d, c); // 绕序保证法线朝背外（描边壳有效）
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const cape = new THREE.Mesh(geo, toonMat(0xd8342c, { side: THREE.DoubleSide }));
      cape.castShadow = true;
      addOutline(cape, 0.011); // 开口片状边缘减薄描边，避免侧缘出现须状刺
      g.add(cape);
      // 领扣：脑后斗篷面上（正面被身体挡住，背面可见）+ 双肩金色扣点贴肩缘（正面识别度）
      const clasp = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), toonMat(0xffd43b));
      clasp.position.set(0, 1.0, -0.71);
      g.add(clasp);
      for (const side of [-1, 1]) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), toonMat(0xffd43b));
        btn.position.set(side * 0.65, 0.86, 0.0);
        g.add(btn);
      }
      return g;
    },
  },
  {
    id: 'vest', name: '皮马甲', icon: '🦺',
    build() {
      const g = new THREE.Group();
      const vest = new THREE.Mesh(
        new THREE.SphereGeometry(0.585, 18, 12, 0, Math.PI * 2, Math.PI * 0.34, Math.PI * 0.6),
        toonMat(0x8a5a2b)
      );
      vest.scale.set(1, 1.05, 1.15);
      vest.position.y = 0.62;
      vest.castShadow = true;
      addOutline(vest, 0.015);
      g.add(vest);
      for (const y of [0.78, 0.62, 0.46]) {
        const btn = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), toonMat(0xffd43b));
        btn.position.set(0, y, 0.62);
        g.add(btn);
      }
      return g;
    },
  },
  {
    id: 'stripes', name: '条纹衫', icon: '👕',
    build() {
      const g = new THREE.Group();
      const shirt = new THREE.Mesh(new THREE.SphereGeometry(0.575, 18, 12, 0, Math.PI * 2, Math.PI * 0.22, Math.PI * 0.62), toonMat(0xffffff));
      shirt.scale.set(1, 1.05, 1.15);
      shirt.position.y = 0.62;
      shirt.castShadow = true;
      addOutline(shirt, 0.015);
      g.add(shirt);
      for (const [y, r] of [[0.82, 0.42], [0.62, 0.56], [0.42, 0.5]]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 20), toonMat(0x4bb3f0));
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y;
        ring.scale.z = 1.15;
        g.add(ring);
      }
      return g;
    },
  },
  {
    id: 'raincoat', name: '黄雨衣', icon: '🧥',
    build() {
      const g = new THREE.Group();
      const yellow = toonMat(0xffc93b);
      const coat = new THREE.Mesh(new THREE.SphereGeometry(0.6, 18, 12, 0, Math.PI * 2, Math.PI * 0.26, Math.PI * 0.62), yellow);
      coat.scale.set(1, 1.05, 1.15);
      coat.position.y = 0.62;
      coat.castShadow = true;
      addOutline(coat, 0.015);
      g.add(coat);
      const hood = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 8, 16), yellow);
      hood.rotation.x = Math.PI / 2 - 0.25;
      hood.position.set(0, 1.0, 0.02);
      addOutline(hood, 0.012);
      g.add(hood);
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), toonMat(0xe0a800));
      zip.position.set(0, 0.62, 0.66);
      g.add(zip);
      return g;
    },
  },
  {
    id: 'apron', name: '白围裙', icon: '🥧',
    build() {
      const g = new THREE.Group();
      const cream = toonMat(0xfff3e0);
      const front = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.06), cream);
      front.position.set(0, 0.56, 0.6);
      front.rotation.x = -0.08;
      front.castShadow = true;
      addOutline(front, 0.012);
      g.add(front);
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.05), toonMat(0xffd9a0));
      pocket.position.set(0, 0.44, 0.65);
      g.add(pocket);
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 6, 16, Math.PI), cream);
      strap.rotation.x = -0.4;
      strap.position.set(0, 0.88, 0.28);
      g.add(strap);
      return g;
    },
  },
];

export const OUTFIT_PARTS = { head: HEAD_PARTS, hand: HAND_PARTS, back: BACK_PARTS, clothes: CLOTHES_PARTS };

// 预设套装（一键穿好整身）
export const OUTFIT_PRESETS = [
  { id: 'gardener', name: '田园风', icon: '🌾', parts: { head: 'strawhat', hand: 'rake', back: 'backpack', clothes: 'apron' } },
  { id: 'mage', name: '星光法师', icon: '✨', parts: { head: 'wizardhat', hand: 'wand', back: null, clothes: 'cape' } },
  { id: 'aviator', name: '小小飞行员', icon: '🛩️', parts: { head: 'goggles', hand: 'balloon', back: 'rocket', clothes: null } },
  { id: 'knight', name: '勇气骑士', icon: '⚔️', parts: { head: 'helmet', hand: 'carrot', back: null, clothes: 'vest' } },
  { id: 'festival', name: '花车巡游', icon: '🎉', parts: { head: 'flowercrown', hand: 'brush', back: 'tailbow', clothes: 'stripes' } },
];

export function emptyOutfit() {
  return { head: null, hand: null, back: null, clothes: null };
}

// 当前穿戴挂到兔子 rig 上的部件组（setStyle 重建后需重新 apply）
const attached = new WeakMap();

function clearParts(bunny) {
  const list = attached.get(bunny) || [];
  for (const g of list) {
    if (g.parent) g.parent.remove(g);
    g.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }
  attached.set(bunny, []);
}

export function applyCostume(bunny, cfg) {
  const P = bunny.rigParts;
  if (!P) return;
  clearParts(bunny);
  if (!cfg) return;
  const anchors = { head: P.headGroup, hand: P.arms[1], back: P.rig, clothes: P.rig };
  const added = [];
  for (const slot of OUTFIT_SLOTS) {
    const id = cfg[slot.key];
    if (!id) continue;
    const part = OUTFIT_PARTS[slot.key].find(p => p.id === id);
    if (!part) continue;
    const g = part.build();
    anchors[slot.key].add(g);
    added.push(g);
  }
  attached.set(bunny, added);
}

// 套装匹配：当前穿戴与预设完全一致时返回预设 id
export function matchedPreset(cfg) {
  if (!cfg) return '';
  for (const p of OUTFIT_PRESETS) {
    if (OUTFIT_SLOTS.every(s => (cfg[s.key] || null) === (p.parts[s.key] || null))) return p.id;
  }
  return '';
}

// 当前挂在兔子 rig 上的配装部件组（测试/调试用）
export function attachedParts(bunny) {
  return attached.get(bunny) || [];
}
