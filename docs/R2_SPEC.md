# NEON BREACH 3D · R2 迭代规格（R2_SPEC）

> 版本：R2-1 · 2025 迭代基线（R1 交付之后）
> 角色：团队主策划（R2 策划校准）
> 依据：`docs/DESIGN.md` §2 P1 清单 + §5 契约、`docs/FIX_REPORT.md` §10 已知遗留、R1 实测数值（武器伤害/难度曲线/Boss HP）
> 硬性约束（全轮有效）：
> 1) 保持离线，禁止外部资源/网络/CDN；
> 2) 保持 `window.NB` IIFE 模式与 `index.html` 的 13 模块 script 顺序；**本轮禁止新增 src 模块**（`NB.Palette` 等新对象挂进 `nb.core.js`，不建新文件）；
> 3) UI 文案与文档全部中文；
> 4) 既有 5 个测试文件（`_realtest/_test_boss/_test_drone/_test_difficulty/_test_regression.cjs`，合计 26 断言）**必须保持全绿**，必要的测试适配见 §9；
> 5) 新增测试文件（`_test_*.cjs`）不属于 src 模块，允许新建。

---

## §0 结论速览

| # | 范围 | 定案 | 改动文件 |
|---|---|---|---|
| 1 | **P1-9 武器层数解锁**：SMG 第 3 层解锁（含 HUD 锁态/拒绝提示/解锁 toast/主菜单文案同步）；**增补**：电弧枪第 5 层解锁（同机制，理由见 §2.1） | ✅ 做 | `nb.core.js` / `nb.player.js` / `nb.hud.js` / `nb.game.js` |
| 2 | **P1-10 手感微调**：跳跃缓冲 0.12s、冲刺冷却 0.25s、装弹完成重置武器 cd、死亡瞬间拦截射击 | ✅ 做（第 4 项为「确认已实现 + 补断言」） | `nb.core.js` / `nb.player.js` |
| 3 | **P1-11 渲染性能**：障碍 InstancedMesh 批渲染、粒子预算分档（低 450/标准 900）、尘埃/星空点数分档、Boss 弹幕峰值保护、静态 draw call 上限 40 | ✅ 做 | `nb.core.js` / `nb.world.js` / `nb.entities.js` / `nb.renderer.js` / `nb.settings.js` |
| 4 | **P1-12 色盲模式**：设置项 `palette`（正常/红绿/蓝黄），`NB.Palette` 色板替换契约 | ✅ 做 | `nb.core.js` / `nb.settings.js` / `nb.hud.js` / `nb.models.js`（Boss 主色 2 处）/ `nb.world.js`（palette 变换点） |
| 5 | **平衡校准**：R1 实测复核（手枪 28/霰 16×8@0.72/SMG 13@0.07/电弧 38 穿透、hpScale(10)=2.39、Boss 1600/3200） | ✅ 复核：默认零改动 + 候选参数表 + 数值基线测试 | `_test_balance.cjs`（新） |
| 6 | **遗留修复**：`CFG.ENEMIES.boss` 补 `subtype:'titan'`；Boss 音效接线确认 | ✅ 做（音效已确认接线，仅补防回归断言） | `nb.core.js` / `_test_boss.cjs` |
| — | 本轮不做清单 | 见 §8 | — |

**验收底线**：既有 26 断言全绿 + 新增约 43 断言（§9 清单），合计 ≥69 条，全部 `node _*.cjs` 退出码 0。

---

## §1 范围依据

- **P1-9**：DESIGN.md §2 P1-9「SMG 改为 3 层解锁（武器成长感；需处理 HUD 锁态）」。
- **P1-10**：DESIGN.md §2 P1-10「手感微调：跳跃缓冲、冲刺冷却、装弹完成重置 cd、死亡瞬间拦截射击」。
- **P1-11**：DESIGN.md §2 P1-11「高清敌人渲染合并（InstancedMesh 批渲染）与粒子上限分档」——R2 收敛为**静态场景**批渲染（墙体已实例化，障碍/装饰未实例化），敌人动态模型不动。
- **P1-12**：DESIGN.md §2 P1-12「无障碍：色盲模式（调色板替换）」。
- **平衡校准**：DESIGN.md §3 数值草案已在 R1 落地（CFG 已含 28/16@0.72/13@0.07/38、perks 上限、难度系数），R2 只做**复核 + 基线锁定**，不重复实现。
- **遗留修复**：FIX_REPORT.md §10「CFG.ENEMIES.boss 无 subtype 兜底 titan」；「菜单文案未提电弧枪」实为 `nb.game.js` 的 `MENU_HTML`（`toMenu()` 恢复用）缺 ④ 电弧枪，`index.html` 静态菜单已含——随 P1-9 一并修复。

---

## §2 P1-9 武器层数解锁

### 2.1 目的

给武器获取增加成长节奏：玩家从 L1 只有手枪/霰枪，L3 解锁 SMG（中距压制），L5 解锁电弧枪（高伤穿透）——每 2 层左右出现一次「新武器」的正反馈，配合 Boss 层（L5/L10）形成节奏高点。

