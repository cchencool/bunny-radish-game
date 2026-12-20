# AGENTS.md — 小兔拔萝卜 · 工作指南

面向在本仓库工作的 AI agent / 新工程师。改代码前先读这里，避免踩已知的坑。

## 项目速览

- 纯前端 3D 休闲游戏：Three.js 程序化建模 + WebAudio 合成音效，**无外部美术/音频资源**，esbuild 打包单文件 ESM bundle（`dist/`）。
- git 根 = `bunny-radish-game/`；remote `origin` → GitHub `cchencool/bunny-radish-game`，`main` 分支推送后 GitHub Pages 自动发布（用户用手机经 Pages 验收，**每个被接受的改动都要 push origin main**，用户已预授权推送、无需再问）。
- 用户用中文交流；UI 文案、代码注释一律中文。

## 环境与命令

```bash
npm run build                                  # esbuild --bundle --minify → dist/（含 index.html 注入与 style.css / manifest.webmanifest / icon.svg 拷贝）
npm run dev                                    # watch 模式
python3 -m http.server 8788 --directory dist   # 本地服务；挂了用 nohup 重启
node test/smoke.mjs                            # 全量玩法断言 ①-㉗（主力回归）
node test/mobile.mjs                           # 移动端摇杆/不滚动
node test/limbs.mjs                            # 四肢造型回归（截图留档）
node test/styles.mjs                            # 5 版兔子形象截图
node test/menu-style.mjs                       # 菜单形象/模式 UI 截图
sh tools/deploy-local.sh                       # 本地部署：构建+启动/复用静态服务（:8788，局域网可访问）
```

- 测试用 `puppeteer-core` + 本地 Chrome：`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`，flags `--no-sandbox --enable-unsafe-swiftshader`，headless `'new'`。
- 测试内 `sleep()` 等待帧；断言失败直接 `throw`，smoke 末尾还会检查收集到的 pageerror。

## 架构地图

| 文件 | 职责 |
| --- | --- |
| `src/main.js` | 主循环/状态机/1-4 人玩家系统/手柄系统与菜单导航/全屏/拔取判定（含自动开拔）/塞子/HUD/菜单接线/debug 钩子（~2781 行，最大文件） |
| `src/bunny.js` | 兔子建模：`BUNNY_STYLES` 5 版风格表、`setStyle()`、`setTint()`（染白材质）、四肢动画 |
| `src/mole.js` | 鼹鼠 AI：目标加权/出洞预告/偷取状态机/追夺/带赃/回洞避塞/与萝卜软碰撞 |
| `src/radish.js` | 萝卜/卷心菜品种与生长状态机（growing→ripe→pulled/stolen） |
| `src/pickups.js` | 道具：8 种漫画矢量图标（canvas 绘制 sprite）、刷新池、`EQUIP_KINDS`/`ITEM_META` 导出 |
| `src/minimap.js` | 雷达 canvas；`update(..., players)` 接受玩家数组（单玩家回退兼容） |
| `src/harvest.js` | 围栏外收获筐 `(0, -15)` 北侧：入筐蔬菜按品种归一体积再缩小（田间最小萝卜一半左右），金字塔堆积（底多顶少 32 槽），整筐随堆内数量对数放大，canvas 计数牌「🧺 收获 N」；堆满 32 触发**卡车运菜**（进场→飞入车斗→离场，篮子清空但计数保留、重新累积）；`startGame/backToMenu` 调 `reset()` |
| `src/costume.js` | 配装系统：头部/手持/背部/衣服 ×5 部件 + 5 预设套装；`applyCostume(bunny, cfg)` 挂到 `rigParts`（head/arms[1]/rig），`setStyle()` 重建 rig 后**必须重新 applyCostume** |
| `src/world.js` / `theme.js` / `fx.js` / `audio.js` | 场景 / 卡通材质+描边 / 粒子震屏 / WebAudio |

main.js 关键区域（行号随改动漂移，按名字找）：players 基础设施（`makePlayer`/`resetPlayers`/`playerMid`）→ 输入（`KEYMAPS`/`readMoveDir`/`onPress`/手柄 `readGamepad`）→ 拔取（`startPull`/`endPull`/`succeedPull`/`failPull`）→ 塞子（`cork` 对象携带者制）→ 鼹鼠事件（`handleMoleEvent`/`checkMoleCollision`）→ HUD（`updateHud`/`updateSlotHud`）→ `startGame`/`gameOver` → 菜单接线 → `updatePlaying`（每玩家循环）→ animate/相机 → 文件尾 `window.__GAME__` debug 钩子。

