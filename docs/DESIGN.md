# NEON BREACH 3D · 霓虹突袭 — 设计文档（主策划版）

> 版本：D1 · 2025 迭代基线
> 项目：NEON BREACH 3D（Three.js r128 · 100% 程序化生成 · 离线 · 中文 UI）
> 文档目的：现状诊断、按价值排序的改进方向、数值平衡草案、新功能规格、并行开发接口契约、本轮测试门槛。
> 阅读对象：全部开发成员（策划/程序/测试代理）。

---

## 1. 现状诊断

### 1.1 核心循环

```
进入数据层(level) → 迷宫重生成(按层变大) → 清空该层敌人(3+level×2 只，封顶 18)
   → 层清空 → 三选一强化(perk，可叠乘，永久保留) → 数据层+1 → …直到死亡
```

- 玩家资产：HP 100 + 护盾(perk) / 三把武器（手枪·霰枪·SMG）/ 每层拾取物（血/盾/弹）。
- 敌人：三种（核心/蛛机/机甲）+ 精英变体，成长仅 +4%HP/层。
- 结算：只有死亡（`SYSTEM FAILURE` 界面），无胜利、无终点。

### 1.2 优点（本轮迭代必须守住的地基）

1. **架构干净、可测**：13 个 IIFE 模块挂 `window.NB`，渲染与逻辑分离；`_realtest.cjs` 用真实 `three.min.js` + Node VM 跑真实命中路径——这个测试思路本身就是巨大资产，必须保住并修好。
2. **零资产约束执行到位**：所有模型/纹理/音效程序化生成，离线可玩，风格统一（霓虹网格地板、发光墙帽、粒子、发光精灵）。
3. **迷宫生成完整度高**：连通性修复（`_repairConnectivity`）、出生室、房间障碍（柱/箱）、按层变化的尺寸，已具备"每层新地图"的肉鸽骨架。
4. **敌人 AI 有基本行为**：追击、保持距离、LoS 射线、软分离、精英掉落拾取。
5. **操作手感要素齐全**：冲刺/跳跃/手电/换枪/装弹/后坐力/3D 锥形弹道散布/命中闪白。
6. **HUD 齐全**：血/盾/弹药/小地图/敌人血条/强化条/调试面板。

### 1.3 痛点（按严重度排序）

**痛点 1（致命·P0）命中判定不可靠 —— 枪打不中人，且时中时不中**

根因已定位并验证（引用代码事实）：

- 玩家射线从眼睛高度发出：`CFG.EYE_H = 1.55`（`src/nb.core.js` L12）。
- 敌人模型整体低于视线：以 core 为例（`src/nb.models.js` L54-64 + `src/nb.enemies.js` L36 `floatY:1.1`、L109 `scale:0.5`）：
  - 身体（Icosahedron r0.42×0.5）中心世界 y≈1.1，顶≈1.31；
  - 光环 Sprite（scale 1.7×0.5=0.85，半高 0.425）顶≈1.525；
  - **水平射线在 Sprite 顶部上方约 0.025 处掠过 → 0 命中**；敌人上下浮动 ±0.12（`nb.enemies.js` L84）→ 命中与否完全随机。
- stalker 更矮（floatY 0.7，Sprite 顶≈1.43）；mech 头部可命中（y≈2.3+）→ 偶发命中掩盖了问题。
- **基线实测**：`node _realtest.cjs` → `{"pistol":0,"shotgun":30}`，FAIL `pistol no damage`。
- 已验证修复（必须采用，见 P0-1）：在 `NB.Models.enemy()` 为每种敌人组添加一个统一「隐形命中盒」子 Mesh；three r128 的 `Raycaster` **不检查 `visible`**，已在 Node 用真实 `three.min.js` 验证命中；`nb.player.js` 已有"向上找父节点取 `userData.enemyRef`"逻辑，玩家射线**零改动**。

**痛点 2（严重·P0）测试基线红，且测试自身有缺陷 —— 回归防线失效**

`_realtest.cjs` 三处缺陷（测试代理负责修复，门槛见 §6）：

1. 武器循环 `if(enemy.hp<=0){break;}`（L48）——第一次击杀（霰枪）后直接退出，**SMG 从未被测**；且 `results.smg` 为 `undefined`，`undefined<=0` 为 false，连报错都不报（双重隐患）。
2. 下方 respawn 分支（L50）因 break 成为**死代码**。
3. 连续 3 次 `tryShoot` 之间未推进冷却（`ws.cd` 未清零/未 `update`）→ **每武器实际只开 1 枪**，所谓"3 枪伤害"名不副实。