**增补说明（超出原候选，需主策划认可）**：给电弧枪也加 `unlockLevel: 5`。理由：
1. 现状电弧枪 L1 即可用，若只锁 SMG（L3）会造成「强武器（电弧 38 穿透）先于弱武器（SMG）解锁」的成长倒挂；
2. L5 为歼灭者 Boss 层，电弧枪与该层同步解锁，形成「新武器打新 Boss」的高点；
3. 复用同一 `unlockLevel` 机制，仅 CFG 数值差异，不新增机制。

### 2.2 数值

| 字段 | 值 | 说明 |
|---|---|---|
| `CFG.WEAPONS[2].unlockLevel` | `3` | 等离子速射 L3 解锁 |
| `CFG.WEAPONS[3].unlockLevel` | `5` | 电弧枪 L5 解锁（增补） |
| 其余武器 | 不设 `unlockLevel`（默认 0/未定义 = 无解锁要求） | 手枪/霰枪 L1 即用 |

### 2.3 改动文件与函数

| 文件 | 函数/位置 | 改动 |
|---|---|---|
| `src/nb.core.js` | `CFG.WEAPONS[2]` / `[3]` | 各加 `unlockLevel` 字段 |
| `src/nb.player.js` | 新增 `isUnlocked(i)` | 判定：`!w || !w.unlockLevel || !NB.Game || !NB.Game.level || NB.Game.level >= w.unlockLevel`（无 Game 或未定义 level 时视为已解锁，保证纯模块测试/菜单态不误锁） |
| `src/nb.player.js` | `switchTo(i)` | 加锁检查：未解锁 → 拒绝切换 + `HUD.toast('⚠ '+w.name+' 需抵达数据层 '+w.unlockLevel+' 解锁','#ff0')` + `Audio.sfx.empty()`；**返回值改为 boolean**（成功 true/拒绝 false，兼容旧调用者——现无调用者依赖返回值） |
| `src/nb.hud.js` | `init()` 槽位生成 / `update()` 槽位刷新 | 槽位显示锁态：`update()` 中每帧按 `NB.Player.isUnlocked(i)` 渲染——锁定槽显示 `🔒`（textContent 替换数字）+ 边框降透明度 + `title="数据层 X 解锁"`；解锁后恢复数字（`init` 的 `data-i` 结构不变，`_test_regression #7e` 不受影响） |
| `src/nb.game.js` | `_loadLevel()` | 层数跨过解锁线时 toast：`CFG.WEAPONS.forEach(w => { if (w.unlockLevel === this.level) NB.HUD.toast('🔓 '+w.name+' 已解锁','#0f8'); })`（`startGame` L1 不触发；`_continue` 递增后触发） |
| `src/nb.game.js` | `MENU_HTML` | 同步主菜单文案：武器行补「④ 电弧枪·穿透（5 层解锁）」、操作行 `1 / 2 / 3 / 4`、SMG 标注「（3 层解锁）」——**同时修复 FIX_REPORT §10 遗留 #1** |

### 2.4 契约

| 契约 | 实现文件 | 调用方 |
|---|---|---|
| `NB.Player.isUnlocked(i) → boolean` | `src/nb.player.js` | `nb.player.js`（switchTo）；`nb.hud.js`（update 槽位刷新） |
| `NB.Player.switchTo(i) → boolean` | `src/nb.player.js` | `nb.player.js`（update 按键）；`_realtest.cjs` 等测试 |
| `HUD` 槽位锁态渲染（无新公开函数，`update()` 内部） | `src/nb.hud.js` | 自身 `update()` 每帧 |
| `NB.Game._loadLevel()` 解锁 toast（无新公开函数） | `src/nb.game.js` | 自身 |
| `MENU_HTML` 文案同步 | `src/nb.game.js` | `Game.toMenu()` |

### 2.5 验收断言（新增 `_test_unlock.cjs`，约 9 条）

1. `CFG.WEAPONS[2].unlockLevel === 3` 且 `CFG.WEAPONS[3].unlockLevel === 5`；其余武器无 `unlockLevel`。
2. `NB.Game.level = 1`（`startGame()` 后）：`P.isUnlocked(2) === false`、`P.isUnlocked(3) === false`。
3. `P.switchTo(2)` → 返回 `false`、`P.weaponIdx` 仍为 0（拒绝）。
4. 拒绝时 `HUD.toast` 被调用且文案含「3」（stub `NB.HUD.toast` 记录参数）。
5. `NB.Game.level = 3`：`P.isUnlocked(2) === true`、`P.switchTo(2) === true`、`P.weaponIdx === 2`。
6. `NB.Game.level = 4`：`P.isUnlocked(3) === false`；`NB.Game.level = 5`：`P.isUnlocked(3) === true`、`P.switchTo(3) === true`。
7. `P.isUnlocked(0) === true`（手枪恒可用）。
8. `_loadLevel` 解锁 toast：`NB.Game.level = 2` 时调用 `_continue()` 相关路径或直接构造 `_loadLevel` 场景，stub `HUD.toast` 断言收到「🔓 等离子速射 已解锁」（层级 2→3 时）；菜单态（`state==='menu'`、`level=1`）无解锁 toast。
9. `MENU_HTML`（`NB.Game` 模块常量不可直接读时，改为断言 `toMenu()` 后 `overlay.innerHTML` 含「电弧枪」与「3 层解锁」——harness 的 overlay 为 DOM stub，若不可行则改人工核对项，见 §9 注）。