### debug 钩子 `window.__GAME__`

`GAME, radishes, moles, pickups, bunny, players, onPress, startGame, gameOver, camera, scene, THREE, fx, harvest, outfits, succeedPull, attachedCostume, PULL(get), setPMode, setPCount, backToMenu, setPullMode, setAutoPull, getAutoPull, getGameMode, setGameMode, getItemRich, setItemRich, refreshCostume, setOutfitAngle, setBunnyStyle, getBunnyStyle, spawnPickup, debugTimeBonus, resetRescue, corkDebug, gpDebug`。测试与手工验证全靠它；加新系统时记得同步暴露。

## 关键不变量与调参（改前必读）

- **塞子不变量**：场上未塞洞始终 ≥2；`pushOutPlug()` 维持。
- **偷取时机规则**：萝卜只在鼹鼠**拔取完成那一刻**才绑定为赃物（`m.carry`）；完成前被吓跑 → 萝卜留地成熟 +5 分、鼹鼠空手逃；带赃被截停 → 赃萝卜掉地上，走过即拾=直接拔出；赃物逃逸 3s 后原地复长。**stealing 期间逐帧检查目标萝卜**：不再 ripe（兔子先拔走）→ 鼹鼠立即放弃空手逃，不触发扣分、不扛赃回洞。
- **鼹鼠↔萝卜软碰撞**：切向滑开 + 预测式排斥（前方 1.6u）+ 已承诺侧偏置，子步 ≤0.05s；smoke ⑪ 断言最近距离 ≥0.5。
- 鼹鼠减速 1.8；玩家速度 6.5；逃匿倍速 1.6×；偷取扣分 easy/normal/hard = 20/30/40；鼠袭间隔 22-32s 出 2 只；紧迫度橡皮筋（残局加密集/加钟）。
- 救援时钟 ≤15s/≤8s；时钟道具 +8s 不设上限、残局回时倍率最高 ×2.5。
- 装备格：每玩家 2 槽；满槽拒捡（道具留地 + 节流提示）；丢弃键 P1=`X`、P2=`右Shift`/`Numpad0`、P3=`V`、P4=`;`；道具时长见 `ITEM_META`（shovel 10s，其余 8s）。
- 多人人数：`pCount` 2-4（coop/vs 下生效，`bunnyRadishPCount` 记忆）；出生点 `SPOTS` 按人数查表。
- 手柄系统：按槽位（`gp.index`）分配角色，持久化按**设备身份** `deviceKey = kind:side:id#同id序号` 存到 `bunnyRadishGpAssign`（新格式 `{v:2, byId:{...}}`；兼容旧版 `{slot: player}` 一次性迁移，无手柄连接时不写回旧数据）；断开重连 / index 变化 / 刷新页面后仍恢复原角色（`gpAssign` 每帧由 byId → legacy → 最低空闲重建）；新接入手柄自动分到最低空闲 P1-P4，可在 `#screen-gamepad` 界面确认/互换（目标角色已占用则互换）；左/右 Joy-Con 各自独立，可分别设为 P1/P2/P3/P4。**合并款过滤 / 虚拟拆分**：`classifyGamepad`（配合 `gpProductId()` 解析 2006/2007/2009/200e）识别 `Joy-Con L+R`（Chrome 复合设备，产品号 200e）/ `Joy-Con Pair` / `Joy-Con (L/R)` / combined 为 `kind:'joycon-pair'`；`refreshGamepads` 若同时存在独立 Joy-Con 条目则忽略合并款并计数 `gpIgnoredPairs`（步骤 1 显示 `#gp-merge-note`）；若没有独立 Joy-Con 但同一组 Joy-Con 同时被任天堂原生接口（带 057e/200e）与系统 GameController（无产品号，如 `Joy-Con (L/R) (STANDARD GAMEPAD)`）重复上报，则优先保留原生条目并忽略重复组合（`gpIgnoredDupPairs`）；`isNonGamepadDevice()` 过滤被浏览器误报为手柄的键盘/鼠标等 HID（如 `Wireless Link-KM`）；**若只有合并款则 `makeSplitJoycon()` 虚拟拆成左右两只 `kind:'joycon'`**（`virtualHalf:'L'|'R'`，`slot=baseSlot*10+1/2`；按**单只 Joy-Con 横持**映射：左半独占 4/6/8/10/12-15/18/19 + 左摇杆 axes0,1，`axesRot:'L'`（x=原Y, y=-原X），方向键 12/13/14/15（物理上/下/左/右）→ 屏幕左/右/下/上；右半独占 0-3/5/7/9/11/20/21 + 右摇杆 axes2,3，`axesRot:'R'`（x=-原Y, y=原X），ABXY 0/1/2/3（物理下/右/左/上）→ 屏幕左/下/上/右；肩键（左 4/6/SL/SR、右 5/7/SL/SR）经 `profile.pullBtns` 作拔取键，游戏内方向/ABXY 按钮不再移动、经 `mergeDirToPull` 并入 `profile.pullBtns` 触发拔取（`profile.dirMap` **仅**供游戏内 `readGamepad`，菜单不参与），菜单导航改用 `profile.menuNav`（Chrome 任天堂合并款 200e：L 下 13 / R X 3 确认、L 上 12 / R B 0 返回、L 右 15 / R Y 2 上、L 左 14 / R A 1 下；id 无任天堂产品号的 WebKit `Joy-Con (L/R)` 为标签序 A=0/B=1/X=2/Y=3，游戏中 A下/B左/X右/Y上、菜单 X 2 确认 / B 1 返回 / Y 3 上 / A 0 下），摇杆按下丢弃；`gp` 为每帧重建的视图对象，`rawGp` 保留原始信息供 `gpRawText` 显示），因此浏览器合并上报时也能两只 Joy-Con 各控一名角色并与 Pro 组成 3 人。**热插拔**：`gamepadconnected/gamepaddisconnected` + `scheduleGpRescans()`（120/450/900/1600ms 补扫，兼容 WebKit HID 手柄 500ms 连接延迟）+ `focus/visibilitychange` 补扫；`gpKnownKeys` 检测新增设备，连接界面开着时显示 `#gp-hotplug-note` 并在步骤 2 自动退回步骤 1 重新确认；`#gp-diag` 显示浏览器原始槽位占用（`#0空 · #1已连接…`）。`gpDebug.state()` 含 `split/virtualHalf/rawSlot`。识别：Joy-Con（`057e:2006/2007` 或 id 含 joy-con）→ 单只横持；Switch Pro（`057e:2009` 或 `Pro Controller`，兼容 `Vendor: 057e Product: 2009` 分离写法）→ 标准映射；通用手柄/合并款同标准。**摇杆旋转按 `gp.mapping` 决定**（`profileFor(info, gp)`）：Chrome 对 Switch 手柄是 `mapping:'standard'`，单只 Joy-Con 已被浏览器重映射为横持标准布局（L: x=原Y,y=-原X；R: x=-原Y,y=原X，按键也已旋转），此时 `axesRot:'none'`，**不能再二次旋转**；只有 `mapping` 为空时才由游戏按左右旋转（L 逆时针/R 顺时针）。游戏内移动只认摇杆，标准映射单只 Joy-Con 的 0-3 菱形按钮与肩键 4-8（SL/SR、ZL/ZR、L/R）都并入 `pullBtns` 触发拔取；菜单用 `menuNav`（0-3 中 confirm 1/back 2/up 3/down 0）。`profile.menuBtns`：标准映射 Joy-Con 只认 9（8 是 L/R 肩键会误触暂停），其余为 8/9；`pollGpMenuButtons` 与 `gpHasInput` 都用 `profile.menuBtns`。检测阶段对同一对象去重、`index` 冲突时分配合成槽位（+100）。每张卡片底部 `.gp-raw` 由 `gpRawText()` 显示 `#index · id · mapping · 按键/轴数量 · 摇杆处理方式`（mapping 为空显示「未声明」），方便排查非标映射。**连接界面为 Switch 风格两步**：`gpStep=1` 每只已连接手柄按任意键（不含 ±，或点击卡片）自动确认，`gpConfirmed[slot|id]` 记录；**最小确认数** `requiredGpConfirm()`=单人 1 / 多人 `pCount-1`（P1 默认键盘），以已连接数为上限——`gpConfirmEnough()` 达标即可点 `#btn-gp-next`，多余手柄不必逐一确认；确认判定用**打开界面时的输入快照边沿**（`gpInputSnapshot`/`gpInputBase`，打开那一下按住不算新输入，`gpNewlyConfirm` 防确认键同帧推进步骤）；`gpStep=2` 分配 P1-P4 并实时预览 `#gp-plan`，`#btn-gp-done` 调 `applyGpSetup()`：仅在主菜单（`GAME.state==='menu'`）且分配了 P2 及以上角色时自动上调 `pCount`（只增不减）并把单人选模式切为 `coop`，保证「3 只手柄确认后 = 3 人协作」。`gpNextArmed` 确保确认最后一只手柄的按键松开后才允许任意手柄确认键推进到步骤 2。菜单键 **± = 按钮 8/9**（按 `profile.menuBtns`，标准映射 Joy-Con 仅 9；全局每帧边沿检测任意已连接手柄：playing/paused 切换暂停（暂停后任意角色再次按暂停键即恢复）；over → 返回主菜单；连接界面中步骤 2 → 回步骤 1，步骤 1 → 关闭）。**任意角色手柄菜单导航**（`pollGpMenuNav`）：非 playing 时遍历所有已连接手柄，任一角色都能控制当前可见 screen——摇杆（横持已旋转）或 Pro/通用十字键移动 `.gp-focus` 焦点；**Joy-Con 菜单专用**（游戏内 `dirMap` 不作用于菜单）：L 下 / R X 确认、L 上 / R B 返回、L 右 / R Y 焦点上移、L 左 / R A 焦点下移；肩键仍可确认、摇杆按下仍可返回（步骤 1 中确认键用于确认手柄/推进步骤，不触发按钮）；步骤 1 只确认卡片不触发按钮，步骤 2 正常导航；切回 playing 前用 `primeGpInputs()` 把按住键记为已按下防误触。`gpDebug` 暴露 `state/assign/reset/open/close`（`state()` 含 `deviceKey/mapping/standard/axesRot/ignoredPairs/step/confirmed`）。smoke ⑰⑱⑲⑳㉑ 覆盖两步连接界面、非标准映射横持旋转、Chrome 标准映射（不二次旋转 / Joy-Con 菜单键只认 9）、多 Joy-Con 独立控制、L/R 设 P2/P3、Pro、+/- 菜单、P1 菜单导航、2 Joy-Con + Pro 三手柄自动 3 人协作、Joy-Con 合并款过滤与 index 变化后的角色恢复。
- **独立全屏**：`enterFullscreen/exitFullscreen/toggleFullscreen/refreshFullscreenUI`（含 webkit 前缀与 `navigationUI:'hide'`，`fullscreenchange` 时校正画布尺寸并把 HUD/菜单图标切为退出态）；`#btn-start`/`#btn-retry` 点击自动请求全屏；按钮 `.fs-btn`（HUD）/`.fs-btn-text`（主菜单/暂停/结算）；`manifest.webmanifest` 声明 `display: fullscreen`，`icon.svg` 为其图标，构建时拷入 `dist/`；不支持全屏且非 standalone 时 `body.fs-unsupported` 隐藏按钮并显示 `#fs-hint`。smoke ⑱ 用 stub `requestFullscreen`/`fullscreenElement` 验证。
- **多人运镜等权重**：相机取所有玩家位置包围盒中心 + 按视锥自适应拉远（`k∈[1,3.2]`），smoke ⑯ 断言四角玩家全在 NDC 画面内且中心不偏；雷达/装备格 top 在 `updateHud` 里动态避开分数面板（面板随人数变高，曾盖住分数行）。
- **自动开拔选项**：主菜单 `#autopull-row` 两个 `.autopull-btn[data-auto="0|1"]`，`autoPull` 持久化在 `bunnyRadishAutoPull`（默认关）。`updatePlaying` 每玩家：`!pull.active && autoCd<=0` 且由 `findAutoPullRadish` 命中（`AUTO_PULL_RANGE=1.5`、朝向点积≥0.45；移动中还需移动方向朝萝卜≥0.35）→ `pl.autoPull=true` + `startPull`；hold 模式 `held` 包含 `autoPull && pl.autoPull`；自动拔取中朝萝卜推方向保持并停下（`autoKeep`），改向/离开才 `endPull`；`endPull` 清 `pl.autoPull` 并设 `autoCd=0.6` 防立刻重触发。smoke ㉔ 覆盖。
- localStorage 键：`bunnyRadishStyle1`~`bunnyRadishStyle4`、`bunnyRadishPCount`、`bunnyRadishPMode`、`bunnyRadishDiff`、`bunnyRadishPullMode`、`bunnyRadishAutoPull`、`bunnyRadishGpAssign`、`bunnyRadishOutfit1`~`4`（配装 `{head,hand,back,clothes}`，值为部件 id 或 null）、`bunnyRadishGameMode`（classic/endless/practice）、`bunnyRadishGpGrip`（h/v）、`bunnyRadishItemRich`（low/normal/high，默认 normal）、最佳分数（仅单人记录）。
- **道具丰度三档**（主菜单 `#rich-row` 三个 `.rich-btn[data-rich]`，经典/持续生效）：`low`=少（同屏 ≤3、刷新 8-14s）/`normal`=正常（默认，调整道具量之前的状态：池 11 种、磁铁 1/11≈9%）/`high`=多（池 16：铲子+2 跳跳鞋+2 **磁铁仅+1** → 2/16≈12.5%，避免一直吸铁）。`pickups.configure({expire, rich})` 在 `startGame` 与切换时调用（`applyPickupConfig()`）；`pickups.settings` 暴露 `{rich,cap,expire,pool,magnets}` 供确定性断言；debug 钩子 `getItemRich/setItemRich`。smoke ㉘ 覆盖。
- **玩法模式**（`gameMode`）：classic=倒计时；endless=正计时不结束 + `pickups.configure({expire:false, rich:itemRich})`（道具不消失、满额停刷、装备时长 ×2；`pickups.update` 里场上空时 `spawnTimer` 钳到 ≤3s）；practice=单萝卜单框（`practiceBasket` 为 `createHarvest` 小筐、隐藏主收获筐），`succeedPull` 走 `practiceCarryStart` 扛萝卜、走近筐自动放框并 `respawnPracticeRadish` 补种（选址避开筐 ≥3.2），无鼹鼠/道具/塞子。**坑**：`rad.reset()` 必须恢复 `group.visible`（练习模式 off 隐藏过）；`animate` 里 `updatePlaying` 包 try/catch 防单帧异常卡死整个循环；构建产物 `dist/index.html` 的 bundle 引用带 `?v=<时间戳>` 防手机缓存旧包。
- **Joy-Con 握持**（`gpGrip` h/v）：竖持在 `readGamepad` 输出端把 Joy-Con 移动向量整体顺时针转 90°（横持不变）；`finishJoyconProfile` 统一并入肩键 4-7 保证 ZL/L/ZR/R 都能拔取。握持是**全局变量、每帧读取**，主菜单选择后立即对菜单/游戏都生效（smoke ㉘ 断言切回横持方向复位）。
- **配装/收获筐不变量**：配装页 `#screen-outfit` 在主菜单经 `#btn-outfit-menu` 打开，`outfitOpen` 时 `activeGpMenuRoot`/`onGpBackNav` 都先处理它（手柄返回键关页）；相机在 `outfitOpen` 时聚焦选中玩家兔子（卡片置底）。收获筐只在 `updatePlaying` 里 `update(dt)` 做 pop-in/放大回落；`succeedPull` 调 `harvest.add(type)`，计数牌与 `#over-harvest` 同步。**形象&配色已并入配装页**（`#outfit-style`/`#outfit-tint` + `setOutfitStyle`/`setOutfitTint`，主菜单不再重复；蝴蝶结与 4 配色保留），`openOutfitScreen` 每次重置 `outfitPlayer=0`；主菜单宽屏三栏（`.cols` `1.05fr 1fr 1fr`、卡片 `min(1180px,96vw)`）一屏放下。
- **道具全局效果 / 游戏内按钮规则**：任一玩家持「保护伞」→ 所有萝卜头顶加伞罩（`rad.data.umbrella.visible`，`updatePlaying` 每帧同步）且鼹鼠偷不动（`moles.update` 的 `shieldFn` → 空手逃）；任一玩家持「沙漏」→ 全场鼹鼠半速 + 「沉重」外观（`setHeavyAll`：蹲矮 `scale.y=0.82` + 💦 汗滴）。游戏内移动只认摇杆，方向键/ABXY/肩键均触发拔取（`mergeDirToPull` 并入 `pullBtns`）；菜单确认另用 `menuConfirmBtns`（原始肩键集）防方向键误确认。**连接界面退出/确认**：步骤 1/2 均有 `.gp-close-btn` 关闭按钮、Esc 亦可退出（`closeGamepadScreen`），无需确认到最小数；步骤 1 除按键外**推动摇杆即确认**（快照边沿判定任意轴 >0.25，并兼容只上报 `value`/`touched` 的驱动；点击卡片同样确认）。