**痛点 3（设计层·P0）无限层数、无终点、无目标感**

- 当前唯一结局是死亡；没有胜利条件，没有"这局打完了"的体验。
- 玩家权力靠 perk **乘法叠乘**（力量 ×1.18ⁿ、射速 ×0.82ⁿ、暴击 +9%×n），无叠加上限；敌人 HP 仅 **+4%/层线性** → 10 层之后数值彻底崩塌（后期无双、前期刮痧并存）。

**痛点 4（设计层·P0）难度曲线缺失**

- 数量封顶 18、类型解锁后（2 层蛛机/3 层机甲）不再变化；精英概率 8%+2%/层 微增；**无 Boss、无阶段变化、无新机制**。
- 敌人伤害完全不随层数成长（`dmg` 直接用 `def.dmg`，`nb.enemies.js` L129）→ 后期数量封顶后玩家无生存压力。

**痛点 5（内容层·P1）内容密度低**

- 3 敌人 3 武器撑全场；第 8 层后新层只是"换色 + 数量 + 血量微涨"，无新鲜感。

**痛点 6（系统层·P1）系统完整性不足**

- 暂停菜单只有「继续」（`nb.game.js` `pause()`）；无结算/统计界面；设置项只有灵敏度/FOV/音量/反转；新手引导挤在开始面板一段话里。

---

## 2. 改进方向（按价值排序）

### P0 —— 本迭代必做（6 项）

| ID | 项 | 价值 | 归属文件（改哪个函数） |
|---|---|---|---|
| P0-1 | **敌人命中盒修复**（已验证方案） | 修"打不中人"的核心手感 bug | `src/nb.models.js` → `Models.enemy(type)` 内部 |
| P0-2 | **测试基线全绿 + 修复 `_realtest.cjs` 循环缺陷** | 恢复回归防线 | `_realtest.cjs`（测试代理，门槛见 §6） |
| P0-3 | **Boss 战**（第 5/10 层） | 最高价值新内容 + 节奏高点 | `nb.enemies.js` / `nb.models.js` / `nb.hud.js` / `nb.world.js` / `nb.game.js` |
| P0-4 | **胜利/结局条件**（第 10 层最终 Boss 通关） | 给循环一个终点与目标感 | `nb.game.js` / `nb.hud.js` |
| P0-5 | **难度曲线 + 数值平衡**（敌人成长公式化） | 修数值崩塌，让 1-10 层全程有压力梯度 | `nb.core.js`（CFG）/ `nb.enemies.js`（`spawnForLevel`/`spawn`/`_fire`） |
| P0-6 | **新敌人：自爆蜂群**（drone，2 层解锁） | 改变玩家行为的新威胁类型 | `nb.core.js` / `nb.models.js` / `nb.enemies.js` |

> P0-1/3/4/6 满足"至少 2 个高价值新特性"的要求（Boss 战、胜利条件、新敌人，共 3 个）。

### P1 —— 建议（本迭代有余力或下一迭代）

| ID | 项 | 归属 |
|---|---|---|
| P1-1 | 新武器「电弧枪」（第 4 把，带穿透） | `nb.core.js` / `nb.models.js` / `nb.player.js` / `nb.entities.js` / `_realtest.cjs` |
| P1-2 | 新手引导（分步提示条，首局触发） | `nb.hud.js` / `nb.game.js` |
| P1-3 | 结算/统计界面（死亡与胜利都显示统计；最高分持久化） | `nb.hud.js` / `nb.game.js` |
| P1-4 | 暂停菜单完整性（继续/设置/重开本局/回主菜单） | `nb.game.js` / `nb.hud.js` |
| P1-5 | 设置项扩充（震屏、准星样式、伤害数字开关、难度选择） | `nb.settings.js` |
| P1-6 | Perks 扩展与上限（叠加上限、新 perk：穿刺/护盾回复/弹药回收/肾上腺素） | `nb.perks.js` |
| P1-7 | Boss 专属音效、Boss 阶段变色与场景警示（红警闪光） | `nb.audio.js` / `nb.hud.js` / `nb.renderer.js` |
| P1-8 | 小怪细节：命中数字、击杀连击计数、警报音（敌人进入警戒） | `nb.hud.js` / `nb.audio.js` |
| P1-9 | SMG 改为 3 层解锁（武器成长感；需处理 HUD 锁态） | `nb.core.js` / `nb.player.js` / `nb.hud.js` |
| P1-10 | 手感微调：跳跃缓冲、冲刺冷却、装弹完成重置 cd、死亡瞬间拦截射击 | `nb.player.js` |
| P1-11 | 高清敌人渲染合并（InstancedMesh 批渲染）与粒子上限分档 | `nb.models.js` / `nb.renderer.js` / `nb.entities.js` |
| P1-12 | 无障碍：色盲模式（调色板替换）、准星颜色跟随对比度 | `nb.settings.js` / `nb.hud.js` |