---

## §3 P1-10 手感微调

### 3.1 目的

消除三类操作「断手感」：落地前按跳无效（跳跃判定过严）、冲刺反复开关无节奏约束、装弹完成后仍受武器冷却拖尾（尤其霰枪 + 快速装填 perk 组合，装弹 0.95×0.80ⁿ 可短于 cd 0.72s）。第 4 项「死亡瞬间拦截射击」经核查**已实现**（`tryShoot()` 首行 `if (!this.alive) return;`，`nb.player.js` L170），本轮仅补回归断言锁定。

### 3.2 数值

| 项 | 数值 | 常量 |
|---|---|---|
| 跳跃缓冲窗口 | `0.12` s（落地前按跳仍起跳） | `CFG.PLAYER.jumpBuffer = 0.12` |
| 冲刺冷却 | `0.25` s（松开 Shift 后起算，冷却期内按住 Shift 不加速） | `CFG.PLAYER.sprintCd = 0.25` |
| 装弹完成重置 cd | `ws.cd = 0`（装弹完成瞬间） | 无新常量 |
| 死亡拦截射击 | 已实现（`!this.alive` 守卫），补断言 | 无改动 |

### 3.3 改动文件与函数（`src/nb.player.js` + `src/nb.core.js`）

| 位置 | 改动 |
|---|---|
| `CFG.PLAYER`（nb.core.js） | 新增 `jumpBuffer: 0.12`、`sprintCd: 0.25` |
| `Player` 状态 | 新增 `_jumpBuffer: 0`、`_sprintCd: 0`、`_wasSprint: false`；`reset()` 与 `softReset()` 中清零 |
| `Player.update()` 跳跃分支（现 L103） | 替换为缓冲逻辑：`if (I.pressed('Space')) this._jumpBuffer = CFG.PLAYER.jumpBuffer; else if (this._jumpBuffer > 0) this._jumpBuffer -= dt;` 随后 `if (this._jumpBuffer > 0 && this.onGround) { this.vy = CFG.PLAYER.jumpV; this.onGround = false; this._jumpBuffer = 0; NB.Audio.sfx.jump(); }` |
| `Player.update()` 冲刺分支（现 L89-90） | `const sprintWant = I.isDown('ShiftLeft') || I.isDown('ShiftRight');`；`if (this._sprintCd > 0) this._sprintCd -= dt;`；`if (!sprintWant && this._wasSprint) this._sprintCd = CFG.PLAYER.sprintCd;`；`this._wasSprint = sprintWant;`；`const sprint = sprintWant && this._sprintCd <= 0;`（speed 公式不变） |
| `Player.update()` 装弹完成分支（现 L125-131） | 补弹后追加 `ws.cd = 0;`（装弹完成瞬间重置武器冷却） |
| `Player.tryShoot()` | 不改动（死亡守卫已存在，加一行注释标注契约） |

### 3.4 验收断言（新增 `_test_feel.cjs`，约 6 条）

1. **跳跃缓冲**：`P._jumpBuffer = 0.1; P.onGround = false;`（空中缓冲）→ 模拟落地 `P.jumpOff = 0; P.vy = 0; P.onGround = true;` → `P.update(0.016)` → `P.vy > 0`（缓冲窗口内落地仍起跳）。
2. **缓冲过期**：`P._jumpBuffer = 0.01; P.onGround = false; P.update(0.02);`（窗口耗尽）→ 落地后 `P.update(0.016)` → `P.vy === 0`（不跳）。
3. **冲刺冷却开启**：`P._wasSprint = true; P.update(0.016)`（无 Shift）→ `P._sprintCd === 0.25`。
4. **冷却期内不加速**：按住 Shift（`dispatch(win,'keydown',{code:'ShiftLeft'})`）+ 按住 W，`P._sprintCd = 0.2` 时 `P.update(0.016)` → 位移 ≈ `4.6×0.016`（无 sprintMul）；`P._sprintCd = 0` 时同操作 → 位移 ≈ `4.6×1.65×0.016`（加速生效）。
5. **装弹完成重置 cd**：`ws = P.weaponState[0]`，置 `ws.ammo = 0; ws.reserve = 10; ws.reload = 0.01; ws.cd = 0.5;` → `P.update(0.02)` → `ws.ammo > 0` 且 `ws.cd === 0`。
6. **死亡拦截射击**：`P.alive = false;` 记录 `ws.ammo` 与 `NB.Game.stats.shotsFired` → `P.tryShoot()` → 两者均不变。

---

## §4 P1-11 渲染性能

### 4.1 目的

静态场景（墙体已实例化）中**障碍/装饰仍是逐格独立 Mesh**：L10 障碍约 21 格 × 每格 1-5 个 Mesh ≈ 60-100 个独立网格，加上出生舱装饰/秘密房，静态 draw call 峰值超百。R2 将障碍合并为 InstancedMesh、粒子/尘埃/星空按低配自动分档、Boss 弹幕设总量上限，目标**低配机可跑、标准档表现零变化**。

### 4.2 目标与纪律