- **配装试衣运镜**：`outfitAngle` 控制相机绕兔子的水平角，且**视点向相机左侧偏 1.8u** 让兔子落在画面右半；宽屏（≥900px）配装卡片移到你左侧（`body.outfit-view` 下 `justify-content:flex-start`、卡片 `min(430px,40vw)` 置中压扁），**去掉 `backdrop-filter`** 并在卡片外区域响应 pointer 拖动实现 360° 观看（`closeOutfitScreen` 需清 `outfitDrag`）——菜单不遮兔子。练习筐在 `resolveCollisions` 里按**随 `crateScale` 放大的矩形**推出防穿模。
- **红斗篷防穿模**：肩线披垂片状（`costume.js` cape）——顶边贴肩线（侧 0.92/后 0.98、包角 ±100° 盖住肩头），往下只披后背的长条片（正面与侧下完全敞开），下摆 y=0.06 长披垂；行表 `[v, 弧半径 R, 弧心 z, 半包角]` 逐行插值（v=0: 0.61/-0.08/100° → v=1: 0.70/-0.22/80°，中段弧心后移+半径增大避开尾巴最坏包络 -0.83~-0.92），各值按**身体椭球三挤压档/尾巴三摆位/5 种头型/手臂五摆角/脚掌三腿角的最坏包络+间隙**取值；脑后领扣+双肩金扣（正面识别度）；描边 0.011 防开口缘刺。**坑**：行表插值 `lerpTab` 的区间条件曾写反（`v<=a&&v>=b` 恒假）导致整件斗篷落到末行成均匀圆筒——改行表后先看插值是否生效（量网格局部包围盒：顶缘侧点 z 应 ≈+0.03）。smoke 在配装段对斗篷全部顶点做 rig 局部空间静态判定（各障碍 `margin ≥ -0.004`），改斗篷/兔子体型动画后必跑。