---

## 3. 数值平衡草案

> 原则：**以 `nb.core.js` 现有 CFG 为基准做增量调整**；所有公式写成纯函数（便于 `_realtest` 断言）；数值先按理论 + 经验公式给出，实机 2-3 轮后校准（调参入口集中在 CFG）。

### 3.1 武器 DPS（现状 vs 建议）

名义 DPS = dmg × pellets ÷ fireRate。

| 武器 | 现状 (dmg/射速/弹片/spread) | 名义 DPS | 问题 | 建议调整 | 调整后 DPS |
|---|---|---|---|---|---|
| 脉冲手枪 | 26 / 0.26 / 1 / 0.012 | 100.0 | 首发手感偏弱 | dmg 26→**28** | 107.7 |
| 散射霰枪 | 15×8 / 0.78 / 8 / 0.17 | 153.8 | 散布过大，13m 内实际命中仅 50-65% | spread 0.17→**0.14**、dmg→**16**、fireRate→**0.72** | 177.8（实测约 110-130） |
| 等离子速射 | 12 / 0.072 / 1 / 0.05 | 166.7 | 上限最高、与霰枪档次拉不开 | dmg 12→**13**、fireRate→**0.07**；可选 P1-9：3 层解锁 | 185.7 |

- **分工定位**：手枪=稳定点射（无限备弹）、霰枪=近距爆发（弹量最紧）、SMG=持续压制（中距王者）。
- **弹药经济**：霰枪 reserve 36、SMG 240 够 10 层消耗；拾取物 `+14/+70` 保持。若加入第 4 把武器，拾取物需给新槽位（契约见 §5.6）。

### 3.2 敌人成长曲线（P0-5 核心）

新增 `CFG.DIFFICULTY`（见 §5.4），公式：

```
hpScale(level)  = 1 + 0.10×(level-1) + 0.006×(level-1)²     // 前期平缓、后期上扬
dmgScale(level) = 1 + 0.045×(level-1)                        // 敌人伤害缓涨
count(level)    = min(4 + level×2, 22)                       // 数量曲线拉长
eliteChance     = min(0.06 + level×0.02, 0.32)
```

对照表（现状 vs 建议）：

| level | HP 倍率 现状(4%/层) | HP 倍率 建议 | 伤害倍率 建议 | 数量 现状 | 数量 建议 | 精英率 建议 |
|---|---|---|---|---|---|---|
| 1 | 1.00 | 1.00 | 1.00 | 5 | 6 | 6% |
| 2 | 1.04 | 1.11 | 1.05 | 7 | 8 | 8% |
| 3 | 1.08 | 1.22 | 1.09 | 9 | 10 | 10% |
| 5（Boss 层） | 1.16 | 1.50 | 1.18 | 13 | 14（杂兵 40%） | 12% |
| 8 | 1.28 | 2.07 | 1.32 | 17 | 20 | 16% |
| 10（最终 Boss） | 1.36 | 2.39 | 1.41 | 18 | 22（杂兵 40%） | 20% |

敌人类型权重（spawnForLevel 重写）：

| level | core | stalker | mech | drone(新) |
|---|---|---|---|---|
| 1 | 100% | – | – | – |
| 2-4 | 60% | 20% | – | 20% |
| 5+ | 40% | 25% | 15% | 20% |

### 3.3 Perks 强度与上限（P1-6 落地，P0-5 先加"叠加上限"字段）

