# NEON BREACH 3D · 修复报告（FIX_REPORT）

> 角色：修复工程师（Fix Agent）
> 修复日期：2025-08-17（会话内）
> 依据：测试阶段问题清单（自动化 #4d/观察项 + QA 问题 1–5 + 冒烟限制）
> 修改范围：`src/nb.enemies.js`、`src/nb.settings.js`、`src/nb.game.js`、`src/nb.entities.js`、`_test_drone.cjs`、`docs/FIX_REPORT.md`
> 架构约束：未新增 src 模块、未改 index.html 加载顺序、保持 window.NB IIFE 模式、全离线

---

## 0. 结论速览

| # | 问题 | 处置 | 验证 |
|---|---|---|---|
| 1 | drone kill() 未从 `Enemies.list` splice（契约 §6 #4d） | ✅ 已修复 | `_test_drone.cjs` #4d PASS |
| 2 | `_explode` 边缘伤害取整为 0（观察项） | ✅ 已修复 | #4f PASS |
| 3 | drone 引信倒计时永不结束（QA 问题 1） | ✅ 已修复 | #4e PASS |
| 4 | `_realtest.cjs` 假绿（QA 问题 2） | ✅ 已由测试代理修复，复核通过 | `_realtest.cjs` exit 0 |
| 5 | `Settings.DEFAULTS` 缺 shake/crosshair/dmgNumbers/difficulty（QA 问题 3） | ✅ 已修复 | 脚本校验 + 全套回归 |
| 6 | 新手引导 showTutorialStep/hideTutorial 无调用者（QA 问题 4） | ✅ 已修复 | 脚本校验链路 + 全套回归 |
| 7 | DESIGN §6 门槛 #2–#7 未落地（QA 问题 5） | ✅ 已由测试代理补齐，复核通过 | 4 个 `_test_*.cjs` 全绿 |
| 8 | 无头浏览器冒烟受限（QA §4） | ⚠️ 环境限制，无法在本轮修复 | 见 §4 |

**最终验证：`node _realtest.cjs` 与 `_test_boss/_test_drone/_test_difficulty/_test_regression.cjs` 全部退出码 0（5/5 全绿，合计 26 条断言）。**

---

## 1. 问题 1：`Enemies.kill()` 未从 list 移除死亡实体（#4d）

### 现象
`kill()` 只置 `alive=false` 并移除 mesh，死亡实体（drone/Boss/普通敌人）永远留在 `Enemies.list` 中（只增不减），不满足 DESIGN §6 #4「从 list 移除」字面契约。

### 修复（`src/nb.enemies.js`）
- `kill()` Boss 分支（L284-298）：置 `alive=false` 后立即
  `const bi = this.list.indexOf(e); if (bi >= 0) this.list.splice(bi, 1);`
- `kill()` 普通分支（L300-303）：同样
  `const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);`
- `update()` 主循环改为快照迭代 `for (const e of this.list.slice())`（L144）：防止自爆/击杀在遍历中途 splice 导致跳过下一个实体一帧。

### 影响面确认
- `hitMeshes()`/血条/小地图遍历天然变短；`killed`/`total` 计数语义不变；`onAllCleared`（`killed >= total`）与 `onBossDefeated` 流程不受影响。

---

## 2. 问题 2：`_explode` 爆炸边缘伤害取整为 0（观察项）

### 现象
`Math.round(26 × (1 − d/1.8))` 在 d≈1.8 处取整为 0 → 「自爆却不掉血」观感。

### 修复（`src/nb.enemies.js` L322-325）
```js
P.hurt(Math.max(1, Math.round(def.dmg * (1 - d / def.blastRadius) * this.dmgScale(this.level || 1) * this._diff())));
```
边缘/越界一律保底 1 点伤害。

---

## 3. 问题 3：drone 引信倒计时永不结束（QA 问题 1）

### 现象
自爆条件 `e.fuseT >= 0 && e.fuseT <= 0` 等价于 `=== 0`（几乎不触发）；且穿 0 后下一帧被 `if (e.fuseT < 0)` 重新武装到 `def.fuse`。结果只有贴脸（d < 1.8）才爆炸，与 DESIGN §4.2「引信结束/贴脸时自爆」不符。

### 修复（`src/nb.enemies.js` L154-168）
重构 drone 分支为两段独立触发，并保留「拉开距离 → 引信重置」设计：

