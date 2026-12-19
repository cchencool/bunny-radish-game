# 🐰 小兔拔萝卜 · Code Wiki

> 本文档基于仓库源码逐文件分析生成（基线 commit `849f01b`），面向新工程师与 AI agent。
> 协作约定、调参红线与历史踩坑另见 [AGENTS.md](AGENTS.md) 与 [README.md](README.md)。
> 文中行号为基线 commit 下的近似值，会随改动漂移，**定位代码请以函数名/区域名为准**。

---

## 目录

1. [项目概览](#1-项目概览)
2. [运行方式](#2-运行方式)
3. [整体架构](#3-整体架构)
4. [目录结构](#4-目录结构)
5. [模块详解](#5-模块详解)
6. [关键数据结构与配置](#6-关键数据结构与配置)
7. [核心玩法机制与不变量](#7-核心玩法机制与不变量)
8. [依赖关系](#8-依赖关系)
9. [测试体系](#9-测试体系)
10. [构建与部署](#10-构建与部署)
11. [开发约定与已知坑](#11-开发约定与已知坑)
- [附录 A：调试钩子 window.__GAME__](#附录-a调试钩子-windowgame)
- [附录 B：localStorage 键](#附录-blocalstorage-键)
- [附录 C：关键调参速查表](#附录-c关键调参速查表)

---

## 1. 项目概览

**小兔拔萝卜（Bunny Radish Pop）** 是一个纯前端 3D 休闲游戏：玩家扮演小白兔，在限时内从菜园里拔成熟萝卜得分，同时抵御鼹鼠小偷、收集道具、堵塞鼹鼠洞。

### 核心特征

| 特征 | 说明 |
| --- | --- |
| 零外部资源 | 所有 3D 模型用 Three.js 几何体程序化拼装；所有音效/BGM 用 WebAudio 实时合成；所有 2D 图标用 canvas 矢量绘制。**仓库中没有任何图片/音频素材文件** |
| 单文件产物 | esbuild 打包为单个 ESM bundle（`dist/bundle.js`），`dist/` 可直接静态部署 |
| 赛璐璐卡通风 | `MeshToonMaterial` 分色光照 + 反向壳描边 + 高饱和调色板 + 漫画贴纸 UI |
| 多人 | 单人 / 协作 / 对战，人数 2-4；键盘四人键区、手柄按角色分配表各控一名玩家（支持 Joy-Con 单只横持；游戏内移动只认摇杆，方向键/ABXY 与肩键触发拔取；自动开拔选项）、移动端虚拟摇杆（仅 P1） |
| 自动化测试 | puppeteer-core + 本地 Chrome 无头浏览器做全玩法断言与截图回归 |

### 技术栈

| 层面 | 技术 |
| --- | --- |
| 渲染 | Three.js（`^0.187.0`），WebGLRenderer + PCFSoft 阴影 + ACESFilmic 色调映射 |
| 打包 | esbuild（`^0.28.2`），`--bundle --format=esm --minify` |
| 音频 | WebAudio API（振荡器 + 噪声缓冲合成） |
| UI | 原生 DOM + CSS（无框架），HUD/菜单为 HTML 覆盖层 |
| 测试 | puppeteer-core（`^26.0.0`）驱动本地 Chrome |
| 部署 | GitHub Pages（GitHub Actions，push `main` 自动发布） |

### 玩法摘要

- **拔萝卜**：靠近头顶有 `!` 标记的成熟萝卜触发拔取，两种模式——快速连点（mash，基础均速 + 连按加速）或长按蓄力（hold，松手回落）。
- **作物**：红萝卜 10 分 / 紫萝卜 20 / 金萝卜 50 / 萝卜王 100 / 胡萝卜 30 / 卷心菜 25，越稀有越难拔。
- **连击**：5 秒窗口内连续拔取，倍率最高 ×3；化肥道具再 ×2。
- **鼹鼠小偷**：AI 加权选目标、出洞预告、偷取进度条、顶赃逃跑；可被玩家碰触吓跑；带赃被截停则赃物掉地可拾回。
- **塞子**：捡塞子堵鼹鼠洞（携带者制），场上始终保留 ≥2 个未塞洞。
- **道具**：水滴/化肥/时钟即拾即用；铁锹/跳跳鞋/磁铁/沙漏/保护伞进装备格（每玩家 2 槽）。
- **时间经济**：时钟 +8s 不设上限；拔萝卜按品种回时 1~5s，残局回时倍率最高 ×2.5；15s/8s 阈值保底刷时钟。
- **难度**：简单 120s / 普通 90s / 困难 60s，影响生长速度、鼹鼠数量与出没频率、拔取难度、偷取扣分、评级线。

---

## 2. 运行方式

### 2.1 环境要求

- **Node.js**（CI 使用 20.x；本地无强制版本，需支持 ES Module 与 `fetch` 时代的现代 Node）
- **npm**（`package-lock.json` 已提交，CI 用 `npm ci`）
- **本地 Chrome**（仅测试需要）：`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`（测试脚本硬编码此路径，见 [test/smoke.mjs](test/smoke.mjs)）
- 构建脚本使用 `sed`/`cp`（POSIX 命令），Windows 需 Git Bash / WSL

### 2.2 常用命令

```bash
npm install        # 安装依赖（three / esbuild / puppeteer-core）

npm run build      # esbuild 打包 → dist/（bundle.js + 注入后的 index.html + style.css + manifest.webmanifest + icon.svg）
npm run dev        # esbuild --watch 开发模式（只重打包 JS，不更新 dist/index.html）
npm run serve      # python3 -m http.server 8788 --directory dist
npm test           # = node test/smoke.mjs 全量玩法断言

python3 -m http.server 8788 --directory dist   # 等价的手动本地服务（服务挂了用 nohup 重启）
```

### 2.3 本地运行流程

1. `npm run build`（或 `npm run dev` 挂 watch）
2. `python3 -m http.server 8788 --directory dist`
3. 浏览器打开 `http://localhost:8788/`
4. 根目录的 [index.html](index.html) 引用的是 `./dist/bundle.js`，**直接双击打开根 index.html 配合 dev 模式也可运行**（但建议走 dist 静态服务，与线上一致）

### 2.4 回归测试

```bash
# 前置：本地 8788 服务在跑 dist/
node test/smoke.mjs       # 主力回归：全玩法断言 ①-㉗（必须全绿）
node test/mobile.mjs      # 移动端摇杆可见可拖、页面不滚动
node test/limbs.mjs       # 四肢造型回归（4 张截图留档）
node test/styles.mjs      # 5 版兔子形象截图
node test/menu-style.mjs  # 菜单形象切换 UI 截图
```

测试通过 `window.__GAME__` 调试钩子直接操作游戏内部状态（见[附录 A](#附录-a调试钩子-windowgame)），不依赖 UI 点击路径的地方会强制设置萝卜状态（开局萝卜全是 `growing`，测试用成熟萝卜必须自己 `state='ripe'; growth=1`）。

### 2.5 部署

推送 `main` 分支即触发 GitHub Actions 自动构建并发布到 GitHub Pages（见 [.github/workflows/deploy.yml](.github/workflows/deploy.yml)）。`dist/` 是纯静态产物，任何静态服务器/CDN 均可部署。

---

## 3. 整体架构

### 3.1 分层架构

项目是**单层扁平的模块化合并**：无类继承体系、无实体组件系统，全部是工厂函数 + 闭包对象。逻辑分层如下：

```mermaid
graph TD
    subgraph 入口与编排层
        MAIN["src/main.js<br/>主循环 · 状态机 · 输入 · 拔取判定<br/>玩家系统 · 塞子 · HUD · 菜单接线"]
    end
    subgraph 玩法系统层
        MOLE["src/mole.js<br/>鼹鼠 AI 与地洞管理"]
        RADISH["src/radish.js<br/>作物品种与生长状态机"]
        PICKUPS["src/pickups.js<br/>道具刷新池与图标"]
        CORK["塞子系统<br/>（内联于 main.js）"]
    end
    subgraph 渲染表现层
        WORLD["src/world.js<br/>场景：天空/灯光/菜地/装饰"]
        BUNNY["src/bunny.js<br/>兔子建模与动画"]
        MINIMAP["src/minimap.js<br/>小雷达 canvas"]
        FX["src/fx.js<br/>粒子池"]
    end
    subgraph 基础设施层
        THEME["src/theme.js<br/>调色板/Toon材质/描边/贴图工厂"]
        AUDIO["src/audio.js<br/>WebAudio 合成引擎"]
        THREE["three.js（npm 依赖）"]
    end
    subgraph UI层-非模块
        HTML["index.html<br/>HUD/菜单/结算 DOM"]
        CSS["style.css<br/>漫画贴纸风样式"]
    end

    MAIN --> MOLE & RADISH & PICKUPS & CORK
    MAIN --> WORLD & BUNNY & MINIMAP & FX
    MAIN --> THEME & AUDIO
    MINIMAP --> WORLD
    WORLD --> THEME
    BUNNY --> THEME
    RADISH --> THEME
    MOLE --> THEME
    FX --> THEME
    THEME --> THREE
    MAIN -.渲染.-> HTML
    HTML -.样式.-> CSS
```

要点：

- **main.js 是唯一编排者**：它持有所有系统实例，每帧按固定顺序驱动（见 3.2）。其他模块互不 import（唯一例外：minimap → world 借用 `FIELD` 边界常量），系统间通信全部通过 main.js 回调/参数传递。
- **塞子系统内联在 main.js**（约 L55-L186），因为它深度耦合玩家位置与 HUD，未独立成文件。
- **UI 是 DOM 覆盖层**：canvas 只负责 3D 场景，分数/进度条/飘字/菜单都是 HTML 元素，由 main.js 直接操作（`dom` 引用表）。

### 3.2 主循环与每帧数据流

入口 [src/main.js](src/main.js) 底部的 `animate()`（L1361）以 `requestAnimationFrame` 驱动，`dt = min(clock.getDelta(), 0.05)`（大 dt 截断防跳帧穿透）：

```mermaid
flowchart TD
    A[animate 帧开始] --> B{hitstop > 0?}
    B -- 是 --> C[effDt = 0<br/>拔中瞬间冻结 60ms]
    B -- 否 --> D[effDt = dt]
    C & D --> E[world.update 花瓣/云/蝴蝶<br/>fx.update 粒子]
    E --> F{GAME.state == playing?}
    F -- 是 --> G[updatePlaying effDt]
    F -- 否 --> H[跳过玩法更新]
    G & H --> I[players 循环<br/>兔子待机/移动动画]
    I --> J[相机更新<br/>菜单环绕 / 跟随玩家中点]
    J --> K[震屏 + FOV punch]
    K --> L[renderer.render]
```

`updatePlaying(dt)`（L1138）内部顺序（改动时需留意顺序依赖）：

1. **倒计时**：`timeLeft -= dt`；15s/8s 阈值触发保底时钟 `rescueClock()`；≤0 则 `gameOver()` 并返回
2. **化肥 buff** 倒计时（`GAME.fertTimer`，全局共享）
3. **连击窗口**：每玩家 `comboTimer` 衰减归零
4. **每玩家循环**：读输入 → 移动（含跳跳鞋加速、FIELD 钳制、旋转跳）→ `resolveCollisions` 防穿模 → 装备格倒计时 → **拔取进度推进**（mash/hold 两分支）→ 磁铁吸附
5. **萝卜**：`rad.update` 生长/摇晃；`updateDrops` 掉地赃萝卜物理与拾取；`regrowQueue` 被偷重长；被拔萝卜 `regrowTimer` 重长
6. **拔起飞行动画** `flyAnimations`（飞起-放大-缩小-消失，0.85s）
7. **鼹鼠**：`moleTimer` 常规刷新（需成熟萝卜 ≥2）+ `raidTimer` 鼠袭事件（非简单难度，22-32s，成熟 ≥3 连出 2 只）→ `moles.update`（沙漏生效时传入 `dt*0.5`）→ `checkMoleCollision` 玩家碰触吓跑 → `minimap.update`
8. **道具**：`pickups.update`（刷新/漂浮/消失）→ **按玩家各自循环做直判收集**（半径 1.0）
9. **塞子**：`updateCork`（刷新/拾取/塞洞/推出不变量）

### 3.3 核心状态机

#### 游戏状态（`GAME.state`，main.js）

```mermaid
stateDiagram-v2
    [*] --> menu
    menu --> playing: startGame()
    playing --> paused: P / Esc / 暂停按钮
    paused --> playing: togglePause()
    playing --> over: timeLeft ≤ 0 → gameOver()
    over --> playing: 再来一局 startGame()
    over --> menu: backToMenu()
    paused --> menu: backToMenu()
```

#### 萝卜状态（`rad.data.state`，[radish.js](src/radish.js) + main.js 协作）

```mermaid
stateDiagram-v2
    [*] --> growing: createRadish()（growth 随机 0~0.85 起步）
    growing --> ripe: growth ≥ 1（显示!标记）/ 水滴道具直达
    ripe --> pulling: 玩家 startPull()
    pulling --> ripe: 移动取消 endPull() / 超时或走远 failPull()
    pulling --> pulled: 进度满 succeedPull()
    ripe --> stolen: 鼹鼠拔取完成那一刻
    stolen --> stolen_gone: 鼹鼠带赃回洞
    stolen_gone --> growing: 3s 后 regrowQueue → reset()
    stolen --> dropped: 带赃鼹鼠被玩家截停
    dropped --> pulled: 玩家走近拾起（按直接拔出结算）
    pulled --> growing: 2.5~4.5s 后 regrowTimer → reset()
```

> 关键规则：**鼹鼠只在拔取完成那一刻才把萝卜绑定为赃物（`m.carry`）**；完成前被吓跑则萝卜留地成熟、鼹鼠空手逃（玩家 +5 分）。

#### 鼹鼠状态（`mole.state`，[mole.js](src/mole.js)）

```mermaid
stateDiagram-v2
    [*] --> telegraph: spawnMole()（土丘抖+洞眼脉冲 1.2s 预告）
    telegraph --> emerging: 预告结束，从地下钻出
    emerging --> hunting: pos.y ≥ 0
    hunting --> stealing: 到达目标萝卜（dist < 0.6），显示进度条
    hunting --> fleeing: 3s 内无可偷萝卜
    stealing --> fleeing: 拔取完成 → onEvent('stolen')，顶赃
    stealing --> fleeing: 萝卜被兔子先拔走（不再 ripe），放弃空手逃
    stealing --> scared: 保护伞生效 / 玩家碰触（d < 1.1）
    hunting --> scared: 玩家碰触
    scared --> fleeing: 原地转圈 0.7s；若带赃 → onEvent('recovered') 掉赃
    fleeing --> [*]: 回到地洞下沉消失；带赃 → onEvent('escaped')
```

---

## 4. 目录结构

```
bunny-radish-game/
├── index.html              # 页面骨架：canvas + HUD/菜单/结算 DOM 覆盖层（引用 ./dist/bundle.js）
├── style.css               # 全部 UI 样式（漫画贴纸风：halftone 纸纹、粗描边硬阴影）
├── package.json            # scripts: build/dev/serve/test；deps: three
├── AGENTS.md               # AI agent / 新工程师工作指南（不变量、坑、验收流程）
├── README.md               # 玩家向说明 + 开发部署简介
├── CODE_WIKI.md            # 本文档
├── .github/workflows/
│   └── deploy.yml          # push main → npm ci → build → GitHub Pages 部署
├── manifest.webmanifest    # PWA 清单（display: fullscreen），构建时拷入 dist/
├── icon.svg                # 应用图标（胡萝卜），manifest 与构建产物引用
├── src/
│   ├── main.js             # ★ 主循环/状态机/输入/手柄/全屏/拔取/玩家/塞子/HUD/菜单/配装接线（3038 行，最大文件）
│   ├── world.js            # 场景构建：天空/灯光/草地/菜地/栅栏/云/花/树/篮/蝴蝶/花瓣
│   ├── bunny.js            # 兔子程序化建模：BUNNY_STYLES 5 版风格、换装、配色、四肢动画
│   ├── radish.js           # 作物品种表 + 三种身体造型 + 生长状态机 + 保护伞伞罩
│   ├── mole.js             # 鼹鼠管理器：地洞/出洞/目标AI/偷取/追夺/软碰撞/塞子状态 + 沙漏沉重外观
│   ├── pickups.js          # 道具：8 种 canvas 矢量图标 + 刷新池 + 装备格元数据
│   ├── harvest.js          # 围栏外北侧收获筐 (0,-15)：萝卜入筐堆叠、整筐随数量放大、计数牌
│   ├── costume.js          # 配装系统：头/手持/背/衣 ×5 部件 + 5 预设套装 + 挂载管理
│   ├── minimap.js          # 左上角小雷达（canvas 2D）
│   ├── theme.js            # 卡通材质/描边/调色板/canvas 贴图工厂（全项目视觉基石）
│   ├── fx.js               # sprite 粒子池（泥土/星星/烟团）
│   └── audio.js            # WebAudio 合成音效 + 五声音阶 BGM
├── test/
│   ├── smoke.mjs           # ★ 主力回归：全玩法断言（2389 行）
│   ├── mobile.mjs          # 移动端摇杆/不滚动断言（390×844 触屏视口）
│   ├── limbs.mjs           # 四肢造型回归截图
│   ├── styles.mjs          # 5 版形象截图
│   ├── menu-style.mjs      # 菜单形象切换截图
│   ├── closeups.mjs / drop-shots.mjs / mole-shots.mjs / repro-d.mjs  # 特写/调试辅助脚本
│   └── *.png               # 截图留档（.gitignore 忽略）
└── dist/                   # 构建产物（.gitignore 忽略，CI 现场构建）
    ├── index.html          # 由根 index.html 经 sed 改写脚本路径生成
    ├── bundle.js           # esbuild 单文件 ESM bundle
    ├── style.css           # 拷贝
    ├── manifest.webmanifest # 拷贝
    └── icon.svg            # 拷贝
```

---

## 5. 模块详解

### 5.1 [src/main.js](src/main.js) — 主编排（2781 行）

整个游戏的中枢，按区域组织（行号近似）：

| 区域 | 行号 | 职责 |
| --- | --- | --- |
| 基础 | L13-53 | WebGLRenderer/Scene/Camera 初始化、juice 状态变量（hitstop/shake/fov）、`shake()` |
| 塞子系统 | L55-186 | `cork` 对象、塞子生成/拾取/塞洞/推出不变量 |
| DOM 引用 | L194-213 | `dom` 表集中缓存所有元素 id |
| 游戏状态 | L215-253 | `DIFFICULTIES` 表、`GAME` 对象、18 根萝卜田初始化（6 列 × 3 行） |
| 玩家系统 | L255-302 | `makePlayer`/`resetPlayers`/`playerMid` |
| 输入与手柄 | L340-930 | 键盘事件、`KEYMAPS`、`readMoveDir`；手柄识别/横持旋转/角色分配/连接界面/± 菜单键/任意角色菜单导航（`.gp-focus`） |
| 全屏 | L223-280 | `enterFullscreen`/`exitFullscreen`/`toggleFullscreen`/`refreshFullscreenUI`（Fullscreen API + `navigationUI:'hide'` + PWA manifest） |
| 拔取 | L407-600 | `onPress`/`startPull`/`endPull`/`succeedPull`/`failPull`/回时/保底钟 |
| 软碰撞 | L602-623 | `resolveCollisions`（兔子 vs 萝卜土堆/篮筐） |
| 飘字 | L625-639 | `spawnFloater`（世界坐标 → 屏幕 DOM） |
| 鼹鼠事件 | L641-697 | `handleMoleEvent`/`checkMoleCollision` |
| 道具效果 | L699-749 | `handlePickup` |
| HUD | L751-818 | `updateHud`/`updateSlotHud`/`discardFor`/`setTimeHud` |
| 流程控制 | L820-943 | `startGame`/`gameOver`/`togglePause`/`backToMenu` |
| 菜单接线 | L1277-1448 | 难度/拔取方式/玩家模式/人数按钮、手柄连接入口、暂停/结算流程；宽屏三栏布局。形象&配色已移入配装页（`#outfit-style`/`#outfit-tint`） |
| 触屏 | L1077-1129 | 虚拟摇杆 pointer 事件、「拔!」按钮 |
| 主循环 | L1131-1438 | `updatePlaying`/`animate`/相机 |
| 启动与钩子 | L1440-1467 | 初始化 + `window.__GAME__` 导出 |

#### 关键函数说明

**玩家基础设施**

- `makePlayer(idx)`（L261）：每玩家独立状态对象——`score`/`pulls`（对战分）、`combo`/`comboTimer`/`maxCombo`、`pull`（拔取状态：`{active, radish, progress, timeLeft, holdTime}`）、`pressTimes`（连点节奏滑窗）、`slots[2]`（装备格）、`spin`（高连击旋转跳）、`hintT`（提示节流计时）；装备格倒计时 HUD 每帧按实际剩余时间刷新（文本缓存避免重复写 DOM）。
- `resetPlayers()`：按 `pMode` + `pCount` 重建 `players` 数组（`'1'` → 1 人；`coop`/`vs` → `pCount` 人，2-4），应用各自形象与配色；`bunnyPool` 里非活跃玩家兔子隐藏。
- `playerMid()`（L289）：玩家位置中点，供相机跟随、鼹鼠目标加权、保底钟使用。

**输入**

- `KEYMAPS`：P1 = WASD，P2 = 方向键，P3 = TFGH，P4 = IJKL。单人模式下 WASD 与方向键都归 P1（`readMoveDir` 内分支）。
- `HOLD_KEYS`：各玩家拔取键（空格 / Enter+NumpadEnter / R / O），hold 模式按住判定用。
- `readMoveDir(pl)`：键盘方向 + 虚拟摇杆（仅 P1）+ 手柄三源叠加。
- 手柄系统（每帧 `refreshGamepads()`）：`classifyGamepad(gp)` 按 `id` 识别 Joy-Con（`057e:2006` L / `057e:2007` R，单只横持）、Switch Pro（`057e:2009`）、通用手柄与 macOS 合并款 `joycon-pair`（Chrome `Joy-Con L+R` / 产品号 `200e`、`Joy-Con Pair`、`Joy-Con (L/R)`、combined；与独立 Joy-Con 并存时自动过滤并记入 `gpIgnoredPairs`；仅存在合并款时由 `makeSplitJoycon()` 虚拟拆成左右两只独立 `kind:'joycon'`——按单只 Joy-Con 横持映射：左半占左摇杆 axes0,1（`axesRot:'L'`，x=原Y,y=-原X）+ 方向键 12-15（物理上/下/左/右→屏幕左/右/下/上）+ 肩键 4/6/18/19 + 丢弃 10、菜单 8；右半占右摇杆 axes2,3（`axesRot:'R'`，x=-原Y,y=原X）+ ABXY 0-3（物理下/右/左/上→屏幕左/下/上/右）+ 肩键 5/7/20/21 + 丢弃 11、菜单 9，合成槽位 `base*10+1/2`，`gp` 为每帧重建视图、`rawGp` 保留原对象，实现两只 Joy-Con 各控一名角色并可再与 Pro 同时使用）；`profileFor(info, gp)` 按 `gp.mapping` 决定摇杆处理：Chrome 对 Switch 手柄为 `mapping:'standard'`，单只 Joy-Con 已被浏览器重映射为横持标准布局（L: x=原Y,y=-原X；R: x=-原Y,y=原X），此时 `axesRot:'none'` 不再二次旋转，标准映射单只 Joy-Con 的 0-3 菱形按钮经 `dirMap` 同样用于方向控制（0 下/1 右/2 左/3 上），肩键 `4,5,6,7,8`（SL/SR、ZL/ZR、L/R）用于拔萝卜；仅 `mapping` 为空时由游戏旋转（L: x=ay,z=-ax；R: x=-ay,z=ax），非标准 Joy-Con 拔取键 `0-7,12-15`。Pro/通用/合并款走标准映射：拔取键 `0,1,4,5,6,7`、十字键 12-15、丢弃键 `10,11` 摇杆按下；合并款拆分后的虚拟半柄用 `axesRot:'L'/'R'` + `dirMap` 实现横持，肩键（左 4/6/18/19、右 5/7/20/21）拔取。菜单键 `menuBtns`（标准映射 Joy-Con 仅 9，其余 8/9）。**菜单导航专用 `menuNav`**（`gpMenuDir` 不使用游戏 `dirMap`）：拆分 L `{confirm:[13],back:[12],up:[15],down:[14]}`、拆分 R `{confirm:[3],back:[0],up:[2],down:[1]}`；标准单只 Joy-Con（浏览器已横持重映射的 0-3 索引）`{confirm:[1],back:[2],up:[3],down:[0]}`；`gpMenuConfirmDown`/`gpMenuBackDown` 还会合并 `pullBtns`（肩键确认）与 `dropBtns`（摇杆按下返回）。检测阶段对同一对象去重并处理 `index` 冲突（合成槽位 +100）。手柄按槽位 `gp.index` 分配角色（-1 不控制），分配持久化按**设备身份** `deviceKey = kind:side:id#同id序号` 存到 `bunnyRadishGpAssign`（`{v:2, byId}`，旧版 `{slot: player}` 自动迁移，无手柄时不写回）；每帧由 byId 恢复 → 旧槽位兼容 → 最低空闲自动分配重建 `gpAssign`，实现断开重连 / index 变化 / 刷新后角色稳定。卡片底部 `gpRawText()` 输出 `#index · id · mapping · 按键/轴数 · 摇杆处理/组合拆分` 调试行。**热插拔**：`gamepadconnected/gamepaddisconnected` 立即刷新 + `scheduleGpRescans()` 在 120/450/900/1600ms 延时补扫（兼容 WebKit HID 手柄约 500ms 连接延迟），`focus/visibilitychange` 也补扫；`gpKnownKeys` 检测新增设备，连接界面打开时 `#gp-hotplug-note` 提示新连接并在步骤 2 自动回到步骤 1（保留已确认卡片）；`#gp-diag` 显示浏览器原始槽位占用。
- `readGamepad(pl)`：通过 `gamepadEntryFor(pl.idx)` 读取分配给该玩家的手柄；按 profile 旋转摇杆（死区 0.25），合并 `prof.dpad`（12-15）与 `prof.dirMap`（横持方向按钮）到移动向量，边沿触发拔取 `onPress` 并记录 `pullNow` 供 hold 模式，边沿触发丢弃。边沿状态存 `gpState`（4 份）；`gpMenuDir` 同样支持菜单导航；`pollGpMenuNav` 遍历所有已连接手柄，任意角色均可移动焦点/确认/返回，暂停后任意手柄再次按 ± 恢复继续。
- **菜单键 ±**（buttons `8`/`9`）：`pollGpMenuButtons()` 逐手柄边沿检测 → `onGamepadMenuButton()`：连接界面步骤 2 → 回步骤 1，步骤 1 → 关闭；`playing`/`paused` 调 `togglePause()`；`over` 调 `backToMenu()`。
- **手柄连接界面**（`#screen-gamepad`，Switch 风格两步）：`gpStep=1` 先确认每只已连接的手柄——`renderGpConfirmList()` 渲染 `#gp-confirm-list` 卡片（含 `.gp-raw` 调试行、`#gp-hotplug-note` 新连接提示、`#gp-merge-note` 合并款忽略提示与 `#gp-diag` 原始槽位诊断），`refreshGamepads()` 每帧用 `gpHasInput()` 检测各手柄任意键/摇杆（不含 ±）并写入 `gpConfirmed[slot|id]`，也可点击卡片调用 `confirmGpSlot()`；全部确认后 `#btn-gp-next` 才启用并自动聚焦。`gpStep=2` 分配角色——`renderGpList()` 渲染每只手柄卡片（名称/类型徽章/角色分配按钮/实时输入/调试行），`setGpAssign()` 分配或与已占用角色互换并同步 `gpAssignById`，`resetGpAssign()` 清空槽位与设备身份分配后重分；`updateGpPlan()` 实时预览角色分配与人数/模式变化；`#btn-gp-done` 调 `applyGpSetup()`：仅在主菜单且分配了 P2 及以上角色时自动上调 `pCount`（只增不减）并将「单人」切为 `coop`（因此 2 Joy-Con + 1 Pro 确认完成后自动进入 3 人协作）。`updateGpLive()` 每帧高亮有输入的手柄；`updateGpSummary()` 更新主菜单摘要与数量徽章（单人选模式且多手柄已分配时提示点手柄连接自动设多人）。主菜单左栏 `#btn-gp-menu` 与暂停界面 `#btn-gp-pause` 均可打开，每次打开重置 `gpConfirmed` 从步骤 1 开始。左右 Joy-Con 各自独立成卡，均可分配 P1-P4（含 P3）。
- **P1 手柄菜单导航**（`pollGpMenuNav(dt)`）：非 `playing` 状态时取 P1 分配的手柄（否则第一只连接的手柄）控制当前可见 screen（连接界面/暂停/结算/主菜单）。`ensureGpFocus` 套用默认焦点（步骤 1：未全确认聚焦「重新检测」，全确认后「下一步」；其他界面：开始/继续/完成/重来）；`gpMenuDir` 读摇杆（Joy-Con 横持按 L/R 旋转）或十字键方向，`moveGpFocus` 按屏幕空间方向找最近可聚焦按钮；`setGpFocus` 切换 `.gp-focus` 蓝框并滚动入视口；拔取键边沿 → `activateGpFocus()` 点击当前按钮（步骤 1 不触发按钮，仅更新边沿状态）；摇杆按下（10/11）→ `onGpBackNav()`（步骤 2 回步骤 1 / 步骤 1 用于确认手柄不返回 / 暂停继续 / 结算回主菜单）。步骤 1 全部确认后由 `gpNextArmed` 等待确认键松开，下一次按 P1 手柄确认键才进入步骤 2，避免确认最后一只手柄的按键直接跳过。`renderGpList()` 重建后按 `data-slot`/`data-player` 恢复焦点。`primeGpInputs()` 在 `startGame`/恢复游戏时把当前按住的手柄键记为已按下，避免确认键残留触发拔取/丢弃。
- 键盘：`Space` → P1 `onPress`；`Enter/NumpadEnter` → 多人时 P2；`KeyR` → P3、`KeyO` → P4（人数够才生效）；`KeyX`/`ShiftRight`/`Numpad0`/`KeyV`/`Semicolon` → 对应玩家丢弃；`KeyP/Escape` → 暂停（连接界面打开时先关闭界面）。失焦/切后台清空按键防卡键；按钮点击后 `blur()` 防空格误触。

**拔取链路**

- `onPress(idx)`（L407）：拔取中 → mash 模式记录 `pressTimes`（1 秒滑窗）；未拔取 → `findNearRipeRadish`（半径 1.8 内最近成熟萝卜）→ `startPull`。
- `startPull(pl, rad)`（L445）：设定 `holdTime = max(1.2, presses×0.18) × pressMult × pullTimeMult`（品种拔取时长）与 `timeLeft = (4 + presses×0.28) × pullTimeMult ×（hold?1.4:1）`（放弃时限）；萝卜转 `pulling`；兔子面向萝卜、显示对应玩家的进度条 UI。
- 主循环内进度推进（`updatePlaying` 每玩家循环）：
  - **hold**：按住（空格/Enter/触屏/手柄 `pullNow` / 自动开拔 `autoPull && pl.autoPull`）→ `progress += dt/holdTime × 铁锹倍率`；松手 → `progress -= dt×0.35` 回落。
  - **mash**：基础均速 + 连按加速 `boost = clamp((连点次数-3)/9, 0, 1)`（3 次/秒起加，12 次/秒封顶 +100%）。
  - 失败条件：玩家走远（>2.6）或 `timeLeft ≤ 0` → `failPull`（萝卜回 ripe、连击清零、震屏）；拔取中按移动键 → `endPull` 立即取消（自动开拔中朝萝卜方向推方向经 `autoKeep` 保持并停下）。
- **自动开拔选项**：主菜单 `#autopull-row` 的 `.autopull-btn[data-auto]` 切换，`autoPull` 持久化 `bunnyRadishAutoPull`（默认关）。每帧 `findAutoPullRadish` 检测（`AUTO_PULL_RANGE=1.5`、面向点积≥0.45；移动中要求方向朝萝卜≥0.35），命中且 `autoCd<=0` → `pl.autoPull=true` + `startPull`；`endPull` 清标记并对自动拔取设 `autoCd=0.6`；进度条标签显示「✨ 自动开拔中…」。
- `succeedPull(rad, pl)`（L524）：连击 +1（窗口 5s）→ 计分 `gained = round(score × comboMult × fertMult)`，`comboMult = 1 + min(combo-1, 4)×0.5`（最高 ×3）；**对战模式只加 `pl.score`，协作/单人加 `GAME.score`**；回时 `pullTimeBonus`；触发飞行动画、粒子、hit-stop 0.06s、FOV punch、高连击旋转跳。
- `failPull(pl)`（L585）：萝卜恢复 `ripe`（growth=1）、连击清零、失败音效 + 震屏 + 飘字。

**时间经济**

- `urgency()`（L572）= `clamp((25 - timeLeft)/25, 0, 1)`；`pullTimeBonus(type)`（L573）= `type.time × (1 + urgency×1.5)`——残局回时最高 ×2.5。
- `rescueClock()`（L576）：跨过 15s/8s 阈值时在 P1 身旁强制刷一个时钟道具并飘字提示。

**鼹鼠事件对接**

- `handleMoleEvent(kind, carryData, mole)`（L642）：
  - `stolen`：扣分（对战扣最近玩家，协作/单人扣共享分并清双方连击）+ 震屏 + 红星粒子。
  - `recovered`：带赃鼹鼠被截停 → `dropRadishOnGround` 赃萝卜掉地。
  - `escaped`：带赃回洞 → `regrowQueue` 3 秒后原地重长，植物隐藏。
- `checkMoleCollision()`（L676）：每玩家每帧检查与鼹鼠距离 <1.1 → `scareMole`；空手逃跑的鼹鼠不追（跳过）；吓跑空手鼹鼠 +5 分；截停带赃鼹鼠标记 `recover`（0.7s 后掉赃）。
- `updateDrops`（L498）：掉地赃萝卜受重力（g=12）落地弹跳一次；任一玩家走近（<0.9）→ 按 `succeedPull` 直接拔出结算。

**塞子系统**（L55-186，`cork` 对象）

- `cork = { carrier: -1, ground: null, spawnT: 3, flying: [] }`——**携带者制**：多人谁近谁拿、谁拿谁塞。
- `updateCork(dt, t)`：飞行中塞子动画（0.7s 抛物线）；地上塞子浮动 + 最近玩家 <1.0 拾起（HUD 显示携带者）；无塞子时 8-14s 刷新一个；携带者靠近未塞洞 <1.1 → `plugBurrow`。
- `plugBurrow(i)`（L83）：塞住地洞 + 塞子网格 + 飘字；随后检查**不变量：open 洞 <2 时 `pushOutPlug()` 随机顶掉一个塞子**（塞子 flying 落地可再捡）。

**流程控制**

- `startGame()`（L821）：重置 `GAME`/玩家/鼹鼠/道具/塞子/粒子/飘字动画/萝卜；应用难度（`TUNING.growMult`、`moles.setMax`、`moles.setPullTimeMult`）；显示 HUD 与触屏控制。
- `gameOver()`（L869）：仅单人模式记录最佳分；结算界面分数 count-up（800ms 缓动）、三星逐个点亮（阈值 `DIFF.ranks[1..3]`）、称号按 `ranks` 四档、对战显示胜者/平局。
- `togglePause()`/`backToMenu()`：状态切换 + BGM 停启 + 界面显隐。

**菜单接线**：玩家模式（1/coop/vs）+ 人数（2/3/4，`count-btn`）+ 拔取方式 + 难度 + P1-P4 形象/配色行（`style-rowN`/`tint-rowN`，按 `pCount` 显隐），全部写入 localStorage 并即时预览（换形象时相机推近被改的那只兔 2.2s + 菜单卡片左移让出画面 `style-preview` class）。`refreshPUI` 控制 `count-box` 与 `psetupN` 显隐。另有手柄连接入口 `#btn-gp-menu`（主菜单左栏规则下方）+ 摘要 `#gp-summary`/数量徽章，以及 `#screen-gamepad` 手柄连接界面（见输入节）。

**相机**（animate 内）

- 菜单：绕场慢速环绕（半径 16、高 9、角速度 0.15）；换形象预览时推近被改形象的那只兔特写（`previewBunny`）。
- 游戏中（**等权重运镜**）：取所有玩家位置的包围盒，中心 = 盒中心（每个角色贡献相同）；由视锥估算所需视距 `k = clamp(max(halfW/tanH, halfD/(tanV×0.9))×1.1 / base, 1, 3.2)` 自适应拉远，保证人人都在画面内；任一玩家拔取时切换更近的 `camOffsetPull`。雷达与装备格 top 在 `updateHud` 里按分数面板高度动态下移，避免遮挡。
- 测试钩子 `window.__FREEZE_CAM__ = true` 可冻结相机供截图脚本用。

### 5.2 [src/bunny.js](src/bunny.js) — 兔子建模（314 行）

程序化拼装一只赛璐璐风小白兔，支持 5 版造型热切换与 2P 配色。

- **`BUNNY_STYLES`**（导出）：风格表——`classic`（经典）/ `chibi`（Q版大头）/ `overall`（背带裤）/ `ribbon`（蝴蝶结，默认）/ `scarf`（围巾）。每版定义头身比（`head`/`body`）、五官系数（`eye`/`cheek`）、服装（`costume`）。
- **`createBunny(initStyle)`**（导出）：返回 `{ group, animate, faceDirection, state, setStyle, setTint, styleKey, tint }`。
  - 内部 `build(styleKey)`：重建整个 rig——球体身体 + 头组（头/耳/眼/腮红/鼻/牙/胡须，整组按 `head` 缩放并做高度补偿）+ 尾巴 + 四肢 + 服装配件。四肢为真兔结构：直臂胶囊（圆头即前爪，待机前下方垂放）+ 后腿长脚掌。
  - **换装策略**：外层 `group` 恒定，`setStyle()` 只换内部 `rig`，因此位置/旋转状态不丢。
  - `setTint(hex)`：染白主材质颜色（2P 区分用），`setStyle` 后自动重应用。
  - `animate(dt, moving, speed01)`：跳跃起伏（移动时高频弹跳）、落地耳朵鞭打（`earKick`）、随机眨眼、后腿绕髋蹬踏、尾巴摆动、身体 squash & stretch、耳朵摇摆、拔取前倾（`pullLean` 缓动 + 身体抖动 + 手臂前伸揪住）、受击摇晃（`stunned`）。
  - `faceDirection(dirX, dirZ)`：朝向角度最短插值（系数 0.25）。

### 5.3 [src/radish.js](src/radish.js) — 作物系统（270 行）

- **`RADISH_TYPES`**（导出）：6 品种表，字段含 `name/crop/body(色)/score/presses(拔取难度)/growTime/scale/weight(刷新权重)/time(回时秒数)`。权重合计 105：红 45 / 紫 20 / 胡萝卜 12 / 卷心菜 12 / 金 10 / 王 6。
- **`TUNING = { growMult: 1 }`**（导出）：全局生长倍率，由难度在 `startGame` 时写入。
- **`createRadish(x, z)`**（导出）：返回 `{ data, update, reset, mesh }`。
  - `pickType()` 按权重随机品种；`data.growMult = 0.65 + rand×0.7` 个体生长速度差异（成熟不再齐刷刷）。
  - 三种身体造型按 `crop` 分派：`buildRadishBody`（球身 + **顶点色渐变**上品种色下奶白 + 根纹环）、`buildCarrotBody`（圆锥）、`buildCabbageBody`(球 + 包叶)；共用 `addLeaves` 叶子组（茎 + 压扁叶片 + 叶芽）。
  - 土堆圆丘 + 成熟 `!` 标记 sprite（canvas 绘制）。
  - `update(dt, t)`：`pulled/stolen/stolen-gone/dropped` 状态直接跳过（视觉由 main 接管）；`growing` → growth 累加 `dt / (growTime × TUNING.growMult × 个体倍率)`；`ripe` → 自发光脉冲 + 摇摆 + 标记浮动；`pulling` → 高频抖动。
  - `reset()`：回到 growing、growth 清零、个体倍率重随、位置归位。

### 5.4 [src/mole.js](src/mole.js) — 鼹鼠 AI（385 行）

**`createMoleManager(scene)`**（导出）：返回 `{ update, spawnMole, scareMole, clear, setMax, setPullTimeMult, moles, burrows, setPlugged, isPlugged, openBurrowCount, pluggedCount }`。

- **地洞**：6 个固定点位 `[-11,-8] [11,-8] [-11,8] [11,8] [0,-9] [0,9]`，每个 = 土丘 + 黑色洞眼；`pluggedFlags` 数组记录塞住状态（塞子系统读写）。
- **`spawnMole(radishes, playerPos)`**：从「未塞且无鼹鼠占用」的洞选位——**60% 偏向离玩家最近的洞**（威胁发生在行动区），40% 均匀随机；受 `maxMoles` 上限约束。
- **`update(dt, t, radishes, onEvent, camera, playerPos, shieldFn)`**：每帧状态机推进（见 3.3 状态图）。
  - **目标 AI**（hunting）：`w = 0.5×价值(score/50) + 0.25×玩家邻近度 + 0.25×随机`，排除已被其他鼹鼠锁定的萝卜（防双鼹鼠同偷一根）。
  - **偷取时长**：`max(1.2, presses×0.18) × pullTimeMult × MOLE_SLOW(1.8)`——与兔子拔取公式同源但整体放慢，给玩家反应窗口；进度条是面向相机的 3D 条（`buildBar`）。
  - **软碰撞**（防穿模核心）：`avoidVec`（L126）对 1.6u 内作物计算**切向**排斥力——近场推（dist<1.0 越近越强）+ **预测推**（航向 1.6u 内将扫到作物时提前侧绕）+ **侧向承诺**（cross 死区内沿用持久 `avoidSide`，避免正面冲头时侧向逐帧翻转自我抵消）；`moveWithAvoid`（L157）把大 dt 拆成 **≤0.05s 子步**积分，保证低帧率下侧绕累积生效。
  - **回洞选位** `pickFreeBurrow`：避开被塞住/被其他鼹鼠占用或选中的洞（玩家中途塞洞也会在下帧改道）。
  - 逃跑速度 ×1.6；顶赃时萝卜吸附在鼹鼠头顶（`carry.group.position` 跟随）。
  - 红「!」目标标记：锁定中的成熟萝卜头顶 sprite（`makeMarker`）。
- **`scareMole(mole)`**：置 `scared` 并清进度条；已在 scared 则返回 false。
- 常量：`MOLE_SLOW = 1.8`；鼹鼠基础速度 `2.2 + rand×0.8`。

### 5.5 [src/pickups.js](src/pickups.js) — 道具系统（443 行）

- **导出**：`EQUIP_KINDS = ['shovel','shoes','magnet','hourglass','umbrella']`（进装备格的 5 种）、`ITEM_META`（名称/单字图标/持续秒数/描述：铁锹 10s 拔取 ×1.7，其余 8s）、`createPickupManager(scene)`。
- **图标**：8 个 `draw*` canvas 矢量函数（水滴/化肥袋/闹钟/铁锹/运动鞋/磁铁/沙漏/保护伞），漫画粗描边风，128px 烘焙缓存（`_texCache`）。**新增道具必须走这套 canvas 画法，不引入位图**。
- **`createPickupManager`** 返回 `{ update, checkCollision, collect, clear, spawn, list }`：
  - `spawn(forceKind?, x?, z?)`：刷新池 `['water','water','fert','fert','clock','clock','shovel','shoes','magnet','hourglass','umbrella']`（水滴/化肥/时钟权重加倍）；`configure({expire,cap,boost})` 持续模式 `boost` 追加 shovel/shoes/magnet 各两件加权多刷。
  - `update(dt, t, onCollect)`：同屏最多 cap 个、5-10s 刷一个、寿命 12s（持续模式 Infinity）、剩余 <3s 闪烁；**场上无道具时 `spawnTimer` 钳到 ≤3s** 保证不长时间空场；上下漂浮 + 地面光环脉动。持续模式装备时长 ×2 在 main.js `handlePickup` 里乘。
  - ⚠️ **`checkCollision`/`near` 标志是遗留设计**：`near` 是每道具一个共享布尔，多人各自调用会互相覆盖（历史 bug，已修）。**现行收集判定在 main.js 按玩家循环直判距离**，主循环调用 `pickups.update(dt, t, null)` 且不设 `near`。新增"按玩家判定"的逻辑不要复用共享标志位。

### 5.6 [src/world.js](src/world.js) — 场景构建（398 行）

- **导出**：`FIELD = { minX:-13, maxX:13, minZ:-10, maxZ:10 }`（菜园边界，移动钳制与小地图共用）、`BASKET_POS = (12, 0, 8.6)`（兔篮，拔起的萝卜视觉飞向此处、参与碰撞）、`buildWorld(scene)` 返回 `{ update }`。
- `buildWorld` 一次性构建：渐变天空 + 雾、半球光 + 平行光（2048 阴影贴图）、噪点纹理草地（r=60 圆盘）与泥土种植区（28×22）、5 条田垄、白色栅栏（`addFenceRun` 沿四边，FX=15.5/FZ=12.5）、7 朵漂移云（只在 z<-20 天空带，不挡菜地）、60 朵边界小花、漫画太阳 sprite + 光晕、7 棵树、木牌「🥕 萝卜园」、兔篮（含露出的萝卜头）、InstancedMesh 草簇 ×240 + 碎石 ×40、60 片飘落花瓣（Points）、5 只蝴蝶。
- `makeNoiseTexture`：canvas 噪点纹理工厂，避免纯色塑料感。
- `update(dt, t)`：花瓣飘落循环、云漂移、蝴蝶正弦巡游 + 扇翅。

### 5.7 [src/theme.js](src/theme.js) — 视觉基石（174 行）

全项目美术风格统一入口，**所有新角色/道具必须经这里**：

- **`THEME`**：统一高饱和调色板（萝卜橙/叶绿/土棕/粉白/天蓝/描边深棕等）。
- **`ENABLE_OUTLINES`**：描边总开关，低端设备置 `false` 可省约一半角色 draw call。
- **`toonGradient(steps=4)`**：懒加载单例 `DataTexture`（4 阶灰度），Toon 分色光照的核心。
- **`toonMat(color, opts)`**：`MeshToonMaterial` + 共享 gradientMap。
- **`addOutline(mesh, width, color)`**：**反向壳描边**——同几何体子网格 + `BackSide` + `onBeforeCompile` 注入 `transformed += normal × width`（法线外扩实现等宽描边）；关掉 raycast、不投影。`outlineAll` 批量版。
- **canvas 贴图工厂**（带缓存）：`puffTex`（烟团）/ `starTex(color)`（星星）/ `dirtTex`（泥土）/ `petalTex`（花瓣）/ `sunTex`（漫画太阳）。

### 5.8 [src/fx.js](src/fx.js) — 粒子（78 行）

- **`createFx(scene, poolSize=80)`**：sprite 对象池，返回 `{ emit, update, clear, count }`。
- `emit(kind, pos, count, opts)`：种类 `dirt`/`star`/`redstar`/`puff`（对应 theme 贴图）；opts 含 `speed/up/life/size/gravity`；每个粒子随机角度/速度/寿命/自旋。
- `update(dt)`：重力积分 + 自旋 + 寿命末期淡出 + 尺寸先缩后放。

### 5.9 [src/audio.js](src/audio.js) — 音频（105 行）

- **`audio`**（导出单例）：`AudioEngine` 实例，无任何音频文件。
- 底层：`tone({freq, dur, type, vol, slide, delay})` 振荡器 + 指数衰减包络；`noise({dur, vol, delay})` 白噪声缓冲 + 低通滤波。主增益 0.5，`setMuted` 切换。
- `ensure()`：懒创建 AudioContext 并 resume（浏览器自动播放策略，首次用户交互时调用）。
- 音效方法：`hop`（移动）、`press`（连点）、`pop`（拔出成功）、`fail`（拔断）、`combo(n)`（连击升调）、`mole`（鼹鼠出没）、`scare`（吓跑）、`powerup`（道具）、`steal`（被偷）、`tick`（计时/确认）、`gameover`、`start`。
- `startBgm()`/`stopBgm()`：210ms 步进的五声音阶旋律 + 低音循环（setInterval 驱动）。

### 5.10 [src/minimap.js](src/minimap.js) — 小雷达（68 行）

- **`createMinimap(canvas)`** → `{ update({ radishes, moles, burrows, plugged, players, player, t }) }`。
- 把 `FIELD` 线性映射到 150×116 canvas（PAD=7）：土地底色 → 地洞方格（灰=已塞/深棕=open）→ 萝卜彩点（按品种体色，成熟点更大）→ 鼹鼠红点（`stealing` 加脉冲圈）→ 玩家点（按 `tint` 配色 + 深描边，1-4 人同画）。
- 解决「鼹鼠离屏看不见」的感知问题；`players` 数组优先，单传 `player` 兼容旧调用。

### 5.11 UI 层：[index.html](index.html) + [style.css](style.css)

- **index.html** 结构：`#game-canvas`（3D）+ `#hud`（分数/最佳/时间/连击/buff/塞子提示 + `#minimap` canvas + 装备格 `#slot-ui` + 静音/暂停按钮）+ 两套拔取进度条 `#pull-ui`/`#pull-ui2`（P1/P2）+ `#floaters` 飘字层 + `#touch-controls`（摇杆区 + 「拔!」按钮）+ 三个全屏界面 `#screen-start`（菜单：玩法说明 + 玩家模式/拔取方式/形象/配色/难度选择）/ `#screen-pause` / `#screen-over`（结算：count-up 分数、三星、称号）+ `#loading`。
- **style.css**：漫画贴纸风——halftone 纸纹卡片、粗描边硬阴影、星形连击徽章、响应式菜单双栏、触屏控件、`.style-preview` 菜单卡片左移让位等。
- 构建时 index.html 的 `./dist/bundle.js` 被 sed 改写为 `./bundle.js` 后拷入 dist。

---

## 6. 关键数据结构与配置

### 6.1 难度表 `DIFFICULTIES`（main.js L217）

| key | 名称 | 时限 | growMult | maxMoles | moleGap(s) | pressMult | pullTimeMult | stealPenalty | ranks（4 档称号线） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| easy | 简单 | 120s | 0.7 | 1 | 8-12 | 0.7 | 1.25 | 20 | 240/150/90/50 |
| normal | 普通 | 90s | 1.0 | 2 | 5-10 | 1.0 | 1.0 | 30 | 320/200/120/65 |
| hard | 困难 | 60s | 1.35 | 3 | 3.5-7 | 1.35 | 0.85 | 40 | 360/240/150/80 |

结算三星阈值取 `ranks[1..3]`；称号按 `ranks[0..3]` 四档匹配。

### 6.2 作物表 `RADISH_TYPES`（radish.js）

| key | 名称 | 分值 | presses | growTime(s) | 刷新权重 | 回时(s) |
| --- | --- | --- | --- | --- | --- | --- |
| red | 红萝卜 | 10 | 8 | 6 | 45 | 1 |
| purple | 紫萝卜 | 20 | 12 | 9 | 20 | 1 |
| gold | 金萝卜 | 50 | 16 | 12 | 10 | 3 |
| king | 萝卜王 | 100 | 24 | 15 | 6 | 5 |
| carrot | 胡萝卜 | 30 | 14 | 10 | 12 | 2 |
| cabbage | 卷心菜 | 25 | 10 | 8 | 12 | 2 |

### 6.3 道具表 `ITEM_META`（pickups.js）

| key | 名称 | 时长 | 效果 | 装备格 |
| --- | --- | --- | --- | --- |
| water | 水滴 | 即拾即用 | 全场未成熟萝卜瞬间成熟 | — |
| fert | 化肥 | 8s | 双倍得分（全局 `GAME.fertTimer`） | — |
| clock | 时钟 | 即拾即用 | +8s，**不设上限** | — |
| shovel | 铁锹 | 10s | 拔取速度 ×1.7 | ✅ |
| shoes | 跳跳鞋 | 8s | 移速 +45% | ✅ |
| magnet | 磁铁 | 8s | 吸走身边 2.5u 内成熟萝卜 | ✅ |
| hourglass | 沙漏 | 8s | 全场鼹鼠 dt×0.5 慢动作 + 「沉重」外观（蹲矮+💦） | ✅ |
| umbrella | 保护伞 | 8s | 鼹鼠偷不动（stealing 即转 scared）+ 全场萝卜加伞罩 | ✅ |

### 6.4 其他常量

- `FIELD` / `BASKET_POS`：world.js（见 5.6）
- `TINT_COLORS = [白, 粉, 奶茶, 灰蓝]`：main.js，多人配色；默认 `tintIdx = [0, 1, 2, 3]`（P1-P4 各一色）
- `KEYMAPS` / `HOLD_KEYS`：main.js（P1 WASD / P2 方向键 / P3 TFGH / P4 IJKL；拔取键 空格/Enter/R/O）
- 手柄按钮：`GP_MENU_BTNS = [8,9]`（± 唤出菜单）；**游戏内移动只认摇杆**（死区 0.25），拔取键按 profile 并经 `mergeDirToPull` 把方向键/十字键并入（Joy-Con `0-8,12-15` / Pro `0,1,4-7` / 通用 `0,1,4-7`）；菜单确认另用 `menuConfirmBtns`（原始肩键集）；丢弃键 `10,11`（摇杆按下）
- 基础数值：玩家速度 6.5、鼹鼠速度 2.2-3.0（逃跑 ×1.6）、`MOLE_SLOW = 1.8`、拔取感应半径 1.8、走远取消 2.6、鼹鼠吓跑半径 1.1、掉赃拾取半径 0.9、道具拾取半径 1.0、塞子拾取 1.0/塞洞 1.1
- 兔子田：6 列 × 3 行 = 18 根，x ∈ [-10,10]、z ∈ [-4,4] 加 ±0.6 抖动

---

## 7. 核心玩法机制与不变量

> 以下是改动前必读的规则，违反会破坏游戏性或已有测试断言。

### 7.1 塞子不变量

**场上未塞洞始终 ≥2**：`plugBurrow` 塞洞后若 `openBurrowCount() < 2` 立即 `pushOutPlug()` 随机顶掉一个塞子（塞子 flying 落地可再捡）。`pushOutPlug` 是维持不变量的唯一出口。

### 7.2 偷取时机规则

- 萝卜只在**鼹鼠拔取完成那一刻**才绑定为赃物（`m.carry = m.target.data`，state → `stolen`）。
- 完成前被吓跑（碰触/保护伞）→ 萝卜留在地里继续成熟，鼹鼠空手逃；玩家吓跑空手鼹鼠 **+5 分**。
- 带赃逃跑被截停 → 0.7s 后赃萝卜**掉在地上**（`recovered` 事件 → `dropRadishOnGround`），玩家走过即拾 = 按直接拔出结算（连击/得分/回时/飞篮全走 `succeedPull`）。
- 带赃逃逸成功（`escaped`）→ 原地 3s 后重长（`regrowQueue`）。
- 双鼹鼠不会同偷一根萝卜（目标选择排除他人锁定目标）。
- `stealing` 期间**逐帧检查目标萝卜**：不再 `ripe`（兔子先拔走）→ 鼹鼠立即放弃空手逃，不触发扣分、不扛着已拔走的萝卜回洞。该检查让「兔子拔取」与「鼹鼠偷取」在结构上互斥，反向冲突（鼹鼠偷走兔子正拔的萝卜）也因此不可达。

### 7.3 鼹鼠 ↔ 萝卜软碰撞

切向滑开 + 预测式排斥（前方 1.6u）+ 已承诺侧偏置，子步 ≤0.05s。smoke 测试 ⑪ 断言鼹鼠与萝卜最近距离 ≥0.5（不穿模）。

### 7.4 得分与连击

```
gained = round(品种分 × comboMult × fertMult)
comboMult = 1 + min(combo-1, 4) × 0.5   // 5 连及以上封顶 ×3
fertMult  = fertTimer > 0 ? 2 : 1
```

- 连击窗口 5s（每玩家独立 `comboTimer`），拔断（failPull）或被偷清零。
- 计分归属：`vs` 只加 `pl.score`；`coop`/单人同时加 `GAME.score` 与 `pl.score`。
- 被偷扣分按难度 20/30/40；对战扣**距事发地最近**的玩家，协作/单人扣共享分。

### 7.5 时间经济（橡皮筋）

- 时钟道具 +8s 不设上限；拔萝卜回时 `type.time × (1 + urgency×1.5)`，`urgency = clamp((25-timeLeft)/25, 0, 1)` → 残局最高 ×2.5。
- 跨过 15s/8s 阈值在玩家附近保底刷时钟（`rescue15`/`rescue8` 旗标每局重置）。

### 7.6 鼹鼠威胁节奏

- 常规刷新：`moleTimer` 按难度 `moleGap` 间隔，且需场上成熟萝卜 ≥2 才真刷。
- 鼠袭事件：非简单难度每 22-32s，成熟 ≥3 时连出 2 只并飘「⚠ 鼠袭!」。
- 出洞偏置 60% 最近玩家洞；出洞前 1.2s 土丘抖 + 洞眼脉冲预告；锁定目标头顶红「!」。

### 7.7 多人模式差异（1-4 人）

| 维度 | 单人 `1` | 协作 `coop` | 对战 `vs` |
| --- | --- | --- | --- |
| 人数 | 1 | `pCount`（2-4） | `pCount`（2-4） |
| 分数 | `GAME.score` | 共享 `GAME.score` | 各算各的 `pl.score`，结算比总分（多人并列第一 🤝） |
| 被偷扣分 | 共享分 | 共享分 + 双方连击清零 | 最近玩家分数 + 其连击 |
| 最佳分记录 | ✅ | ❌ | ❌ |
| HUD | 单分 | 单分 | 每人一行分数 + 各自配色点 |
| 塞子 | P1 | **携带者制**：谁近谁拿谁塞 | 同左 |
| 相机 | 跟随 P1 | 等权重包围盒取景 | 同左 |

### 7.8 输入归属

- `KEYMAPS` 每人一块键区：P1 WASD / P2 方向键 / P3 TFGH / P4 IJKL；单人模式方向键归 P1。
- 虚拟摇杆与「拔!」按钮**只接 P1**；手柄按角色分配表各控一名玩家（默认按连接顺序分配 P1-P4，可在手柄连接界面确认/互换）。
- 加按键时先想清楚归属（AGENTS.md 反复强调的坑）。

---

## 8. 依赖关系

### 8.1 第三方依赖

| 包 | 版本 | 用途 | 引入位置 |
| --- | --- | --- | --- |
| `three` | ^0.187.0 | 3D 渲染（运行时唯一依赖） | 全部视觉模块 + main |
| `esbuild` | ^0.28.2 | 打包（devDependency） | `npm run build/dev` |
| `puppeteer-core` | ^26.0.0 | 无头浏览器测试（devDependency） | `test/*.mjs` |

无 UI 框架、无状态管理库、无构建插件链——刻意保持极简。

### 8.2 模块内部依赖图

```mermaid
graph TD
    MAIN["main.js"] --> WORLD["world.js"]
    MAIN --> BUNNY["bunny.js"]
    MAIN --> RADISH["radish.js"]
    MAIN --> MOLE["mole.js"]
    MAIN --> PICKUPS["pickups.js"]
    MAIN --> MINIMAP["minimap.js"]
    MAIN --> FX["fx.js"]
    MAIN --> THEME["theme.js"]
    MAIN --> AUDIO["audio.js"]
    MINIMAP -->|"FIELD 边界"| WORLD
    WORLD --> THEME
    BUNNY --> THEME
    RADISH --> THEME
    MOLE --> THEME
    FX --> THEME
    THREE["three（npm）"]
    MAIN & WORLD & BUNNY & RADISH & MOLE & PICKUPS & FX & THEME --> THREE
    %% audio.js 零依赖，未画出
```

解读：

- **theme.js 是视觉底座**：world/bunny/radish/mole/fx 全部依赖它（材质、描边、贴图）；它只依赖 three。
- **minimap.js 依赖 world.js** 的唯一原因是借用 `FIELD` 边界常量做坐标映射。
- **pickups.js 只依赖 three**（图标是自带 canvas 绘制）；**audio.js 零依赖**。
- 玩法模块（mole/radish/pickups）**不互相依赖**，也不依赖渲染模块——它们只产出数据/网格，交互规则全在 main.js。这使单测可通过 `window.__GAME__` 直接摆弄任意系统。

### 8.3 浏览器 API 依赖

| API | 用途 | 位置 |
| --- | --- | --- |
| WebGL2 | 渲染 | main.js renderer |
| CanvasTexture / 2D canvas | 全部程序化贴图与图标 | theme / pickups / world / radish / mole |
| WebAudio | 音效与 BGM | audio.js |
| Gamepad API | 手柄系统（Joy-Con 单只横持 / Switch Pro / 通用，角色可分配，± 菜单键，任意角色菜单导航） | main.js `refreshGamepads`/`readGamepad`/`pollGpMenuNav` |
| Fullscreen API + PWA manifest | 独立全屏（隐藏浏览器标签栏/地址栏，支持添加到主屏幕全屏） | main.js `enterFullscreen`/`refreshFullscreenUI`；`manifest.webmanifest` |
| Pointer Events + setPointerCapture | 虚拟摇杆 | main.js 触屏区 |
| localStorage | 偏好持久化 | 见附录 B |
| requestAnimationFrame | 主循环 | main.js |

---

## 9. 测试体系

测试全部是 **puppeteer-core 驱动本地 Chrome**（`--no-sandbox --enable-unsafe-swiftshader`，headless `'new'`），加载 `http://127.0.0.1:8788/`，通过 `window.__GAME__` 钩子注入状态；帧间等待用 `sleep()`；断言失败直接 `throw`。

| 脚本 | 视口 | 覆盖内容 |
| --- | --- | --- |
| [test/smoke.mjs](test/smoke.mjs)（约 2230 行，主力） | 1280×800 | ① 加载与初始化 ② 菜单截图 ③ 难度/拔取方式切换 UI ④ 开始游戏 ⑤ 移动位移 ⑥ 防穿模（兔子 vs 土堆）⑦ 强制成熟→连点拔起→得分/粒子 ⑧ 拔起飞行动画 ⑨ 拔取中移动取消 ⑩ 长按蓄力（上涨/回落/蓄满）⑪ 暂停/恢复 ⑫ 结束流程 ⑬ 再来一局 ⑭ 描边网格存在性 ⑮ 鼹鼠全套（钻出/进度条/塞子堵洞与推出不变量/时钟 +8s/密度/小地图/橡皮筋回时/出洞预告/红!标记/保底钟/追夺掉落拾起/顶赃走/回洞避塞/偷取中吓跑留地 +5/先拔竞态（鼹鼠放弃空手逃）/软碰撞 ≥0.5）⑯ 2P/4P（协作对战/配件/装备格满槽拒捡/手柄 P2/塞子 P2 携带/人数与 P3·P4 键区/4 行 HUD/等权重运镜）⑰ 手柄系统（两步连接界面：按任意键逐一确认/角色分配与互换/多 Joy-Con 各控一兔与横持旋转/Pro 手柄识别与操作/+− 唤出关闭暂停菜单）⑱ 左右 Joy-Con 设 P2/P3 独立控制 + P1 手柄菜单导航（移动焦点/确认/返回/开始与继续）+ 独立全屏（manifest/按钮/开始自动全屏/状态 UI）⑲ 2 Joy-Con + Switch Pro 三手柄同连：步骤 1 三键逐一确认 → P1 手柄确认推进步骤 2 → 自动切换 3 人协作 → 三手柄各控 P1/P2/P3 ⑳ Joy-Con Pair 合并款过滤（存在独立 Joy-Con 时忽略 + 提示）与仅有合并款时保留 / 过滤键鼠等非手柄 HID（Wireless Link-KM）/ 原生 200e 与系统标准接口重复上报时只保留一套并提示 / index 重排后按设备身份恢复原角色 / 卡片显示 id·mapping 调试信息 ㉑ Chrome 标准映射（`mapping:'standard'`）下单只 Joy-Con 不二次旋转（axes[1] 直接对应屏幕上下）/ Joy-Con 菜单键只认 9（8 号肩键不暂停）/ 过滤 `Joy-Con L+R` 合并款 / Pro 识别 ㉒ 合并款 `Joy-Con (L/R)` 虚拟拆成左右独立 Joy-Con（分别按键确认 / 默认 P1/P2 / 各自摇杆只移动对应角色；横持摇杆旋转）+ 步骤 2 中途接入 Pro 触发 `gamepadconnected` 热插拔提示并自动回步骤 1（确认保留）→ 自动 3 人协作 → 三手柄分别控制 P1/P2/P3 ㉓ 合并款虚拟拆分横持按钮映射（左 12/13/14/15 与右 0/1/2/3 分别控制屏幕左/右/下/上，肩键 4/5 拔取，方向键不触发拔取）㉔ 自动开拔选项（默认关闭 / 开启写入 `bunnyRadishAutoPull` / 背对不触发 / 正面贴近自动开拔并无需按键完成得分 / 长按模式自动蓄力）㉕ 菜单导航：Joy-Con 方向按钮映射仅游戏中生效；菜单中 L 下/R X 确认、L 上/R B 返回、L 右/R Y 上、L 左/R A 下（拆分款与标准映射单只 Joy-Con R 均验证，并复核游戏中标准 R 的 Y上/A下/B左/X右）㉖ iOS/macOS WebKit/GameController 标准映射（id 无任天堂产品号，A=0/B=1/X=2/Y=3）：拆分 R 与单只 R 游戏中 Y上/A下/B左/X右、菜单 X确认/B返回/Y上/A下。末尾汇总检查全程 `pageerror` |
| [test/mobile.mjs](test/mobile.mjs) | 390×844 触屏 | 摇杆待机可见、可拖动、页面不滚动、小地图可见 |
| [test/limbs.mjs](test/limbs.mjs) | 900×700 | 四肢造型 4 姿态截图（idle/front/pull/top），`__FREEZE_CAM__` 冻结相机 |
| [test/styles.mjs](test/styles.mjs) | 900×700 | 5 版兔子形象逐一截图 |
| [test/menu-style.mjs](test/menu-style.mjs) | 1280×800 | 菜单布局 + 形象切换生效断言 + 相机推近预览截图 |
| test/closeups.mjs / drop-shots.mjs / mole-shots.mjs / repro-d.mjs | — | 特写截图与问题复现辅助脚本（非回归主力） |

**写测试的注意事项**（来自 AGENTS.md 的血泪经验）：

- 变量名别与前面小节重名（曾撞 `posBefore`）。
- 测试要用的成熟萝卜必须自己强制 `state='ripe'; growth=1`（开局全 growing）。
- 手柄 stub `navigator.getGamepads` 注意：默认按数组位置/`index` 自动分配 P1-P4；`[null, pad]` 会把 pad 分给 P1，要 `[pad1, pad2]` 才能映射 P2；测 Joy-Con/Pro 时给对象加 `id`（如 `057e-2006-Joy-Con (L)`）与不同 `index`，并用 `gpDebug.reset()` 清空旧分配。
- 截图 png 已被 `.gitignore` 忽略（`test/*.png`）。

---

## 10. 构建与部署

### 10.1 构建管线

```bash
esbuild src/main.js --bundle --outfile=dist/bundle.js --format=esm --minify
sed 's|./dist/bundle.js|./bundle.js|' index.html > dist/index.html
cp style.css dist/
```

- three 被打进 bundle（无 CDN、无 external），产物自包含。
- `--minify` 默认 ascii 输出：**中文串在 bundle 里变成 `\u88C5` 这类大写 hex 转义**。校验线上 bundle 时要 grep 转义码，别 grep 中文。

### 10.2 CI/CD（.github/workflows/deploy.yml）

```
push main（或手动触发）
  → checkout + setup-node@20（npm 缓存）
  → npm ci && npm run build
  → upload-pages-artifact（path: dist）
  → deploy-pages（github-pages 环境）
```

- `concurrency: group: pages, cancel-in-progress: false`：串行部署不互相取消。
- push 成功即视为发布触发；沙箱到 github.io 的网络可能劣化（curl 超时/残包），线上校验失败先重试，不要误判部署失败。

### 10.3 验收流程（AGENTS.md 约定）

1. `npm run build` → `node test/smoke.mjs` 全绿 → 涉及 UI/移动端再跑 mobile/styles
2. 本地 `python3 -m http.server 8788 --directory dist` 手玩关键路径
3. `git add -A && git commit && git push origin main`（预授权）
4. 回复用户：中文、先结论后细节、附 commit hash

---

## 11. 开发约定与已知坑

### 约定

- **样式统一**：一切新角色/道具走 `theme.js` 的 `toonMat` + `addOutline`；道具图标走 `pickups.js` 的 canvas `DRAW` 函数（漫画粗描边风）；**不引入位图/音频素材**。
- **文案与注释一律中文**；UI 文案中文。
- **新增系统必须同步暴露到 `window.__GAME__`**（测试与手工验证全靠它）。
- **按玩家判定的逻辑不要复用共享标志位**（`pickups` 的 `p.near` 单布尔陷阱，见 5.5）。
- **多人输入归属**：`KEYMAPS` 每人一块键区，单人模式方向键归 P1；摇杆只接 P1；手柄按分配表各控一名玩家（加按键想清楚归属）。
- 手柄/键盘新按键要同时考虑边沿触发（onPress）与按住查询（hold 模式）两条路径。

### 已知坑

| 坑 | 说明 |
| --- | --- |
| esbuild minify 转义 | 中文变 `\uXXXX` 大写 hex，线上校验 grep 转义码 |
| apply_patch hunk | 必须按文件行序排列；上下文从最新读取复制；中文同音字打错整片拒绝；宁可拆小 hunk |
| 大 dt 穿透 | 主循环 dt 截断 0.05；鼹鼠移动另有 ≤0.05 子步积分，绕过会穿模 |
| 双重缩放 | bunny 头/耳几何用基础尺寸，放大统一交 `headGroup.scale`，勿在几何上再乘 |
| 单布尔共享标志 | 多人收集判定曾在 `p.near` 上互相覆盖（已修，勿回退） |
| 手柄 stub | 按数组位置/`index` 自动分配 P1-P4；测 Joy-Con/Pro 时设 `id` 与不同 `index`，并用 `gpDebug.reset()` 清分配 |
| 沙箱网络 | 到 github.io 可能超时/残包，先重试再下结论 |

### 性能开关

- `theme.js` 的 `ENABLE_OUTLINES = false` 关闭全部反向壳描边（约省一半角色 draw call），供低端设备。
- renderer pixelRatio 上限 2；阴影贴图 2048；粒子池 80。

---

## 附录 A：调试钩子 `window.__GAME__`

main.js 文件尾导出，测试与手工验证的唯一入口：

| 成员 | 说明 |
| --- | --- |
| `GAME` | 全局状态对象（state/score/timeLeft/radishCount/maxCombo/best/fertTimer） |
| `radishes` / `moles` / `pickups` | 三大系统实例（radishes 为含 `data` 的数组；moles/pickups 为 manager） |
| `bunny` / `players` | P1 兔子（兼容别名）/ 玩家数组 |
| `onPress(idx)` / `startGame()` / `gameOver()` / `backToMenu()` | 流程驱动 |
| `camera` / `scene` / `THREE` / `fx` | 渲染对象直取 |
| `PULL`（getter） | P1 当前拔取状态 |
| `setPMode(m)` / `setPCount(n)` / `setPullMode(m)` / `setAutoPull(v)` / `getAutoPull()` | 切玩家模式 / 多人人数(2-4) / 拔取方式 / 自动开拔开关与查询 |
| `gpDebug.state()` / `.assign(slot, player)` / `.reset()` / `.open()` / `.close()` | 手柄系统：查询连接、角色分配、确认状态、当前步骤（`step`）、`deviceKey`/`mapping`/`split`/`virtualHalf`/`rawSlot` 与被过滤合并款数（`ignoredPairs`）/ 分配（目标占用则互换）/ 重置分配 / 开关手柄连接界面 |
| `setBunnyStyle(k)` / `getBunnyStyle()` | P1 形象切换/查询 |
| `spawnPickup(k, x, z)` | 强制刷道具 |
| `debugTimeBonus()` / `resetRescue()` | 回时倍率探针 / 重置保底钟旗标 |
| `corkDebug.spawn(x,z)` / `.give()` / `.state()` | 塞子调试：强制刷新（先清自然刷新的）/ 直接给予 P1 / 查询状态 |

另有 `window.__FREEZE_CAM__`（真值时相机由外部控制，截图脚本用）。

## 附录 B：localStorage 键

| 键 | 值域 | 默认 | 说明 |
| --- | --- | --- | --- |
| `bunnyRadishStyle1`~`bunnyRadishStyle4` | classic/chibi/overall/ribbon/scarf | ribbon/scarf/classic/chibi | P1-P4 形象 |
| `bunnyRadishPCount` | 2/3/4 | 2 | 多人人数 |
| `bunnyRadishGpAssign` | JSON `{v:2, byId:{deviceKey: playerIdx}}`（-1 不控制；兼容旧版 `{slot: playerIdx}` 自动迁移） | 自动按连接顺序 | 手柄设备身份 → 角色分配（断开重连 / index 变化仍保持） |
| `bunnyRadishPMode` | 1/coop/vs | 1 | 玩家模式 |
| `bunnyRadishDiff` | easy/normal/hard | normal | 难度 |
| `bunnyRadishPullMode` | mash/hold | mash | 拔取方式 |
| `bunnyRadishAutoPull` | 0/1 | 0 | 正面贴近成熟萝卜自动开拔 |
| `bunnyRadishBest` | 数字 | 0 | 历史最佳（仅单人记录） |

## 附录 C：关键调参速查表

| 参数 | 值 | 位置 |
| --- | --- | --- |
| 玩家速度 | 6.5（跳跳鞋 ×1.45） | main.js `updatePlaying` |
| 鼹鼠速度 | 2.2-3.0，逃跑 ×1.6 | mole.js `spawnMole`/`update` |
| 鼹鼠偷取减速 | ×1.8（`MOLE_SLOW`） | mole.js |
| 拔取时长公式 | `max(1.2, presses×0.18) × pressMult × pullTimeMult` | main.js `startPull` |
| 拔取放弃时限 | `(4 + presses×0.28) × pullTimeMult ×（hold?1.4:1）` | main.js `startPull` |
| 自动开拔 | 距离 ≤1.5、朝向点积 ≥0.45（移动中方向点积 ≥0.35）；冷却 0.6s | main.js `findAutoPullRadish`/`endPull` |
| 连击窗口 / 倍率 | 5s / `1 + min(n-1,4)×0.5` | main.js `succeedPull` |
| 回时橡皮筋 | `type.time × (1 + urgency×1.5)`，urgency 25s 线性 | main.js `pullTimeBonus` |
| 保底钟阈值 | 15s / 8s | main.js `updatePlaying` |
| 鼹鼠刷新 | 难度 `moleGap` 间隔 + 成熟 ≥2；鼠袭 22-32s + 成熟 ≥3 出 2 只 | main.js |
| 塞子刷新 | 8-14s（无人携带时）；open 洞不变量 ≥2 | main.js `updateCork`/`plugBurrow` |
| 道具刷新 | 同屏 ≤4，5-10s 一个，寿命 12s | pickups.js `update` |
| 装备格 | 每玩家 2 槽；满槽拒捡（提示节流 1s） | main.js `handlePickup` |
| 被偷扣分 | 20/30/40（easy/normal/hard） | `DIFFICULTIES` |
| 相机 | offset (0,13.5,10.5)；拔取 (0,9.5,7.5)；菜单环绕 r16 h9 | main.js |
| juice | hit-stop 0.06s；FOV punch +5°/0.18s；dt 截断 0.05 | main.js |

---

*本 Wiki 由源码分析生成；若代码与文档冲突，以代码为准并请同步更新本文档。*