| perk | 现状 | 问题 | 建议 |
|---|---|---|---|
| might 力量 | ×1.18 无上限 | 无脑叠 | ×**1.15**，上限 **5** 层（max ≈2.0×） |
| swift 神经 | ×1.12 无上限 | 无脑叠 | 上限 **5** 层 |
| rapid 过载 | ×0.82 无上限 | 射速叠乘最凶 | ×**0.85**，上限 **4** 层（max ≈0.52 射速时间） |
| capacity 扩容 | ×1.30 无上限 | 一般 | 上限 **5** 层 |
| speedload 快速装填 | ×0.76 无上限 | 一般 | ×**0.80**，上限 **4** 层 |
| precision 精准 | +9% 无上限 | 叠到 45% 后暴击失控 | +**8%**，上限 **5** 层（max 40% → 期望 ×1.4） |
| vitality 强化肌体 | +25HP | 可以 | 上限 **5** 层 |
| bulwark 能量护盾 | +40 上限 | 上限 100 增长过快 | 上限 **3** 层 |
| regen 纳米修复 | +1.3/s | 可以 | +**1.5**/s，上限 **3** 层 |
| vampire 吸血 | +4/击杀 | 上限不明显 | +**5**/击杀，上限 **3** 层 |
| reach 磁场 | +0.6 | 收益低 | 上限 **3** 层（可并入 P1 其他 perk 取代） |

- 实现：`Perks.rollChoices` 过滤已达上限的 perk；`apply` 对超限做 no-op 并在 HUD 显示"已达上限"。
- 目标：**让"这层选什么"有真正的取舍**，而不是无脑同一个。

### 3.4 Boss 数值草案（P0-3，先给公式后实机校准）

```
bossHp(bossIndex) = 1600 × 2.0^(bossIndex-1)      // bossIndex = 层数÷5：L5=1600、L10=3200
boss 攻击成长     = 20 × (1 + 0.25×(bossIndex-1))
```

| Boss | 出现 | HP | 攻击 | 机制（三阶段） |
|---|---|---|---|---|
| 歼灭者 | 第 5 层 | 1600 | 20/发，弹速 6 | 66%：扇形弹幕；33%：追踪弹+冲锋；低血：全屏冲击波(nova) |
| 蜂巢母体 | 第 10 层（最终） | 3200 | 24/发 | 66%：扇形弹幕+召唤自爆蜂群(每 8s 2 只)；33%：追踪弹+冲锋；低血：nova+召唤加速 |

- 击杀时间估算：L5 玩家 DPS 约 180-260 → 本体 6-9s + 阶段走位 ≈ **20-40s 一场**，节奏合适。
- Boss 层杂兵降至 40%（见 3.2），清杂→打 Boss 的主次分明。

### 3.5 难度选项（P1-5，字段先行）

`difficulty` 缩放：标准 ×1.0 / 简单 ×0.7 / 困难 ×1.3，作用于 `hpScale`/`dmgScale` 与拾取量。仅影响数值，不影响机制。

---

## 4. 新功能规格

### 4.1 Boss 战（P0-3）

- **触发**：`level % CFG.DIFFICULTY.bossEvery === 0`（每 5 层）时，`_loadLevel` 生成 Boss 层：杂兵数量 ×0.4 + 1 个 Boss 位于 `NB.World.arenaForBoss()`。
- **Boss 实体**：type 固定 `'boss'`，subtype 区分歼灭者/蜂巢母体；三阶段由 `phase`（1/2/3）与 `phaseHp`（66%/33%）驱动：转阶段时变色（材质 emissive 换色）、短无敌(0.6s)+ 冲击波清弹、播放警告音。
- **攻击轮换**：`attackTimer` 倒计时，按阶段从 `attacks[]` 轮换（扇形弹幕 = 一次发 N 发、追踪弹 = 复用现有 Projectiles 带轻微追踪、nova = 半径 5 圆形弹幕 + 地面冲击粒子）。
- **HUD**：屏幕顶部 Boss 血条（`showBossBar`），转阶段闪烁；Boss 存活期间小地图红点。
- **奖励**：击杀后 `onBossDefeated`：+2500 分、回 50HP、补满弹药、掉落 3 个拾取物（血/盾/弹各一），然后正常 perk 三选一继续。

### 4.2 新敌人：自爆蜂群（P0-6）

- **定位**：高威胁低血量"必杀目标"，逼玩家优先集火/走位，改变"站桩对射"节奏。
- **行为**：无视 stopDist 直接冲刺；进入 `fuseRange`(2.2) 开始红灯闪烁（0.55s 引信，速度放缓），玩家可打爆它（安全）或拉开距离；引信结束/贴脸时自爆：半径 1.8，伤害 26（中心满伤，随距离衰减），粒子 + 音效。
- **解锁**：第 2 层起按 §3.2 权重出现；精英变体（闪烁更快、爆炸半径 2.3）。
- **实现**：`Enemies.update()` 内 `type==='drone'` 分支 + `_explode(e)`（见契约 §5.2）。