- **静态网格 draw call 上限：≤ 40**（任意层，L10 实测）。预算：墙体 ≤ 12（palLen×2 + accent cap）、地板/天花板 2、障碍 ≤ 8、出生舱装饰 ≤ 6、秘密房 ≤ 2 ≈ 30，留 10 余量。
- **「不改动任何可见表现」纪律**（验收强制）：
  1. InstancedMesh 复用**同一几何体/同一材质/同一颜色**，实例矩阵与原 `Mesh.position/rotation` 完全一致 → 逐像素不变；
  2. 障碍合并时**随机消费顺序不变**（barrier 旋转判定仍逐实例调用一次 `Math.random()`），不扰动地图生成序列；
  3. 粒子/尘埃/星空只改**数量上限与初始数量**，不改尺寸/颜色/混合/衰减公式；**标准档数值 = 现状**（粒子 900、尘埃 600、星空 500）→ 标准档零变化；
  4. Boss 弹幕只加**总量上限**（40/60），单次攻击形态（fan 12 / homing 3 / nova 24）不变；
  5. 5 个既有测试文件全绿。

### 4.3 数值与配置（`src/nb.core.js`）

```js
CFG.RENDER_QUALITY = {
  low: { particles: 450, dust: 300, sky: 250, projectiles: 40 },
  std: { particles: 900, dust: 600, sky: 500, projectiles: 60 },   // std == 现状
  detect(env) {   // 纯函数
    const e = env || {};
    return (e.devicePixelRatio || 1) < 1.5 || (e.width || 1280) < 1024 || (e.cores || 4) <= 4 ? 'low' : 'std';
  },
};
```

档位来源：`NB.Settings.quality`（新增字段，`Settings.init()` 中自动赋值：`this.quality = CFG.RENDER_QUALITY.detect({ dpr: devicePixelRatio, width: innerWidth, cores: navigator.hardwareConcurrency })`）。**不新增设置 UI 行**（画质走自动分档，属 §8「不做」）。

### 4.4 改动文件与函数

| 文件 | 函数 | 改动 |
|---|---|---|
| `src/nb.core.js` | `CFG.RENDER_QUALITY` | 新增（见 4.3） |
| `src/nb.settings.js` | `init()` | 新增 `this.quality` 自动检测赋值 |
| `src/nb.world.js` | `buildThree()` 障碍段（现 L456-485） | pillar/crate/barrier/bunker 从逐格 `new Mesh` 改为按 tile 类型的 InstancedMesh（pillar 柱身可与 bunker 中心柱合并同一实例化网格，同几何同材质；barrier 旋转写入 per-instance Matrix4）；每个实例化网格打 `userData.tile = 'pillar'|'crate'|'barrier'|'bunker'` 标签供测试断言 |
| `src/nb.entities.js` | `Particles.init()` / `spawn()` | `PMAX` 常量改为实例字段 `Particles.budget`（init 时按 `CFG.RENDER_QUALITY[NB.Settings.quality].particles` 赋值）；`spawn()` 上限判断改用 `this.budget` |
| `src/nb.entities.js` | `Projectiles.spawn()` | 新增上限：`cap = CFG.RENDER_QUALITY[quality].projectiles`；`list.length >= cap` 时先移除最旧一发（mesh 从 scene 移除 + `shift()`）再放入新弹——**保证新弹（Boss 弹幕）总是出现，只压总量** |
| `src/nb.renderer.js` | `_buildDust()` | `N = 600` 改为 `CFG.RENDER_QUALITY[quality].dust` |
| `src/nb.renderer.js` | `_skyGeom()` | `500` 改为 `CFG.RENDER_QUALITY[quality].sky` |

### 4.5 契约

| 契约 | 实现文件 | 调用方 |
|---|---|---|
| `CFG.RENDER_QUALITY.{low,std,detect(env)}` | `src/nb.core.js` | `nb.settings.js`（检测）、`nb.entities.js`/`nb.renderer.js`（读档） |
| `NB.Settings.quality`（自动检测，无 UI） | `src/nb.settings.js` | `nb.entities.js` / `nb.renderer.js` |
| `NB.Entities.Particles.budget` | `src/nb.entities.js` | 自身 `spawn()` |
| `Projectiles.spawn()` 峰值保护（内部逻辑） | `src/nb.entities.js` | `nb.enemies.js`（_fire/_bossAttack/_bossSummon）等既有调用点，签名不变 |

### 4.6 验收断言（新增 `_test_perf.cjs`，约 8 条）

1. 配置锁：`CFG.RENDER_QUALITY.low.particles === 450`、`std.particles === 900`、`low.dust === 300`、`std.dust === 600`、`low.sky === 250`、`std.sky === 500`、`low.projectiles === 40`、`std.projectiles === 60`。
2. `detect({dpr:1,width:800,cores:8}) === 'low'`；`detect({dpr:2,width:1920,cores:8}) === 'std'`。
3. `World.generate(10)` + `World.buildThree(scene)` 后，遍历 `scene.children` 中 `isMesh` 对象：**总数（draw call 估算）≤ 40**，且普通 `Mesh`（非 InstancedMesh）数量 ≤ 20。
4. 障碍零普通网格：`scene.children` 中不存在 `isMesh && !isInstancedMesh && userData.tile` 的对象（pillar/crate/barrier/bunker 全部实例化）。
5. 粒子预算随档位：`NB.Settings.quality='std'; NB.Entities.Particles.dispose(); NB.Entities.init();` → `Particles.budget === 900`；置 `'low'` 重 init → `450`。
6. 尘埃/星空点数：`quality='low'` 时 `NB.Renderer._buildDust()` 后 `_dust.geometry.attributes.position.count === 300`、`_skyGeom()` 的 position count === 250；`'std'` → 600/500。
7. 弹幕峰值保护：`quality='low'` 时连续 `Projectiles.spawn(...)` 50 发 → `Projectiles.list.length <= 40` 且最新一发在 list 中、最早一发已被移除。
8. 标准档零变化：`std.particles/dust/sky === 900/600/500`（= 现状常量，见 4.2-3）。

