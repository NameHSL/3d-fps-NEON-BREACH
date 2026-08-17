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