### 4.3 胜利/结局条件（P0-4）

- **胜利**：击杀第 10 层最终 Boss → `Game.state='victory'` → `HUD.showVictory(stats)`。
- **结算面板**：层数、得分、击杀数、用时、perk 摘要、最高分（localStorage `nb_highscore`，破纪录高亮"新纪录"），按钮：再来一局 / 回主菜单。
- **死亡界面**同步升级（P1-3）：现有 `SYSTEM FAILURE` 面板加入同款统计 + 最高分。
- **流程闭环**：主菜单 → 1..10 层 → 胜利/死亡 → 结算 → 再来一局。

### 4.4 新武器：电弧枪（P1-1）

- 第 4 把：单发高伤、低散布、**穿透**（`pierce:2` 穿 2 个敌人，每穿透一次伤害 ×0.7）。
- 绑定 `Digit4`；拾取物弹药补给加入该槽；HUD 槽位由 `CFG.WEAPONS` 自动生成（现有代码已是 map 生成，只需确认宽度）。
- **硬约束提醒**：任何硬编码"3 把武器"的位置都要排查（`nb.player.js` 无硬编码 3；`_realtest.cjs` 循环需改为遍历 `CFG.WEAPONS` 或显式加 arc 断言）。

### 4.5 新手引导（P1-2）

- 首局（`localStorage nb_seen_tutorial` 标记）进入第 1 层后，按事件触发分步提示条：移动 → 射击（第一次开火）→ 拾取（第一次拾取）→ 强化（第一次层清空）→（若见 Boss）Boss 提示。
- 实现为 `HUD.showTutorialStep(i)` 与 `HUD.hideTutorial()`，提示条样式复用 toast；不打断操作、可 Esc 跳过。

### 4.6 结算/统计界面（P1-3，P0-4 含最小版）

- `Game.stats = { layersCleared, kills, shotsFired, timeSec, score }`（kills 可复用 `Enemies.killed`）。
- `HUD.showStats(panelEl)` 渲染统计行；胜利/死亡共用组件。

### 4.7 暂停菜单完整性（P1-4）

- `pause()` 面板增加：继续 / ⚙设置(已有入口) / 重新开始本局 / 返回主菜单。
- 新增 `Game.restartRun()`（复用 `startGame`）与 `Game.toMenu()`（清场 + 回 menu 状态 + 显示开始 overlay）。

### 4.8 设置项扩充（P1-5）

- 新增：射击震屏（on/off）、准星样式（十字/圆点/无）、伤害数字（on/off）、难度（标准/简单/困难）。
- 全部走 `Settings.DEFAULTS` + localStorage 现有通道；UI 保持中文、保持 `applyAll` 即时生效模式。

---

## 5. 接口契约（并行开发的关键）

> 约定：`实现文件` = 该函数唯一实现处；`调用文件` = 所有调用处；签名即契约，先定签名再并行开发。新增字段一律写在对象字面量或 CFG 中，不隐式挂全局。

### 5.1 Boss 战（P0-3）