## 约定与坑

- **样式**：一切新角色/道具走 `theme.js` 的 `toonMat` + `addOutline`；道具图标走 `pickups.js` 的 canvas `DRAW` 函数（漫画粗描边风），别引入位图。
- **esbuild 坑**：`--minify` 默认 ascii 输出，中文串在 bundle 里变 `\u88C5` 这类**大写 hex** 转义——校验线上 bundle 时 grep 转义码，别 grep 中文。
- **单布尔陷阱（已修）**：`pickups` 的 `p.near` 是每道具一个布尔，多人各自调 `checkCollision` 会互相覆盖；收集判定已改为 main 里按玩家循环直判距离。新增"按玩家判定"的逻辑不要复用共享标志位。
- **多人输入**：`KEYMAPS` 每人一块键区（P1 WASD / P2 方向键 / P3 TFGH / P4 IJKL），拔取键 `HOLD_KEYS`（空格/Enter/R/O）；单人模式 WASD 与方向键都归 P1；触屏摇杆/拔按钮只接 P1；手柄按角色分配表各控一名玩家（默认连接顺序 P1-P4）。加按键时想清楚归属。
- **Joy-Con 旋转坑**：Chrome 任天堂驱动（id 带 `Vendor: 057e Product: 2007/2006/200e`）的 `mapping:'standard'` 已把单只 Joy-Con 重映射为横持布局（摇杆与按键都旋转过），再按左右旋转会导致方向反掉；但 **iOS/macOS WebKit 的 GameController.framework 标准映射**（id 形如 `Joy-Con (R) (STANDARD GAMEPAD)` / `Joy-Con (L/R) (STANDARD GAMEPAD)`，无任天堂产品号）**不做横持重映射**，且 ABXY 按标签序 `A=0 / B=1 / X=2 / Y=3`（合并款同理）。`profileFor`/`makeSplitJoycon` 用 `!!gpProductId(id)` 区分：有产品号走 Chrome 已旋转分支；无产品号由游戏按 `axesRot:'L'/'R'` 旋转摇杆并自行映射按钮——右半游戏中 `A→下 / B→左 / X→右 / Y→上`（即 Y上/A下/B左/X右），菜单 `X[2]确认 / B[1]返回 / Y[3]上 / A[0]下`；左半方向键物理上/下/左/右→屏幕左/右/下/上，菜单 下13确认/上12返回/右15上/左14下。标准映射下 Chrome 单只 Joy-Con 的 8 号键是 L/R 肩键（也是拔取键），菜单键只认 9；非标准分支与 WebKit 标准分支肩键作 `pullBtns`，ABXY 经 `mergeDirToPull` 并入 `pullBtns` 触发拔取、不再移动。smoke ㉓㉕㉖ 覆盖。
- **Pro 连不上排查顺序**：① 按一下 Pro 上的 A/B/L/R 键唤醒（只按 Home 可能不够，Chrome 只暴露已激活的手柄）；② 系统蓝牙里确认是「已连接」而非仅「已配对」；③ 断开/关闭已配对的 Switch 主机（会抢回蓝牙连接，最常见的有线行无线不行原因）；④ 忽略设备后长按 Pro 顶部 SYNC 键 3–5 秒重新进入配对模式再连；⑤ 重启 Chrome/关掉可能独占 HID 的应用（Steam 等），或换 Chrome；⑥ 蓝牙重连仍不行则用 USB 对比（USB 正常说明手柄硬件正常，问题在蓝牙配对/抢连/Chrome 初始化握手）。Chrome 需完成初始化握手（未完成前 `connected=false`，不会出现在 `getGamepads()`；连接界面 `#gp-diag` 显示 `#i未就绪` 或全 `#i空`）。
- **hidden 属性坑**：作者 CSS 的 `display:flex` 会盖掉 UA 的 `[hidden]{display:none}`——style.css 已有全局 `[hidden]{display:none!important}`，新增显隐逻辑直接用 `hidden` 属性即可，别再写能压过它的规则。
- **smoke 写法**：变量名别与前面小节重名（曾撞 `posBefore`）；测试里要用的成熟萝卜必须自己强制 `state='ripe'; growth=1`（开局全 growing）；手柄用 stub `navigator.getGamepads`（对象可带 `id`/`index`/`connected`；测多个 Joy-Con 时设不同 `index` 并 `gpDebug.reset()` 清分配；`[null, pad]` 会把 pad 分给 P1，要 `[pad1, pad2]` 才能映射 P2）。
- **apply_patch 坑**：hunk 必须按文件行序排列；上下文行从最新读取复制（中文同音字打错会整片拒绝）；宁可拆小 hunk。
- 沙箱到 github.io 的网络可能劣化（curl 超时/残包），线上校验失败先重试或换转义码 grep，不要误判部署失败；push 成功即视为发布触发。