```js
if (d < def.fuseRange) {
  if (e.fuseT < 0) { e.fuseT = def.fuse * (e.elite ? 0.7 : 1); …音效… }
  e.fuseT -= dt;
  if (e.fuseT <= 0) { this._explode(e); continue; }   // 引信耗尽 → 自爆
} else e.fuseT = -1;                                   // 拉开距离 → 引信重置
e.blink = …;
if (d < def.blastRadius) { this._explode(e); continue; }   // 贴脸自爆
```

要点：
- 引信耗尽判定只在武装区间（`d < fuseRange`）内检查 `fuseT <= 0`，避免「未武装（fuseT=-1）误爆」——这正是 QA 建议字面写法 `e.fuseT<=0` 会踩的坑，本实现按设计意图落地。
- 贴脸判定独立保留（blastRadius=1.8 ⊂ fuseRange=2.2，几何上恒成立）。
- 引信期减速（`e.fuseT > 0 ? 0.7 : 1`）与红灯狂闪（`_animate` 读 `e.fuseT > 0`）语义不变。

---

## 4. 问题 4：`_realtest.cjs` 假绿（QA 问题 2）

### 现状
该文件属测试代理职责，**已由测试代理修复**（`_realtest.cjs` 当前版本）：击杀后 respawn 换下一武器而非 break、每枪间置 `ws.cd=0` 推进冷却、`results.smg` 存在性断言遍历全部 4 把武器。

### 复核证据（本次修复后实测）
```
damage dealt per weapon (3 shots): {"pistol":84,"shotgun":16,"smg":39,"arc":76}
shots actually fired per weapon: {"pistol":3,"shotgun":1,"smg":3,"arc":2}
ALL WEAPONS DEAL REAL DAMAGE · exit 0
```
（shotgun 1 枪即击杀残留 1HP 的 mech、arc 2 枪击杀 46HP 的 mech，属测试预期；smg 3 发真实命中 39 伤害。）命中盒回归 #2 core/stalker/mech 三发全中。

---

## 5. 问题 5：`Settings.DEFAULTS` 缺新字段（QA 问题 3）

### 修复（`src/nb.settings.js`）
- `DEFAULTS` 增加 `{ shake:1, crosshair:0, dmgNumbers:1, difficulty:1 }`，并暴露为 `NB.Settings.DEFAULTS`（契约 §5.7 字面名，此前是闭包变量不可读）。
- 设置面板新增 4 行 UI：难度（普通/困难/噩梦，写入 `difficulty`）、准星样式（十字/圆点/无，写入 `crosshair`）、伤害数字开关（`dmgNumbers`）、屏幕震动开关（`shake`）；`_els`/事件绑定/`_syncInputs` 同步补齐。
- 效果：`Enemies._diff()`（nb.enemies.js L20-23）不再恒为 1，难度可真正缩放敌人 hp/dmg（校验：`difficulty=2 → _diff()=2`）；`HUD.dmgNumber`（nb.hud.js L369）开关生效。

---

## 6. 问题 6：新手引导未接线（QA 问题 4）

### 修复（`src/nb.game.js` + `src/nb.entities.js`，契约 §5.7 调用点）
- `Game.tutStep(i)`（nb.game.js L180）：统一入口，`_tutorialDone` 关闭后不再展示、每步只展示一次（`_tutShown` 去重）。
- 触发接线：
  | 步骤 | 文案 | 触发点 |
  |---|---|---|
  | 0 | WASD 移动 · 鼠标转向 | `Game.startGame()` 首局（nb.game.js L74-77） |
  | 1 | 鼠标左键 射击 · R 装弹 | 主循环首枪 `stats.shotsFired === 1`（nb.game.js L342） |
  | 2 | 靠近拾取 能量晶核/弹药/护盾 | `Pickups._apply()` 首次拾取（nb.entities.js L167） |
  | 3 | 清空本层 → 选择强化注入 | `_showUpgradeAndContinue()`（nb.game.js L196） |
  | 4 | ⚠ 检测到 Boss 信号 · 优先集火 | `_loadLevel()` Boss 层（nb.game.js L107） |
- 收尾：`win()`/`onPlayerDead()` 置 `_tutorialDone=true` 并 `hideTutorial()`；`toMenu()` 亦调用 `hideTutorial()`。
- 首局语义：`_tutorialShownOnce` 标记，重开/回菜单再开局不再重复（实测 `restart steps: []`）。

---

## 7. 问题 7：DESIGN §6 门槛 #2–#7 未落地（QA 问题 5）