| 契约 | 说明 |
|---|---|
| `CFG.BOSS = { every:5, finalLayer:10, base:{ hp:1600, dmg:20, projSpeed:6, score:2500 }, types:[ {key:'titan', name:'歼灭者', ...}, {key:'hive', name:'蜂巢母体', ...} ] }` | 新增常量（`src/nb.core.js` 定义，`nb.enemies.js`/`nb.game.js` 读取） |
| `NB.Enemies.spawnBoss(level) → bossEntity` | 返回 `{type:'boss', subtype, hp, maxHp, phase:1, phaseHp:[0.66,0.33], attackTimer, mesh, alive, x, z, y, radius, ...}`，并挂 `mesh.userData.enemyRef`。实现：`src/nb.enemies.js`（内部复用 spawn 的建实体逻辑）；调用：`src/nb.game.js` → `_loadLevel()` 中 `level%every===0` 时调用，并把 Boss 放 `NB.World.arenaForBoss()` 位置 |
| `NB.Enemies.update()` 内 `type==='boss'` 分支 → `_updateBoss(boss, dt)` | 阶段转换（`boss.hp/boss.maxHp` 过 66%/33% 阈值）、攻击轮换、转阶段变色/短无敌/警告音。实现：`src/nb.enemies.js`；调用：`src/nb.game.js` `_loop()`（走现有 `Enemies.update(dt)`，无需新调度） |
| `NB.Enemies.kill()` 内：若 `e.type==='boss'` → `NB.Game.onBossDefeated(e)` | 实现：`src/nb.enemies.js`；调用目标：`src/nb.game.js` |
| `NB.HUD.showBossBar(hp, max, name)` | 显示/刷新顶部 Boss 血条（含名字与阶段格）。实现：`src/nb.hud.js`（init 时预留 DOM 节点）；调用：`src/nb.enemies.js`（spawnBoss 初始化、`_updateBoss` 每帧刷新） |
| `NB.HUD.hideBossBar()` | 隐藏 Boss 血条。实现：`src/nb.hud.js`；调用：`src/nb.enemies.js`（kill） |
| `NB.World.arenaForBoss() → {x, z}` | 返回 Boss 竞技场中心的世界坐标：在 `generate()` 内记录最大房间（room）的中心 cell，此函数换算 `cellToWorld` 返回。实现：`src/nb.world.js`；调用：`src/nb.game.js`（`_loadLevel` 定位 Boss） |
| `NB.Game.onBossDefeated(boss)` | 奖励（+2500 分、回血 50、补弹药、掉 3 拾取物）；若 `level===CFG.BOSS.finalLayer` → `win()`，否则 perk 三选一后 `_continue()`。实现：`src/nb.game.js`；调用：`src/nb.enemies.js` |
| `NB.Audio.sfx.bossIntro()` / `bossHit()` / `bossPhase()` | Boss 专用音效（P1-7，字段占位）。实现：`src/nb.audio.js`；调用：`src/nb.game.js` / `src/nb.enemies.js` |

### 5.2 新敌人：自爆蜂群（P0-6）

| 契约 | 说明 |
|---|---|
| `CFG.ENEMIES.drone = { name:'自爆蜂群', hp:14, speed:3.4, radius:0.32, dmg:26, fireRate:0, projSpeed:0, score:120, scale:0.35, color:0xff3355, floatY:0.85, stopDist:0.1, blastRadius:1.8, fuse:0.55, fuseRange:2.2 }` | 新增定义（`src/nb.core.js`；`fireRate/projSpeed` 置 0 表示不走射击分支） |
| `NB.Models.enemy('drone')` 新分支 | 菱形机身 + 旋转警示灯；`g.userData.blink` 供闪烁。实现：`src/nb.models.js`（enemy() 内加 `else if (type==='drone')` 分支） |
| `NB.Enemies.spawnForLevel()` 权重调整 | 按 §3.2 权重表加入 drone（level≥2）。实现：`src/nb.enemies.js`（替换现有 if-else 类型分配） |
| `NB.Enemies.update()` 内 `type==='drone'` 分支 | 冲刺追玩家；`d<fuseRange` 起闪烁减速倒计时 `e.fuseT`；`d<blastRadius || fuseT<=0` → `this._explode(e)`。实现：`src/nb.enemies.js` |
| `NB.Enemies._explode(e)` | 范围内玩家伤害（`dmg×(1-d/blastRadius)`，中心满伤）、爆炸粒子（复用 `NB.Entities.Particles.spawn`）、音效、`kill(e)` 计分。实现：`src/nb.enemies.js`；调用：update 内 drone 分支 |
| `NB.HUD` 敌人血条/小地图 | 复用现有逻辑，无需新函数（drone 走 `list` 即可） |

### 5.3 胜利/结算（P0-4）

| 契约 | 说明 |
|---|---|
| `NB.Game.state` 新增取值 `'victory'` | 状态机扩展（`src/nb.game.js`；`_loop` 中该状态下暂停更新、仅渲染） |
| `NB.Game.stats = { layersCleared, kills, shotsFired, timeSec, score }` | 字段（`src/nb.game.js`）；`timeSec` 在 `_loop` 累计；`shotsFired` 由 `src/nb.player.js` `tryShoot()` 内 `++`；kills 复用 `Enemies.killed` |
| `NB.Game.win()` | 置 `state='victory'`、写最高分 `localStorage('nb_highscore')`、关音效、`HUD.showVictory(...)`。实现：`src/nb.game.js`；调用：`onBossDefeated` 内 |
| `NB.HUD.showVictory(stats, isRecord)` | 结算面板（标题/统计行/perk 摘要/最高分/再来一局·回主菜单按钮）。实现：`src/nb.hud.js`；调用：`src/nb.game.js` |
| `NB.Game.toMenu()` | 清场（`Enemies.clear()`/`Entities.clear()`/`World.dispose()`）、`state='menu'`、显示开始 overlay。实现：`src/nb.game.js`；调用：HUD 按钮 / `pause()` 菜单（P1-4） |

