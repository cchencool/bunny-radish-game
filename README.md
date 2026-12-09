# 🐰 小兔拔萝卜 · Bunny Radish Pop

基于 **Three.js** 的 3D 休闲小游戏：扮演一只可爱的小白兔，在 90 秒内尽量多地把菜园里的大萝卜拔出来！

## 玩法

| 元素 | 说明 |
| --- | --- |
| 🕹️ 移动 | `WASD` / 方向键；手机端使用左下虚拟摇杆 |
| 💪 拔萝卜 | 靠近头顶有 `!` 标记的成熟萝卜，填满进度条。**✊ 长按蓄力**：按住空格以均速上涨（松手回落）；**⚡ 快速连点**：均速自动上涨 + 连按加速（3 次/秒起加，12 次/秒封顶 2 倍速）。品种时长差距已压缩，大萝卜不再离谱地难拔；手机用「拔!」按钮 |
| 🥕 萝卜品种 | 红萝卜 10 分 / 紫萝卜 20 分 / 金萝卜 50 分 / 萝卜王 100 分（越稀有越难拔） |
| 🔥 连击 | 5 秒内连续拔萝卜提升连击，最高 3 倍得分 |
| 🐹 鼹鼠小偷 | 从地洞钻出后要花与兔子相同的蓄力时间拔萝卜；拔取期间碰它可吓跑抢回萝卜（+15 分），被偷则按难度扣分 |
| 💧 水滴 | 漫画水滴图标；全场未成熟的萝卜瞬间成熟 |
| 🧺 化肥 | 漫画化肥袋图标（绿叶+闪光）；8 秒双倍得分 |
| ⏰ 时钟 | 漫画闹钟图标；+5 秒时间 |
| ⏸ 暂停 | `P` / `Esc` 或右上角按钮 |

### 难度

| 难度 | 时限 | 生长速度 | 鼹鼠 | 拔取难度 |
| --- | --- | --- | --- | --- |
| 🌱 简单 | 120s | 0.7× | 最多 1 只，出没慢 | 按键需求 -30%，时间 +25% |
| 🥕 普通 | 90s | 1.0× | 最多 2 只 | 标准 |
| 🔥 困难 | 60s | 1.35× | 最多 3 只，出没快 | 按键需求 +35%，时间 -15%，偷取扣分更高 |

难度选择会保存在 localStorage；结算评级也按难度区分。

历史最佳分数保存在 `localStorage`。

## 技术

- **Three.js**（r180+）纯几何体建模：小白兔、鼹鼠、萝卜、栅栏、云朵、蝴蝶，全部程序化生成，无外部美术资源
- **赛璐璐卡通风**：`MeshToonMaterial` 分色光照（4 阶 gradientMap）+ 反向壳描边（`src/theme.js` 的 `addOutline`，法线外扩等宽描边）+ 高饱和统一调色板
- **漫画贴纸 UI**：halftone 纸纹卡片、粗描边硬阴影、星形连击徽章、结算三星评级 + 分数 count-up
- **Juice 反馈**（`src/fx.js`）：sprite 粒子池（泥土爆发/星星/烟团）、震屏、hit-stop、FOV punch、弹性 pop、高连击旋转跳
- **WebAudio** 合成全部音效与背景音乐，无音频文件
- **esbuild** 打包为单文件 ESM bundle
- 移动端适配：虚拟摇杆 + 大按钮

### 性能开关

低端设备可在 `src/theme.js` 设 `ENABLE_OUTLINES = false` 关闭描边（约省一半角色 draw call）。

## 目录结构

```
bunny-radish-game/
├── index.html        # 页面与 UI 覆盖层
├── style.css         # HUD / 界面样式
├── src/
│   ├── main.js       # 主循环、状态机、拔萝卜判定、HUD
│   ├── world.js      # 场景：天空/灯光/菜地/栅栏/云/蝴蝶
│   ├── bunny.js      # 小白兔建模与动画
│   ├── radish.js     # 萝卜品种、生长状态机
│   ├── mole.js       # 鼹鼠小偷 AI
│   ├── pickups.js    # 道具系统
│   └── audio.js      # WebAudio 合成音效/BGM
├── test/smoke.mjs    # puppeteer-core 无头浏览器冒烟测试
└── dist/             # 构建产物（可直接静态部署）
```

## 开发

```bash
npm install
npm run dev     # esbuild watch 模式
npm run build   # 打包并生成 dist/
npm run serve   # 静态服务器 http://localhost:8788
npm test        # 无头浏览器冒烟测试（需本地 Chrome）
```

## 部署

`dist/` 为纯静态产物，任意静态服务器/CDN 均可部署：

```bash
npm run build
npx serve dist        # 或 python3 -m http.server --directory dist
```