### 现状
已由测试代理补齐（`_test_harness.cjs` + `_test_boss.cjs` + `_test_drone.cjs` + `_test_difficulty.cjs` + `_test_regression.cjs`），本次复核全部通过：

| 门槛 | 文件 | 断言数 | 结果 |
|---|---|---|---|
| #1 武器循环 + #2 命中盒 | `_realtest.cjs` | 4 | ✅ exit 0 |
| #3 Boss 契约 + #6 胜利条件 | `_test_boss.cjs` | 9 | ✅ exit 0 |
| #4 drone 自爆（含 #4e/#4f 新增回归） | `_test_drone.cjs` | 6 | ✅ exit 0 |
| #5 难度曲线 | `_test_difficulty.cjs` | 2 | ✅ exit 0 |
| #7 全模块回归 | `_test_regression.cjs` | 5 | ✅ exit 0 |

### 本轮新增回归断言（`_test_drone.cjs`）
- **#4e 引信倒计时结束自爆**：drone 置于 d=2.0（blastRadius 外、fuseRange 内）、`fuseT=0.001`，一帧后应自爆——旧实现（`===0` + 重新武装）下必然 FAIL，直接钉死 QA 问题 1。
- **#4f 爆炸边缘伤害 ≥ 1**：drone 置于 d≈1.79、清 `P.hurtT` 无敌窗后爆炸，验证 `Math.max(1,…)` 保底。

---

## 8. 问题 8：无头浏览器冒烟受限（QA §4）

**无法在本轮修复——环境限制，非项目缺陷。**
- 现象：Edge/Chrome headless 启动即崩溃：`FATAL mojo platform_channel.cc … 拒绝访问 (0x5)`。
- 原因：本执行沙箱禁止子进程打开命名管道/跨进程句柄，Chromium browser↔renderer 的 Mojo IPC 无法建立。
- 替代验证（已覆盖）：Node VM + 真实 three.min.js 加载全部 13 模块、`state: menu`、场景构建与命中判定路径可运行；全套 5 个测试文件通过。
- 建议：在正常桌面环境执行一次 `msedge --headless=new --disable-gpu --enable-unsafe-swiftshader --window-size=1280,720 --virtual-time-budget=4000 --screenshot=docs/smoke.png file:///…/index.html` 截图冒烟。

---

## 9. 回归验证（最终）

```
node _realtest.cjs        → exit 0（4/4 PASS）
node _test_boss.cjs       → exit 0（9/9 PASS）
node _test_drone.cjs      → exit 0（6/6 PASS，含新增 #4e/#4f）
node _test_difficulty.cjs → exit 0（2/2 PASS）
node _test_regression.cjs → exit 0（5/5 PASS）
```

静态校验：`node --check` 对全部修改过的 src 文件通过；13 模块 VM 加载顺序未变（#7a PASS）。

---

## 10. 备注

- 按任务约束未新增 src 模块、未改 index.html；`_realtest.cjs`/`_test_*.cjs` 加载列表与 index.html 一致。
- DESIGN.md §5.7 契约中 `NB.Settings.DEFAULTS` 现为可读对象；§4.2 引信行为已对齐（引信尽/贴脸自爆、拉开距离重置）。
- 已知遗留（非本轮清单）：QA 提示 1「菜单文案未提电弧枪」、提示 2「CFG.ENEMIES.boss 无 subtype 兜底 titan」为纯文案/兜底项，未纳入本轮修复范围，可随下一迭代处理。

*本报告为活文档：若后续调整难度缩放或引信数值，请同步回写 §3/§5 与对应测试断言。*

---

# R2 修复报告（追加）