### 5.4 难度曲线（P0-5）

| 契约 | 说明 |
|---|---|
| `CFG.DIFFICULTY = { hpBase:0.10, hpQuad:0.006, dmgBase:0.045, countBase:4, countPer:2, countCap:22, eliteBase:0.06, elitePer:0.02, eliteCap:0.32, bossEvery:5, finalLayer:10, weights:[[1,0,0,0],[0.6,0.2,0,0.2],[0.4,0.25,0.15,0.2]] }` | 新增常量（`src/nb.core.js`；类型权重按 §3.2 分段索引） |
| `NB.Enemies.hpScale(level) → number` | 纯函数：`1 + hpBase×(level-1) + hpQuad×(level-1)²`（乘难度系数）。实现：`src/nb.enemies.js`；调用：`spawn()` 计算 hp（替换现有 `1+(level-1)*0.04`） |
| `NB.Enemies.dmgScale(level) → number` | 纯函数：`1 + dmgBase×(level-1)`。实现：`src/nb.enemies.js`；调用：`_fire()` 中 `def.dmg×dmgScale` |
| `NB.Enemies.spawnForLevel()` 数量/精英率/权重 | 改用 `CFG.DIFFICULTY`（`count = min(countBase+level×countPer, countCap)`）。实现：`src/nb.enemies.js` |

### 5.5 命中盒（P0-1，内部契约）

| 契约 | 说明 |
|---|---|
| `NB.Models.enemy(type)` 内部：每种敌人组添加隐形命中盒子 Mesh | 实现：`src/nb.models.js`（enemy() 内、`g.scale.setScalar` 之前 add；可抽内部 helper `_hitboxFor(type)`）。`mesh.visible=false` + 任意材质即可（r128 Raycaster 不检查 visible，已用真实 three 验证）。**`src/nb.player.js` 与 `src/nb.enemies.js` 零改动**（`enemyRef` 父链查找已存在） |
| 命中盒配置表（局部尺寸，受组 scale 缩放；目标：世界顶 ≥ EYE_H+0.1=1.65） | core：`0.9×1.5×0.9` @ y0.35（顶 1.1+1.1×0.5=1.65 ✓）；stalker：`0.8×1.7×0.8` @ y1.45（顶 0.7+2.3×0.42≈1.67 ✓）；mech：`1.0×1.8×1.0` @ y1.0（顶 1.25+1.9×0.72≈2.62 ✓）。底部不低于各自 floatY 附近（射线朝下打仍中身体可见件） |
| 验收断言（写进测试门槛 §6-2） | 三种敌人各 spawn 一次，眼睛高度水平射线单发 `tryShoot` 伤害 > 0 |

### 5.6 新武器：电弧枪（P1-1）

| 契约 | 说明 |
|---|---|
| `CFG.WEAPONS[3] = { name:'电弧枪', key:'arc', dmg:38, fireRate:0.5, spread:0.02, pellets:1, mag:8, reserve:48, auto:false, range:22, color:0x66ff33, pierce:2 }` | 新增（`src/nb.core.js`；`pierce` 新字段，非 0 时启用穿透） |
| `NB.Models.weapon('arc')` 分支 | 双管电弧发射器造型（`src/nb.models.js` weapon() 内 `else if`） |
| `NB.Player.tryShoot()` 绑定 `Digit4` → `switchTo(3)`；`_firePelletDir` 支持 `w.pierce` | 穿透实现：命中后不 return，沿 `hits` 继续对后续敌人（伤害 ×0.7/次，上限 pierce 次）。实现：`src/nb.player.js` |
| `NB.Entities.Pickups._apply()` ammo 分支加 slot 3 | `addAmmo(3, n)`（`src/nb.entities.js`；`src/nb.player.js` `addAmmo` 已支持任意 slot） |
| `_realtest.cjs` 武器循环 | 改为遍历 `CFG.WEAPONS` 或显式加 arc 断言（`_realtest.cjs`，测试代理） |
| 排查点 | `nb.hud.js` slots 已由 CFG 生成（自动 4 格，确认宽度）；无其他硬编码 3 |

### 5.7 设置/暂停（P1）