---

## §5 P1-12 色盲模式（无障碍）

### 5.1 目的

为红绿色盲（protanopia/deuteranopia）与蓝黄色盲（tritanopia）玩家提供可切换的世界调色板，消除「敌人红绿靠颜色区分」「小地图墙色/血条颜色混淆」等无障碍缺口。**契约必须写清谁实现色板替换、谁调用**（见 5.3）。

### 5.2 数值与配置

| 字段 | 值 |
|---|---|
| `Settings.DEFAULTS.palette` | `0`（正常）/ `1`（红绿）/ `2`（蓝黄），持久化走既有 `nb_settings` 通道 |
| 设置 UI | 新增一行「色觉模式」`select#setPalette`（正常/红绿/蓝黄）——**这是 P1-12 的必要设置项**，与 §8「P1-5 其他设置项不做」（画质等级 UI 等）不冲突 |

**`NB.Palette.map(hex, mode)` 算法（纯函数，确定性，供单测）**：RGB→HSL，仅改色相与饱和度下限，亮度不变。
- `mode=0`：原样返回。
- `mode=1`（红绿）：色相 `[0°,30°] ∪ [330°,360°]`（红橙）→ `25°`（琥珀）；`[80°,160°]`（绿）→ `195°`（青蓝）；其余不变。饱和度 `s = max(s, 0.55)`。
- `mode=2`（蓝黄）：色相 `[180°,270°]`（青蓝）→ `285°`（紫）；`[45°,75°]`（黄）→ `15°`（橙）；其余不变。饱和度 `s = max(s, 0.55)`。

关键对映射结果（供断言锁定，已按 HSL 公式实测验证）：`map(0xff0066,1)=0xff6a00`（mech 红→琥珀）、`map(0x00ff66,1)=0x00bfff`（stalker 绿→青蓝）、`map(0x00e6ff,2)=0xbf00ff`（世界青→紫）、`map(0xffe600,2)=0xff4000`（黄→橙）；中性色验证：`map(0x00ffff,1)=0x00ffff`（青色在红绿模式下保持不变，青/绿不塌缩为同色）。

### 5.3 契约（谁实现 / 谁调用）

| 契约 | 实现文件 | 调用方 |
|---|---|---|
| `NB.Palette = { MODES:{NORMAL:0,RG:1,BY:2}, map(hex,mode)→number, css(hex,mode)→'#rrggbb', apply(mode)→mode }` | **`src/nb.core.js`**（纯函数，无 THREE/DOM 依赖，可单测） | 见下行 |
| `NB.Palette.apply(mode)`：① 首次调用深拷贝 CFG 颜色快照 `_orig`；② 按 mode 改写 `CFG.ENEMIES.*.color`、`CFG.WEAPONS.*.color`、`CFG.BOSS.types.*.color`（mode=0 用 `_orig` 还原，幂等）；③ 若 `NB.World.theme` 存在则 `NB.World.palette = theme.palette.map(c => map(c, mode))`；④ 若 `NB.Renderer.scene` 存在则重跑 `NB.World.buildThree(scene)` 重烘焙静态网格（设置面板仅在暂停/菜单态打开，安全）；⑤ 返回 mode | **`src/nb.core.js`** | **`src/nb.settings.js`**：`init()`（load 后）、`applyAll()` 末尾、`setPalette` onchange（`values.palette=+v; save(); NB.Palette.apply(values.palette)`） |
| `NB.World.generate()` 的 `this.palette` 赋值点 | **`src/nb.world.js`**：`this.palette = this.theme.palette.map(c => NB.Palette.map(c, NB.Settings.values.palette || 0))`（不改写 `theme.palette` 本体，避免污染其他层；`themeForLevel` 返回的是共享引用） | 自身（`regionColor`/`buildThree`/HUD 小地图读 `NB.World.palette`，自动跟随） |
| HUD 色板替换 | **`src/nb.hud.js`**：`_minimap` 用 `NB.World.palette`（已变换，零改动）；`_enemyBars` 的高/低/精英条色 `'#19ff9c'/'#ff3344'/'#ffe600'` 与边框 `'#0ff'` 改经 `NB.Palette.css(hex, mode)`；`update()` 的 HP 条 `'#0f6'/'#f33'`、SH 条/脉冲阴影色同法映射 | 自身每帧 |
| 敌人/武器模型色 | **`src/nb.models.js`**：普通敌人走 `def.color`（CFG 已映射，零改动）；`boss()` 的 titan/hive **主色常量** `0xff2255`/`0x88ff33` 与各自 `glowSprite` 色改为 `NB.Palette.map(0xff2255|0x88ff33, mode)`（mode 读 `NB.Settings.values.palette`；Boss 转阶段变色 `bossTint` 为瞬态警示，不映射，文档注明） | 自身 + `nb.enemies.js`（`_bossAttack` 弹幕用 `t.color`，CFG 已映射） |
| 准星/命中反馈色 | 零改动（`baseCol` 取 `CFG.WEAPONS[].color`，已映射；闪白/闪金为中性色） | — |