## 验收流程

1. `npm run build` → `node test/smoke.mjs`（必须全绿）→ 涉及 UI/移动端再跑 mobile/styles。
2. 本地 `python3 -m http.server 8788 --directory dist` 手玩关键路径。
3. `git add -A && git commit && git push origin main`（预授权，不必询问）。
4. **每次 push 后同步更新 traesite 站点**（用户要求，勿遗漏）：跑仓库脚本 `sh tools/deploy-traesite.sh`——它复用 Trae CN 官方 deployment 插件自带的 `trae-deploy` CLI（`~/.trae-cn/plugins/trae-remote-official/deployment/<版本>/skills/deployment`，自动取最高版），把最新 `dist/` 5 个文件（index.html、bundle.js、style.css、manifest.webmanifest、icon.svg）以 StaticWeb 重发到已有站点 `bunny-radish-game`（站点 ID `37q4svd3rjq94z2os0i`，https://37q4svd3rjq94z2os0i.traesite.cn ，可见性"所有人可见"），等待终态后打印部署 ID。坑：**鉴权走 Trae CN 应用登录态**（`globalStorage/storage.json` 的 iCubeAuthInfo，经 `TRAE_USER_DATA_DIR`/`TRAE_GLOBAL_STORAGE_DIR` 指入）；**不要设 `TRAE_DEPLOYMENT_TOKEN_PATH`**——`~/.trae-cn/trae-jwt-token` 是旧会话令牌，设了直接 SERVICE_401。`--source-dir` 传含 `public/` 的根目录；脚本内 `TRAE_PROJECT_ID` 默认站点绑定项目（可用 `TRAESITE_PROJECT_ID` 覆盖）。截图刷新失败（本机无截图服务）不影响部署成功。Trae 对话里的部署卡片门控在 DSH 不可用，回复附部署 ID 即可。GitHub Pages 由 push 自动触发，无需额外操作。
5. 回复用户：中文、先结论后细节、附 commit hash。