| 契约 | 说明 |
|---|---|
| `NB.Settings.DEFAULTS` 增加 `{ shake:1, crosshair:0, dmgNumbers:1, difficulty:1 }` | 新增字段 + UI 行（`src/nb.settings.js`；`difficulty` 供 `nb.enemies.js` hp/dmgScale 读取） |
| `NB.Game.restartRun()` | 复用 `startGame()`（`src/nb.game.js`） |
| `NB.Game.toMenu()` | 见 §5.3（`src/nb.game.js`） |
| `NB.HUD.showPauseMenu()`（或 `showOverlay` 多按钮扩展） | 暂停面板：继续/设置/重开本局/回主菜单（`src/nb.hud.js`；`src/nb.game.js` `pause()` 调用） |
| `NB.HUD.showTutorialStep(i)` / `hideTutorial()` | 首局分步引导（`src/nb.hud.js`；`src/nb.game.js`/`nb.entities.js` 事件触发） |

---

## 6. 测试门槛（本轮必须通过的最小测试清单）

> 测试代理负责修复 `_realtest.cjs` 自身缺陷（§1.3 痛点 2）并新增断言；以下为验收底线，全部通过才算本迭代完成。

| # | 测试项 | 断言 | 归属 |
|---|---|---|---|
| 1 | `node _realtest.cjs` 全绿 | 输出 `ALL WEAPONS DEAL REAL DAMAGE`，exit 0；修复：武器循环 respawn 重构（击杀后换下一武器而非 break）、3 次射击间推进 cd（或逐发断言）、`results.smg` 存在性检查（`!results.smg` 即 FAIL） | `_realtest.cjs`（测试代理） |
| 2 | 命中盒回归（新增） | 对 core/stalker/mech 各 spawn 一次，眼睛高度水平射线单发 `tryShoot` → 伤害 > 0（pistol ≥ 1） | `_realtest.cjs` 或新 `_hitbox.cjs` |
| 3 | Boss 契约（新增） | `spawnBoss(5)` 返回 `{type:'boss', hp>0, phase:1}`；`damage` 至 0 → `onBossDefeated` 被调（stub `NB.Game`）；`HUD.showBossBar/hideBossBar` 在 HUD stub 下可调用无异常 | `_boss.cjs`（测试代理） |
| 4 | 新敌人（新增） | `spawn('drone')` 后 update 逼近 → 触发自爆：`alive=false`、玩家受伤、从 list 移除 | `_boss.cjs` 或 `_realtest.cjs` 扩展 |
| 5 | 难度曲线（新增） | `hpScale(1) < hpScale(5) < hpScale(10)`；`spawnForLevel(10)` 平均 hp > `spawnForLevel(1)` | 纯函数断言（可并入 `_realtest.cjs`） |
| 6 | 胜利条件（新增） | 模拟击杀最终 Boss → `Game.state==='victory'`；`HUD.showVictory` 可调用；`localStorage nb_highscore` 写入 | `_boss.cjs` |
| 7 | 全模块回归 | 13 个模块 VM 加载无异常；`World.generate(1..10)` 全部连通（`_reachable` 自检）；若新增第 4 武器，`CFG.WEAPONS.length===4` 且 HUD slots 生成 4 格 | `_realtest.cjs` 头尾 |

> 验收节奏：P0-1 命中盒修复 → #1/#2 绿；P0-3/4 Boss+胜利 → #3/#6 绿；P0-6 新敌人 → #4 绿；P0-5 数值 → #5 绿；P0-2 测试修复贯穿全程（#1 绿是本迭代的第一道关）。

---

## 7. 落地顺序建议

1. **P0-2 先行**（测试代理）：修 `_realtest.cjs`，让 FAIL 信息可信（红得明白，才有绿得放心）。
2. **P0-1 命中盒**：一行子 Mesh + 配置表，立即让 #1/#2 转绿，手感 bug 消失——最低成本最高收益。
3. **P0-5 难度曲线**：纯函数 + CFG，与 2 并行无冲突。
4. **P0-6 新敌人**：复用现有 AI 骨架，半天量级。
5. **P0-3 Boss + P0-4 胜利**：互相依赖（最终 Boss 通关），同一开发批次完成，打通 1→10→结算闭环。
6. P1 各项目按团队余力排期，接口契约 §5 已为其预留签名，可随时并行开工。

---

*本文档为活文档：数值（§3）在实机 2-3 轮后校准更新；接口契约（§5）以代码合入为准，新增/变更必须回写本表。*