### 5.4 验收断言（新增 `_test_colorblind.cjs`，约 8 条）

1. `Settings.DEFAULTS.palette === 0`；`Settings._els.palette` 存在（设置 UI 行已建）。
2. `NB.Palette.map(x, 0) === x`（正常恒等）。
3. 红绿模式关键对：`map(0xff0066,1) === 0xff6a00`、`map(0x00ff66,1) === 0x00bfff`、`map(0xff0066,1) !== map(0x00ff66,1)`（红/绿可区分且均被替换）；`map(0x00ffff,1) === 0x00ffff`（青色保持，青/绿不塌缩）。
4. 蓝黄模式关键对：`map(0x00e6ff,2) === 0xbf00ff`、`map(0xffe600,2) === 0xff4000`、两者不等。
5. `NB.Palette.apply(1)` 后 `CFG.ENEMIES.mech.color === 0xff6a00`、`CFG.ENEMIES.stalker.color === 0x00bfff`、`CFG.WEAPONS[2].color` 被映射；`NB.Palette.apply(0)` 后全部还原为原始值（幂等还原）。
6. `NB.Palette.apply(1)` 后 `NB.World.theme` 存在时 `NB.World.palette` 首色被映射且 `theme.palette` 本体未变（不污染共享主题）。
7. `NB.Palette.css(0x0f6, 1)` 返回非 `'#0f6'` 的合法 `'#rrggbb'` 字符串（HP 条映射生效）。
8. 持久化：`values.palette = 1; save();` → `load()` 后 `values.palette === 1`（走既有 localStorage 通道）。

---

## §6 平衡校准（R1 实测复核）

### 6.1 结论：默认零改动（数值已按 DESIGN §3 落地），锁定基线 + 候选表

R1 实测基线：手枪 28（3 发 84，L1 core 28HP 1 发击杀）、霰枪 16×8@0.72（贴脸 128）、SMG 13@0.07（3 发 39）、电弧 38 穿透 ×0.7/次；`hpScale(10)=2.386≈2.39`；Boss L5 1600 / L10 3200。

| 项 | 复核结论 | 说明 |
|---|---|---|
| 手枪 28/0.26 | ✅ 维持 | L1 core 28HP → 1 发；L2 core 31 → 2 发；L2 stalker 20 → 1 发；SMG L3 解锁前手枪+霰枪足够覆盖 L1-2 |
| 霰枪 16×8@0.72 / spread 0.14 | ✅ 维持 | L3 mech 85×1.22≈104 → 贴脸 128 → 1-2 发 |
| SMG 13@0.07 | ✅ 维持（配 P1-9 L3 解锁） | L3 起中距压制，与霰枪档次拉开 |
| 电弧 38/0.5/pierce2 | ✅ 维持（配 P1-9 L5 解锁） | 穿透 ×0.7/次保持；弹药补给 +16 保持 |
| 弹药经济 | ✅ 维持 | 霰 reserve 36（+14/拾取 ≈2.6 次补满）、SMG 240（+70）、电弧 48（+16）；L1-2 拾取的 +70 进入锁定 SMG 的 reserve，**不浪费**（`addAmmo` 对锁定槽照常累计，L3 解锁即用）；L1-2 霰枪弹药偏紧为设计意图（鼓励手枪点射+霰枪爆发交替） |
| perks 上限复核（数学核对） | ✅ 全部维持 | might ×1.15⁵≈2.01×；swift ×1.12⁵≈1.76×；rapid ×0.85⁴≈0.52（射速时间）；precision 8%×5=40% → 期望 ×1.4；capacity ×1.30⁵≈3.71× 弹匣（SMG 40→148，reserve 240 可承受）；regen 1.5×3=4.5/s、vampire 5×3=15/击杀、bulwark 40×3 → 上限 220（受 Boss 弹幕压力制衡） |
| Boss 1600/3200 | ✅ 维持 | 击杀时长 20-40s 与 DESIGN §3.4 目标一致；L5 电弧枪同层解锁 → 高伤低散布适合 Boss 战，节奏成立 |
| hpScale/dmgScale 系数 | ✅ 维持 | `_test_difficulty.cjs` 已断言单调性；hpScale(10)=2.386 与 DESIGN 表 2.39 一致 |

### 6.2 候选参数（仅当实机反馈 L1-2 偏难时启用，本轮不实现）

| 候选 | 触发条件 | 数值 |
|---|---|---|
| 手枪微调 A | L1-2 清层过慢（预期不会） | `dmg 28 → 30` |
| 手枪微调 B | 同 A（二选一） | `fireRate 0.26 → 0.24` |
| 霰枪 spread | 贴脸命中率过低反馈 | `0.14 → 0.13` |