> 角色：修复工程师（R2 Fix Agent）
> 修复日期：2025-08-17（会话内）
> 依据：QA_REPORT.md R2 复审问题 1/2/3（问题 1 = 回归门禁破坏；问题 2 = R2 验收缺口；问题 3 = 环境限制）
> 修改范围：测试侧文件（`_realtest.cjs` 适配复核、`_test_boss.cjs` #3f/#3g 复核、新增 5 个规格命名测试文件、删除中间态 `_test_r2.cjs`）+ 文档（`docs/TEST_REPORT.md` 附录 A 更新、`README.md` 测试清单、`docs/FIX_REPORT.md` 本节）
> 架构约束：未新增 src 模块、未改 index.html 加载顺序、未动任何 src/*（R2 实现已在上一轮合入工作区，本轮仅测试侧与文档侧）

## 0. 结论速览

| # | QA 问题 | 处置 | 验证 |
|---|---|---|---|
| 1 | `_realtest.cjs` #1 红：P1-9 后 L1 下 switchTo(2/3) 被拒，smg/arc 一枪未开（回归门禁破坏） | ✅ 已修复（适配行已在工作区合入，本轮复核 + 全套回归） | `_realtest.cjs` exit 0：pistol 84 / shotgun 16 / smg 39 / arc 76，4/4 PASS |
| 2 | R2_SPEC §9.2 的 5 个测试文件与 §7.2 增补断言未交付（验收缺口） | ✅ 已修复：§7.2 的 #3f/#3g 已在 `_test_boss.cjs`（复核通过）；§9.2 拆分交付 5 个规格命名文件（`_test_unlock/_test_feel/_test_perf/_test_colorblind/_test_balance.cjs`，合计 60 断言） | 5 文件全部 exit 0（13+7+16+13+11=60）；验收底线 88 ≥ 69 ✔ |
| 3 | 无头浏览器冒烟受限（沙箱拒绝浏览器 IPC，与 R1 记录一致） | ⚠️ 环境限制，无法在本轮修复（非项目缺陷） | 维持建议：桌面环境人工截图冒烟；Node VM 全模块加载与全套测试已覆盖逻辑层 |

**最终验证：R1 5 文件 + R2 5 新文件共 10 个测试全部退出码 0，合计 88 条断言全绿（R1 28 = 26 既有 + #3f/#3g；R2 60）；`node --check` 13 个 src 文件全通过；index.html 13 模块顺序未变、未新增 src 模块。**

## 1. 问题 1：`_realtest.cjs` 回归门禁红（QA 问题 1）——复核确认已修复

### 现状
R2_SPEC §9.1 要求的适配行已在工作区合入：`_realtest.cjs` `startGame()` 后、武器循环前存在 `NB.Game.level = 10;`（解锁 SMG L3 / 电弧 L5，覆盖全部 4 把武器），随后置 `state='paused'` 屏蔽 onAllCleared 干扰。QA 复审时缺失该行导致的 #1 红已在工作区消除。

### 复核证据（本轮实测）
```
damage dealt per weapon (3 shots): {"pistol":84,"shotgun":16,"smg":39,"arc":76}
shots actually fired per weapon:   {"pistol":3,"shotgun":1,"smg":3,"arc":2}
[PASS] #1 全部武器（4 把，含 smg/arc）均造成真实伤害且冷却推进有效
用例合计 4 · 失败 0 · exit 0
```
与 QA 临时验证脚本结论一致（smg 39 / arc 76）：P1-9 实现本身正确，问题仅在测试适配缺失，现已补齐。

## 2. 问题 2：R2 验收缺口（QA 问题 2）——已补齐 §7.2 增补 + §9.2 五个测试文件

### 2.1 §7.2 Boss 音效接线防回归（`_test_boss.cjs` #3f/#3g）
已在工作区合入并复核通过：
- **#3f**：stub `NB.Audio.sfx.bossIntro` 计数 → `E.spawnBoss(5)` 被调 1 次 ✅
- **#3g**：stub `NB.Audio.sfx.bossPhase` 计数 → 半血（过 66% 阈值）+ `E.update(0.05)` 驱动转阶段 → 被调 ≥1 次 ✅

### 2.2 §9.2 五个新测试文件（拆分交付）
初版曾以单一 `_test_r2.cjs`（60 断言，A–E 五节）交付，不符合 §9.2 的文件命名契约；本轮按规格拆分为 5 个**独立可运行**文件（各自新建 harness，互不依赖），断言内容与总数不变，`_test_r2.cjs` 已删除：

| 文件 | 覆盖（R2_SPEC） | 断言 | 实测 |
|---|---|---|---|
| `_test_unlock.cjs` | §2.5 P1-9 武器层数解锁（unlockLevel 数值 / L1 拒绝 / toast / 解锁 toast / 菜单文案） | 13 | ✅ exit 0 |
| `_test_feel.cjs` | §3.4 P1-10 手感（跳跃缓冲×2 / 冲刺冷却×2 / 装弹重置 cd / 死亡拦截） | 7 | ✅ exit 0 |
| `_test_perf.cjs` | §4.6 P1-11 性能（配置锁 / detect / draw call ≤40 / 障碍零普通网格 / 粒子档位 / 尘埃星空 / 弹幕峰值） | 16 | ✅ exit 0 |
| `_test_colorblind.cjs` | §5.4 P1-12 色盲（map 恒等 / RG·BY 关键对 / apply 映射与还原 / 不污染 theme / css / 持久化 / UI 行） | 13 | ✅ exit 0 |
| `_test_balance.cjs` | §6.3/§7.1 平衡基线锁 + subtype 遗留（武器数值 / 解锁 / 难度系数 / Boss base / Perks / subtype） | 11 | ✅ exit 0 |

关键实测数值：L10 静态 draw call 估算 27 ≤ 40、普通 Mesh 9 ≤ 20、障碍 InstancedMesh 7 ≤ 8；弹幕峰值 low 40 / std 60；色板关键对全命中（0xff0066→0xff6a00、0x00ff66→0x00bfff、0x00e6ff→0xbf00ff、0xffe600→0xff4000）；`hpScale(10)=2.386 ∈ [2.38,2.40]`；`spawnBoss(5).hp=1600 / (10).hp=3200`。

### 2.3 拆分适配（与合并版的行为差异，均已实测）
- `_test_feel.cjs`：前置 `NB.Game.startGame()` 初始化 `stats`（B6 断言 shotsFired）与 `weaponState`（B5 改弹匣），再铺 5×5 开放地图——语义与合并版 A 节先行完全一致。
- `_test_colorblind.cjs`：前置 `W.generate(1)` 建立 `World.theme`（D11 断言 world 色板依赖 theme.palette），合并版由 C 节 generate(10) 间接提供——拆分后显式化。
- `_test_perf.cjs`/`_test_balance.cjs`/`_test_unlock.cjs`：自足，无需额外前置。

## 3. 问题 3：无头浏览器冒烟受限（QA 问题 3）——环境限制，非项目缺陷

**无法在本轮修复，维持 QA/R2_SPEC §8 结论。**
- 现象：`msedge --headless=new` 启动即崩溃（`FATAL mojo platform_channel.cc … 拒绝访问 (0x5)` + crashpad `OpenProcess 拒绝访问`），与 R1 记录完全一致。
- 原因：本执行沙箱禁止子进程打开命名管道/跨进程句柄，Chromium browser↔renderer 的 Mojo IPC 无法建立。
- 替代验证（已覆盖）：Node VM + 真实 three.min.js 加载全部 13 模块（`state: menu`）、场景构建/命中判定/Boss/难度/性能/色板路径全部可运行；10 个测试文件全绿。
- 建议：在正常桌面环境执行一次 `msedge --headless=new --disable-gpu --enable-unsafe-swiftshader --window-size=1280,720 --virtual-time-budget=4000 --screenshot=docs/smoke_r2.png file:///D:/project/AIWork/DSH/One/index.html` 截图冒烟（与 R1 建议一致）。

## 4. 回归验证（最终，全量 10 文件）

```
node _realtest.cjs         → exit 0（4/4 PASS，含 §9.1 适配）
node _test_boss.cjs        → exit 0（11/11 PASS，含新增 #3f/#3g）
node _test_drone.cjs       → exit 0（6/6 PASS）
node _test_difficulty.cjs  → exit 0（2/2 PASS）
node _test_regression.cjs  → exit 0（5/5 PASS）
node _test_unlock.cjs      → exit 0（13/13 PASS）
node _test_feel.cjs        → exit 0（7/7 PASS）
node _test_perf.cjs        → exit 0（16/16 PASS）
node _test_colorblind.cjs  → exit 0（13/13 PASS）
node _test_balance.cjs     → exit 0（11/11 PASS）
```

- 稳定性：`_realtest.cjs` 与 R2 五个新文件各连跑 3 轮 0 失败。
- 静态校验：`node --check` 对 13 个 src 文件全部通过；index.html script 顺序未变（13 模块，无新增）；测试加载列表与 index.html 一致（#7a PASS）。
- 约束自检（R2_SPEC §9.3）：未新增 src 模块 ✔；文案全中文 ✔；无外部资源引用 ✔；既有 26 断言保持全绿（实际 28：含 #3f/#3g）✔；R2 新增 60 断言全绿 ✔。

## 5. 备注

- 本轮未改动任何 src/* 与 index.html（R2 实现已在上一轮合入工作区并经 QA 复审确认实现层完整）；修复聚焦测试侧交付与文档同步。
- `docs/TEST_REPORT.md` 附录 A 已按 5 文件结构回写（含拆分说明）；`README.md` 测试清单已补 R2 五个新文件。
- 遗留建议（非阻塞）：桌面环境人工截图冒烟（§3）；R2_SPEC §6.2 候选数值表待实机反馈触发。
