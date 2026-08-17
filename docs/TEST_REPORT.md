# NEON BREACH 3D · 自动化测试报告（TEST_REPORT）

> 角色：测试工程师（Test Automation）
> 执行日期：2025-08-17（会话内）
> 依据：docs/DESIGN.md §6 测试门槛（#1–#7）
> 运行环境：Node.js（真实 `vendor/three.min.js`，Node VM 加载 13 个 src 模块，无 WebGL / 无真实 DOM，全离线）
> 修改范围：仅测试侧文件（`_realtest.cjs` 修复 + 新增 `_test_*.cjs` 与 `_test_harness.cjs`）；**未修改任何 src/* 与 index.html**

---

## 0. 结论速览

| 门槛 | 用例 | 结果 | 退出码 |
|---|---|---|---|
| #1 | 武器循环回归（含修复） | ✅ 通过 | 0 |
| #2 | 命中盒回归（core/stalker/mech） | ✅ 通过 | 0 |
| #3 | Boss 契约 | ✅ 通过 | 0 |
| #4 | 新敌人 drone 自爆 | ⚠️ **3/4 通过，#4d 失败（实现缺口，见 §4）** | 1 |
| #5 | 难度曲线 | ✅ 通过 | 0 |
| #6 | 胜利条件 | ✅ 通过 | 0 |
| #7 | 全模块回归 | ✅ 通过 | 0 |

**总评：7 组门槛中 6 组全绿；#4 的功能本身可用（自爆/受伤/离场均生效），仅「从 `Enemies.list` 移除」一项契约未满足，需开发代理补一处 `kill()` splice（见 §4）。测试脚本全部如实反映状态，无一假绿。**

---

## 1. `_realtest.cjs` 缺陷修复清单（任务 1）

| 缺陷 | 修复内容 | 验证证据 |
|---|---|---|
| a) 武器循环第一次击杀即 `break`，后续武器从未被测 | 改为「击杀后 `E.spawn` 正确 respawn → 继续下一武器」；删除原 `if(enemy.hp<=0){break;}` 与下方死代码分支 | 实测 4 把武器全部产生伤害记录：`{"pistol":84,"shotgun":16,"smg":39,"arc":76}`，`smg`/`arc` 不再缺席 |
| b) respawn 死代码分支 | 删除，逻辑并入循环内统一 respawn | 代码无残留死分支 |
| c) 连续 3 次 `tryShoot` 未推进冷却（每武器实际只开 1 枪） | 每枪前置 `ws.cd=0; ws.reload=0;`（等价于 `P.update(dt)` 推进冷却） | 弹药消耗计数证明真开 3 枪：pistol=3、smg=3（目标 mech 85HP 打不死）；原实现 `undefined<=0` 不报错的隐患一并消除 |
| d) `results.smg` 无存在性断言（`undefined<=0` 静默通过） | 遍历 `CFG.WEAPONS` 全量断言：每个 key 必须存在且伤害 > 0、实际开火数 > 0 | 缺任一武器即 FAIL；当前 4 把（pistol/shotgun/smg/arc）全绿 |
| （新增）隐蔽 flake：残留后坐力使 #2 命中盒射线带上仰角 | #2 每轮射击前 `P.recoil=0` 后 `P.update(0.016)`，确保「眼睛高度水平射线」严格成立 | 修复前偶发 `core 伤害 0`（射线扫过命中盒顶部 1.65）；修复后连续 12 次运行 0 失败 |

---

## 2. 用例清单与结果（任务 2）

### #2 命中盒回归（`_realtest.cjs`）
对 core / stalker / mech 各 spawn 一次，眼睛高度（eyeY=1.55）水平射线单发 pistol：

| 用例 | 断言 | 结果 |
|---|---|---|
| #2 core | 伤害 > 0（28 ≥ 1） | ✅ hp 28 → 0，伤害 28 |
| #2 stalker | 伤害 > 0 | ✅ hp 18 → -10，伤害 28 |
| #2 mech | 伤害 > 0 | ✅ hp 85 → 57，伤害 28 |

### #3 Boss 契约（`_test_boss.cjs`）

| 用例 | 断言 | 结果 |
|---|---|---|
| #3a | `spawnBoss(5)` 返回 `{type:'boss'}` | ✅ type=boss |
| #3b | `hp>0` 且 `phase===1` | ✅ hp=1600 maxHp=1600 phase=1 |
| #3c | spawnBoss 调用 `HUD.showBossBar`（HUD stub 下无异常） | ✅ 调用记录 `show(1600,1600,"歼灭者")` |
| #3d | `damage` 至 0 → `onBossDefeated` 被调（stub NB.Game） | ✅ calls=1（subtype=titan） |
| #3e | 击杀后 `HUD.hideBossBar` 被调 | ✅ 调用记录含 hide |

### #4 新敌人 drone 自爆（`_test_drone.cjs`）

| 用例 | 断言 | 结果 |
|---|---|---|
| #4a | 逼近自爆后 `alive===false` | ✅ |
| #4b | 玩家受伤（P.hp 下降） | ✅ hp 100 → 99（爆炸距离≈1.76，衰减后 26×(1−d/1.8) 取整=1） |
| #4c | 从活跃列表移除（hitMeshes/alive 过滤） | ✅ |
| #4d | **从 `Enemies.list` 移除（契约字面要求）** | ❌ **FAIL：list 仍含已死亡 drone** |

### #5 难度曲线（`_test_difficulty.cjs`）

| 用例 | 断言 | 结果 |
|---|---|---|
| #5a | `hpScale(1) < hpScale(5) < hpScale(10)` | ✅ 1.000 < 1.496 < 2.386 |
| #5b | `spawnForLevel(10)` 平均 hp > `spawnForLevel(1)` | ✅ L1: 6 只 平均 hp≈28.0；L10: 22 只 平均 hp≈86–123（随类型权重随机波动，恒远大于 L1） |

### #6 胜利条件（`_test_boss.cjs`）

| 用例 | 断言 | 结果 |
|---|---|---|
| #6a | 第 10 层 spawnBoss 为最终 Boss（hive 蜂巢母体） | ✅ subtype=hive hp=3200 |
| #6b | 模拟击杀最终 Boss → `Game.state==='victory'` | ✅ state=victory |
| #6c | `HUD.showVictory` 可调用（真实 HUD + stub DOM）无异常 | ✅ calls=1 |
| #6d | `localStorage nb_highscore` 写入 | ✅ `[["nb_highscore","2500"]]`（+2500 分后写入） |

### #7 全模块回归（`_test_regression.cjs`）

| 用例 | 断言 | 结果 |
|---|---|---|
| #7a | 13 个模块 VM 加载无异常 | ✅ 13/13 加载成功 |
| #7b | `World.generate(1..10)` 全部连通（`_reachable` BFS） | ✅ 1–10 层全连通 |
| #7c | 出生舱完整（3×2 房间 + 2 宽门口 + 上/左封闭） | ✅ 1–10 层全部完整 |
| #7d | 玩家 `spawnPoint` 不在墙内 | ✅ 1–10 层全部合法 |
| #7e | `CFG.WEAPONS.length===4` 且 HUD slots 生成 4 格（stub DOM 下查 innerHTML） | ✅ weapons=4、slots=4（pistol/shotgun/smg/arc） |

---

## 3. 运行方式与退出码（实测）

```powershell
node _realtest.cjs        # exit 0
node _test_boss.cjs       # exit 0
node _test_drone.cjs      # exit 1（仅 #4d 契约缺口，见 §4）
node _test_difficulty.cjs # exit 0
node _test_regression.cjs # exit 0
```

稳定性：`_realtest.cjs` 连跑 12 次 0 失败；boss/difficulty/regression 各连跑 8 次 0 失败；drone 连跑 8 次均为「仅 #4d 失败」，a/b/c 恒定通过（非 flake）。

---

## 4. 发现：drone 契约实现缺口（需开发代理处理，测试侧不改 src）

**缺口**：`NB.Enemies.kill()`（`src/nb.enemies.js`）只把实体标记 `alive=false` 并从场景移除 mesh，**从未从 `this.list` 中 splice 死亡实体**。因此：

- `Enemies.list` 会累积所有已死亡敌人（drone、普通敌人、Boss 均如此），靠 `alive` 标志在各处过滤。
- 契约 DESIGN §6 #4 与 §5.2 要求「自爆后从 list 移除」，当前实现不满足 → **#4d 失败**。
- 影响面：`list` 长度只增不减（长局/高层会缓慢膨胀）；`_minimap`/血条遍历会多跑无效项；契约明确要求移除。

**建议修复（一行级）**：在 `kill()` 内（Boss 分支与普通分支）移除实体，例如：

```js
const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);
```

**测试侧处理**：按任务要求「不自行改 src 实现」，将 #4d 如实标记为失败并写明缺什么；一旦开发代理合入 splice，`node _test_drone.cjs` 应即转绿（#4a/b/c 已全部通过）。

---

## 5. 观察项与建议（非门槛失败）

1. **drone 边缘自爆伤害取整可能为 0**：`_explode` 中 `Math.round(26 × (1 − d/1.8))` 在爆炸距离 d≈1.8 时取整为 0（本次用例刻意让爆炸发生在 d≈1.76 才得到 1 点伤害）。建议开发侧 `Math.max(1, …)` 保底 1 点，避免「自爆却不掉血」的观感问题。
2. **测试脚手架可复用**：新增 `_test_harness.cjs` 统一了 13 模块 VM 加载、DOM/WebGL 桩、记录型 localStorage 与断言 runner；后续新增用例只需 `require` 它，保持测试间隔离（每脚本独立沙箱）。

---

## 6. 交付文件清单

| 文件 | 说明 |
|---|---|
| `_realtest.cjs` | 修复后：#1 武器循环（respawn/冷却/smg 断言）+ #2 命中盒回归 |
| `_test_harness.cjs` | 新增：共享测试脚手架（VM 环境 + 桩 + runner） |
| `_test_boss.cjs` | 新增：#3 Boss 契约 + #6 胜利条件 |
| `_test_drone.cjs` | 新增：#4 自爆蜂群（#4d 如实失败） |
| `_test_difficulty.cjs` | 新增：#5 难度曲线 |
| `_test_regression.cjs` | 新增：#7 全模块回归 |
| `docs/TEST_REPORT.md` | 本报告 |

*本报告为活文档：开发代理合入 §4 缺口修复后，应重跑 `node _test_drone.cjs` 确认转绿并回写本表。*

---

# 附录 A · R2 迭代追加（R2_SPEC 验收）

> 执行日期：2026-08-17（会话内）
> 依据：docs/R2_SPEC.md §9 测试门槛（既有 26 断言保持全绿 + 新增 ≈43 断言，合计 ≥69）
> 范围：仅测试侧文件（`_realtest.cjs` 适配、`_test_harness.cjs` 增补导出、`_test_boss.cjs` 增补、新增 `_test_r2.cjs` 并随后按 §9.2 拆分为 5 个规格命名文件）；**未修改任何 src/* 与 index.html**

## A.0 结论速览

| 文件 | 用例数 | 结果 | 退出码 |
|---|---|---|---|
| `_realtest.cjs`（R1，已适配 §9.1） | 4 | ✅ 通过 | 0 |
| `_test_boss.cjs`（R1 + #3f/#3g） | 11 | ✅ 通过 | 0 |
| `_test_drone.cjs`（R1） | 6 | ✅ 通过 | 0 |
| `_test_difficulty.cjs`（R1） | 2 | ✅ 通过 | 0 |
| `_test_regression.cjs`（R1） | 5 | ✅ 通过 | 0 |
| `_test_unlock.cjs`（R2 新增，§2.5 P1-9） | 13 | ✅ 通过 | 0 |
| `_test_feel.cjs`（R2 新增，§3.4 P1-10） | 7 | ✅ 通过 | 0 |
| `_test_perf.cjs`（R2 新增，§4.6 P1-11） | 16 | ✅ 通过 | 0 |
| `_test_colorblind.cjs`（R2 新增，§5.4 P1-12） | 13 | ✅ 通过 | 0 |
| `_test_balance.cjs`（R2 新增，§6.3/§7.1） | 11 | ✅ 通过 | 0 |
| **合计** | **88** | **全部通过** | **全部 0** |

**R2 五项功能（P1-9 解锁 / P1-10 手感 / P1-11 性能 / P1-12 色盲 / 平衡复核 + 遗留修复）经代码核查与 62 条新断言全部验证实现完整，无实现缺口，无失败用例。** 验收底线（≥69 条、全部退出码 0）达成：88 ≥ 69 ✔。

## A.1 测试侧改动清单

| 文件 | 改动 | 依据（R2_SPEC） |
|---|---|---|
| `_realtest.cjs` | `startGame()` 后、武器循环前加 `NB.Game.level = 10;` | §9.1：P1-9 后 L1 下 `switchTo(2/3)`（SMG L3/电弧 L5）会被拒绝，武器回归必须解锁到 L10 才能跑满 4 把 |
| `_test_harness.cjs` | 导出 `dispatch(tg, type, ev)`（向已注册监听对象派发事件） | §3.4 冲刺用例需模拟按住 Shift/W 的 `keydown` |
| `_test_boss.cjs` | 增补 #3f/#3g：stub `sfx.bossIntro` / `sfx.bossPhase` 计数 | §7.2 Boss 音效接线防回归 |
| `_test_unlock.cjs` | 新增（13 断言） | §9.2 `_test_unlock.cjs`（≈9） |
| `_test_feel.cjs` | 新增（7 断言） | §9.2 `_test_feel.cjs`（≈6） |
| `_test_perf.cjs` | 新增（16 断言） | §9.2 `_test_perf.cjs`（≈8） |
| `_test_colorblind.cjs` | 新增（13 断言） | §9.2 `_test_colorblind.cjs`（≈8） |
| `_test_balance.cjs` | 新增（11 断言） | §9.2 `_test_balance.cjs`（≈10） |

> **拆分说明（R2 修复轮）**：初版以单一 `_test_r2.cjs`（60 断言，5 大节 A–E）交付，随后按 §9.2 的文件命名契约拆分为上表 5 个独立文件，断言内容与总数（60）不变；`_test_r2.cjs` 已删除，避免与规格命名重复。

## A.2 R2 新增 5 文件用例结果（原 `_test_r2.cjs` A–E 节，拆分后逐文件独立运行）

### A 武器层数解锁（P1-9，13 条，§2.5）— 全绿
- `CFG.WEAPONS[2].unlockLevel === 3`、`[3] === 5`；手枪/霰枪无 `unlockLevel`（L1 即用）。
- 开局 L1：`isUnlocked(2/3) === false`；`switchTo(2)` 返回 `false` 且 `weaponIdx` 不变（0）；拒绝时 `HUD.toast` 收到「⚠ 等离子速射 需抵达数据层 3 解锁」。
- L3：`isUnlocked(2) === true` 且 `switchTo(2) === true` → `weaponIdx === 2`；L4 电弧未解锁；L5 解锁且 `switchTo(3)` 成功。
- `_loadLevel`（层 3）触发「🔓 等离子速射 已解锁」toast；菜单态（level=1）无解锁 toast。
- `toMenu()` 后 `overlay.innerHTML` 含「电弧枪」「3 层解锁」「1 / 2 / 3 / 4」（MENU_HTML 文案同步，含 FIX_REPORT §10 遗留 #1 修复验证）。

### B 手感微调（P1-10，7 条，§3.4）— 全绿
- 跳跃缓冲：空中缓冲 0.1s 落地仍起跳（`vy=4.976 > 0`）；窗口耗尽后落地不跳（`vy===0`）。
- 冲刺冷却：松开 Shift 后 `_sprintCd === 0.25`；冷却期内位移 ≈ `4.6×0.016`（0.0736，无 sprintMul），冷却结束 ≈ `4.6×1.65×0.016`（0.1214，加速生效）。
- 装弹完成瞬间 `ws.cd` 重置为 0（ammo 0→10）；死亡后 `tryShoot` 被拦截（弹药/开火计数不变）。

### C 渲染性能（P1-11，16 条，§4.6）— 全绿
- 配置锁：low/std 粒子 450/900、尘埃 300/600、星空 250/500、弹幕 40/60；`detect` 低配机→low、高配机→std。
- L10 静态 draw call 估算（scene isMesh 总数）= **27 ≤ 40**；普通 Mesh = **9 ≤ 20**；障碍零普通网格（`isMesh && !isInstancedMesh && userData.tile` 不存在）；障碍 InstancedMesh = **7 ≤ 8**（L10 网格含 10 格障碍：pillar 3 / crate 3 / barrier 2 / bunker 2）。
- 粒子预算随档位 std=900 / low=450；低配连发 600 粒 → 活跃 ≤ 450。
- 尘埃点数 300(low)/600(std)、星空 250(low)/500(std)。
- 弹幕峰值保护：low 连发 50 → list=40 且最新一发（x=49）在列、最早（x=0）已移除；std 连发 70 → list=60。

### D 色盲模式（P1-12，13 条，§5.4）— 全绿
- `Settings.DEFAULTS.palette === 0` 且设置 UI 行（`_els.palette`）已建。
- 关键对全命中：`map(0xff0066,1)=0xff6a00`、`map(0x00ff66,1)=0x00bfff`（红/绿可区分）、`map(0x00ffff,1)=0x00ffff`（青保持）、`map(0x00e6ff,2)=0xbf00ff`、`map(0xffe600,2)=0xff4000`。
- `apply(1)` 改写 `CFG.ENEMIES.mech/stalker`、武器色（arc `0x66ff33→0x33ccff`）、Boss 主色；`apply(0)` 幂等还原。
- `apply(1)` 后 `World.palette` 首色被映射（`0xff3355→0xff8833`）且 `theme.palette` 本体未变（不污染共享主题）。
- `Palette.css(0x0f6,1)` 返回合法 `#rrggbb`（`#0000f6`）且 ≠ 原色；`palette` 持久化走 `nb_settings` 通道（save→load 保持 1）。

### E 数值基线锁 + 遗留（§6.3 / §7.1，11 条）— 全绿
- 武器基线：pistol {28, 0.26, 0.012, 1} / shotgun {16, 0.72, 0.14, 8} / smg {13, 0.07, 0.05, 1} / arc {38, 0.5, 0.02, 1, pierce:2}；解锁 smg=3、arc=5。
- 难度系数：hpBase 0.10 / hpQuad 0.006 / dmgBase 0.045 / countCap 22 / eliteCap 0.32；`hpScale(10)=2.386 ∈ [2.38, 2.40]`。
- Boss：base {1600, 20, 6, 2500}；`spawnBoss(5).hp=1600`、`spawnBoss(10).hp=3200`。
- Perks：might max5×1.15 / rapid max4×0.85 / precision max5×0.08 / bulwark max3 / regen max3×1.5 / vampire max3×5。
- 遗留：`CFG.ENEMIES.boss.subtype === 'titan'`（§7.1）。

### F Boss 音效接线（`_test_boss.cjs` #3f/#3g，2 条，§7.2）— 全绿
- #3f：stub `sfx.bossIntro` 计数 → `spawnBoss(5)` 被调 1 次。
- #3g：stub `sfx.bossPhase` 计数 → 半血（过 66% 阈值）+ `Enemies.update(0.05)` 驱动转阶段 → 被调 ≥1 次。

## A.3 说明与观察

1. **R2_SPEC §5.4 #5 示例与 §5.2 算法的一处出入**：示例写「`CFG.WEAPONS[2].color` 被映射」，但 SMG 品红 `0xff00cc`（色相 312°）不在红绿位移区间 `[0,30]∪[330,360]∪[80,160]`，RG 模式下保持不变；实际被映射的武器色是绿色系 arc `0x66ff33 → 0x33ccff`（105°→195°）。测试按算法断言 arc（D10）并在测试内注释注明——以算法契约为准。
2. **A13 的 overlay 断言**：harness 的 `el()` 桩 `innerHTML` 可写读（`set` 存储 / `get` 返回），并临时让 `getElementById('startBtn')` 返回 `null` 以走真实 MENU_HTML 还原路径——R2_SPEC §9 注的「降级为人工核对项」未启用，行为级断言成立。
3. **`_test_unlock.cjs` A13 之后的世界状态**：A 节 `toMenu()` 会 `World.dispose()` 清空网格；B 节（`_test_feel.cjs`）随即手工铺设 5×5 开放地图隔离移动/碰撞干扰；C 节（`_test_perf.cjs`）重新 `generate(10)` + `buildThree` 统计静态网格——各文件各节互不依赖，顺序可重排。
4. **稳定性**：`_realtest.cjs`（适配后）与 R2 五个新文件各连跑 3 次 0 失败；其余 4 个 R1 文件未受本轮改动影响（仅 `_test_harness.cjs` 增补导出、`_test_boss.cjs` 增补用例）。
5. **R1 全绿保持**：26 条 R1 断言全部通过，其中 `_realtest.cjs` 因 P1-9 解锁机制（L1 拒绝 SMG/电弧）按 R2_SPEC §9.1 的既定适配解锁到 L10 后恢复全绿，语义（4 把武器均造成真实伤害、冷却推进有效）不变。

*本附录为活文档：后续迭代（R3+）新增功能时应同步扩展 R2 五个测试文件或新建 `_test_r3.cjs`，并回写本表。*