**纪律**：平衡校准只动 CFG 数值不动机制（P1-9 的 `unlockLevel` 属解锁机制字段，不在本条约束内）；候选表需主策划/实机数据触发，禁止未经确认直接合入。

### 6.3 交付物：数值基线锁（新增 `_test_balance.cjs`，约 10 条）

把 DESIGN §3 关键数值固化为断言，防后续漂移：
1. 武器数值：pistol `{dmg:28, fireRate:0.26, spread:0.012, pellets:1}`；shotgun `{16, 0.72, 0.14, 8}`；smg `{13, 0.07, 0.05, 1}`；arc `{38, 0.5, 0.02, 1, pierce:2}`。
2. 解锁：`smg.unlockLevel === 3`、`arc.unlockLevel === 5`。
3. 难度：`DIFFICULTY.hpBase === 0.10`、`hpQuad === 0.006`、`dmgBase === 0.045`、`countCap === 22`、`eliteCap === 0.32`；`hpScale(10)` 在 `[2.38, 2.40]`。
4. Boss：`CFG.BOSS.base = { hp:1600, dmg:20, projSpeed:6, score:2500 }`；`Enemies.spawnBoss(5).hp === 1600`、`spawnBoss(10).hp === 3200`。
5. Perks：might `{1.15, max 5}`、rapid `{0.85, max 4}`、precision `{0.08, max 5}`、bulwark `max 3`、regen `{1.5, max 3}`、vampire `{5, max 3}`。
6. 遗留：`CFG.ENEMIES.boss.subtype === 'titan'`（与 §7 共用）。

---

## §7 遗留修复（FIX_REPORT §10）

### 7.1 `CFG.ENEMIES.boss` 补 `subtype` 字段

- **目的**：`nb.models.js` L86 `Models.enemy('boss')` 已写 `(CFG.ENEMIES.boss.subtype) || 'titan'` 兜底，但数据表本身缺字段——补上使数据自洽，兜底链从「代码 || 默认」升级为「数据默认 + 代码兜底」双保险。
- **改动**：`src/nb.core.js` `CFG.ENEMIES.boss` 增加 `subtype: 'titan'`。
- **验收**：`_test_balance.cjs` #6（`subtype === 'titan'`）；`Models.enemy('boss').userData.subtype === 'titan'`（真实 THREE 下可构建）。

### 7.2 Boss 音效接线确认（结论：**已接线，无需改动**）

逐行核查结果：

| 音效 | 调用点（已存在） | 实现（已存在） | 结论 |
|---|---|---|---|
| `bossIntro` | `Enemies.spawnBoss()`（`nb.enemies.js` L361：`if (NB.Audio.sfx.bossIntro) NB.Audio.sfx.bossIntro();`） | `nb.audio.js` L67 | ✅ 已接线 |
| `bossPhase` | `Enemies._bossEnterPhase()`（`nb.enemies.js` L447：`if (NB.Audio.sfx.bossPhase) NB.Audio.sfx.bossPhase();`） | `nb.audio.js` L74 | ✅ 已接线 |

- 因此**不纳入改动范围**；为防后续重构断线，补两条防回归断言到 `_test_boss.cjs`：
  - **#3f**：stub `NB.Audio.sfx.bossIntro` 计数 → `E.spawnBoss(5)` 被调 1 次。
  - **#3g**：stub `NB.Audio.sfx.bossPhase` 计数 → `E.damage(boss, hp×0.5)` 后 `E.update(0.05)`（驱动 `_updateBoss` 转阶段）被调 ≥1 次。

---

## §8 本轮不做清单

| 项 | 状态依据 |
|---|---|
| P1-5 其余设置项（画质等级 UI、灵敏度曲线、FOV 上限放宽等） | R1 已交付 难度/准星样式/伤害数字/震屏 4 项；画质改走自动分档（§4）不设 UI，其余延后 |
| P1-2 新手引导增强（跳过按钮、步骤扩展） | R1 已接线 5 步（`tutStep` 0-4），本轮不扩展 |
| P1-7 Boss 音效扩充 / 阶段变色 / 警报光 | R1 已交付（bossIntro/bossPhase/nova/victory 已实现并接线、`bossTint`/`setAlert` 已合入），仅补防回归断言 |
| P1-8 命中数字 / 连杀 / 警报音扩展 | R1 已交付（`dmgNumber`、`killStreak`、`alarm` 已接线），不扩展 |
| P1-3 / P1-4 / P1-6 结算、暂停、perks 扩展的后续项 | R1 已交付（胜利/死亡结算 + 最高分、暂停四按钮、perks 叠加上限与过滤），本轮不新增 perk |
| P1-11 的「敌人渲染合并」（InstancedMesh 批渲染动态敌人） | 收敛为静态场景批渲染（墙体已实例化、障碍本轮实例化）；动态敌人个体差异大、收益低，延后 |
| 新内容（新武器/新敌人/新 Boss/新层机制） | 本轮为手感/性能/无障碍/数值轮，不做机制新增 |
| 浏览器无头冒烟（QA §8 环境限制） | 维持 FIX_REPORT §8 建议（桌面环境截图冒烟），不在本轮 |
| `damageFlash` 受击红光 CSS 色板化 | `index.html` 静态 CSS，受击闪红为瞬态反馈（配合震屏），红绿模式下可辨识度可接受；文档注明，延后 |
| 小地图增强 / 存档系统 / 多语言 | 未排期 |

---

## §9 测试门槛与适配（R2 验收）

### 9.1 既有 5 文件保持全绿（26 断言）——必要的测试适配

| 文件 | 适配 | 原因 |
|---|---|---|
| `_realtest.cjs` | `NB.Game.startGame()` 后、武器循环前加一行 `NB.Game.level = 10;` | P1-9 后 L1 下 `switchTo(2/3)`（SMG L3/电弧 L5）会被拒绝，武器回归无法跑满 4 把 |
| `_test_boss.cjs` | 新增 #3f/#3g（§7.2） | 音效接线防回归；stub `NB.Audio.sfx` 后 `spawnBoss(5)` / 转阶段 |
| `_test_drone.cjs` | 无 | 不涉及武器切换/解锁 |
| `_test_difficulty.cjs` | 无 | 纯函数 + spawnForLevel，不受影响 |
| `_test_regression.cjs` | 无（#7e 的 `data-i=` 计数不受锁态影响） | 槽位 DOM 结构不变 |

### 9.2 新增测试文件与断言数

| 文件 | 覆盖 | 断言数 |
|---|---|---|
| `_test_unlock.cjs` | P1-9（解锁/拒绝/提示/解锁 toast/菜单文案） | ≈9 |
| `_test_feel.cjs` | P1-10（跳跃缓冲×2 / 冲刺冷却×2 / 装弹重置 cd / 死亡拦截） | ≈6 |
| `_test_perf.cjs` | P1-11（配置锁 / detect / draw call ≤40 / 障碍零普通网格 / 粒子档位 / 尘埃星空点数 / 弹幕峰值） | ≈8 |
| `_test_colorblind.cjs` | P1-12（map 恒等 / RG·BY 关键对 / apply 映射与还原 / 不污染 theme / css / 持久化 / UI 行） | ≈8 |
| `_test_balance.cjs` | §6 数值基线锁 + §7.1 subtype | ≈10 |
| `_test_boss.cjs` 增补 | §7.2 音效接线 | +2 |

**合计：既有 26 + 新增 ≈43 ≈ 69 条断言**，全部退出码 0。

> 注：`_test_unlock.cjs` #9 若 harness 的 overlay stub 无法断言 innerHTML（`el()` 代理 `innerHTML` get 返回 `''`），则降级为**人工核对项**（读取 `src/nb.game.js` 的 `MENU_HTML` 字符串包含「电弧枪」与「解锁」），由测试代理在注释中标注。

### 9.3 硬性约束自检（每项改动合入前）

- [ ] 未新增 src 模块、`index.html` 13 个 script 顺序未变（`NB.Palette`/`CFG.RENDER_QUALITY` 挂 `nb.core.js`）。
- [ ] `node --check` 全部改动过的 src 文件通过。
- [ ] 全部 `node _*.cjs`（6 旧 + 5 新）退出码 0。
- [ ] 文案全中文；无任何外部资源引用。

---

## §10 落地顺序与并行建议

1. **P1-9 解锁机制先行**（依赖面最大：player/hud/game/core + `_realtest` 适配）——先合入 CFG 字段 + `isUnlocked`/`switchTo` 拒绝 + HUD 锁态 + `_realtest.cjs` 适配（`level=10`），跑绿再继续。
2. **遗留修复**（`subtype` 一行 CFG + `_test_boss` #3f/#3g）可与 1 并行，零冲突。
3. **P1-10 手感**（纯 player.js 内部状态机 + CFG 2 个常量）可与 1/2 并行；`_test_feel.cjs` 独立。
4. **P1-11 性能**（world 障碍批渲染改动大，单独开发批次）——先合入 `CFG.RENDER_QUALITY` + 档位接线（实体/渲染器），再做障碍 InstancedMesh 重构；`_test_perf.cjs` 的 draw call 断言最后跑（依赖重构完成）。
5. **P1-12 色盲**（core 新增 `NB.Palette` + settings 一行 UI + hud/models 取色点）可与 1/2 并行（无文件重叠：core 内新增对象 vs core 内 CFG 字段，同文件不同区域，按 1 合入后 rebase 即可）。
6. **平衡校准**：`_test_balance.cjs` 数值基线锁**最后合入**（依赖 P1-9 的 unlockLevel 字段已存在，否则 #2 断言失败）；默认不改任何数值。
7. 全部合入后统一跑 9.3 自检清单。

**风险提示**：
- P1-9 若不同步适配 `_realtest.cjs`（level=10），R1 测试 #1 立即转红——合入顺序上 1 与适配必须同批。
- P1-11 障碍重构期间随机消费顺序必须保持（§4.2-2），否则地图生成序列变化会连带命中盒/刷怪位置漂移（既有回归可兜底，但排查成本高）。
- P1-12 的 `Palette.apply` 在设置面板重烘焙世界（`buildThree`），若未来在 play 态打开设置需先暂停——当前设置面板仅在暂停/菜单态可达，安全；合入时保持该前提并在注释中标注。

---

*本文档为活文档：数值候选（§6.2）以实机反馈为准启用；契约（§2.4/§4.5/§5.3）以代码合入为准，变更必须回写本表。*
