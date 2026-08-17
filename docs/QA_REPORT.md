# NEON BREACH 3D · QA 审查报告

> 审查角色：测试工程师（QA，只读审查）
> 审查对象：`D:\project\AIWork\DSH\One`（NEON BREACH 3D，Three.js r128，离线，中文 UI）
> 审查范围：静态语法检查 / index.html 完整性核对 / DESIGN.md §5 契约交叉核对 / 冒烟测试（尽力而为）/ 回归基线复核
> 审查日期：2025-08-17（会话内）

---

## 1. 检查项清单与结果

| # | 检查项 | 方法 | 结果 |
|---|---|---|---|
| 1 | 13 个 src/*.js 静态语法检查 | `node --check` 逐文件 | ✅ 全部通过（0 语法错误） |
| 2 | index.html script 列表 ↔ src/ 目录一一对应 | 逐行比对 | ✅ 13 个模块顺序/缺漏/多余均无误 |
| 3 | _realtest.cjs 模块加载列表 ↔ index.html | grep 比对 | ✅ 同 13 个模块、同顺序 |
| 4 | CFG.ENEMIES 各 type ↔ NB.Models.enemy(type) 分支 | 双向枚举 | ✅ 5 类全对应（含 boss/drone） |
| 5 | DESIGN.md §5 契约函数「实现处 + 调用处 + 签名」 | grep 跨文件核对 | ⚠️ 函数级全部就位；2 处行为级偏差（见 §3 问题 1/2） |
| 6 | P0-1 命中盒（§5.5）验收 | 代码核对 + _realtest.cjs | ✅ 隐形命中盒已挂载；pistol 单发命中 28 伤害 |
| 7 | 回归基线 `node _realtest.cjs` | 实际运行 | ⚠️ exit 0 但为「假绿」（仅手枪被测，见问题 2） |
| 8 | DESIGN §6 测试门槛 #2–#7（Boss/新敌人/难度/胜利断言） | glob 查找测试文件 | ❌ 未落地（无 _boss.cjs 等） |
| 9 | 冒烟测试（无头浏览器截图） | Edge/Chrome headless | ❌ 环境受限无法执行（沙箱拒绝浏览器 IPC，见 §4） |

---

## 2. 通过项（证据）

### 2.1 静态语法
`node --check` 对 `src/` 下 13 个文件全部返回 OK：nb.core / nb.input / nb.audio / nb.settings / nb.perks / nb.world / nb.models / nb.entities / nb.enemies / nb.player / nb.renderer / nb.hud / nb.game。无语法错误。

### 2.2 完整性核对
index.html（L142–155）按以下顺序加载，与 src/ 目录 13 个文件一一对应、无缺漏、无多余引用：

```
vendor/three.min.js → nb.core → nb.input → nb.audio → nb.settings → nb.perks
→ nb.world → nb.models → nb.entities → nb.enemies → nb.player
→ nb.renderer → nb.hud → nb.game
```

`_realtest.cjs` L23 的 VM 加载列表与 index.html 完全一致（同序同 13 模块）。

### 2.3 CFG.ENEMIES ↔ Models.enemy 双向覆盖（含 boss/drone）

| CFG.ENEMIES type（nb.core.js L34-42） | Models.enemy 分支（nb.models.js L84-193） |
|---|---|
| core 漂浮核心 | `type==='core'` ✅ |
| stalker 潜行蛛机 | `type==='stalker'` ✅ |
| mech 重装机甲 | `else` 分支（mech）✅ |
| drone 自爆蜂群 | `type==='drone'` ✅（含 blink 警示灯、thrust） |
| boss | `type==='boss'` → `Models.boss(subtype)` ✅ |

反向亦成立：enemy() 不引用任何未在 CFG.ENEMIES 定义的 type。Boss 双 subtype（titan 歼灭者 / hive 蜂巢母体）在 `Models.boss()`（L196-297）均有独立分支，且各挂隐形命中盒（`_hitboxFor(def,'titan'/'hive')`，HITBOXES 表 L46-53 含 core/stalker/mech/drone/titan/hive 六项）。

### 2.4 DESIGN.md §5 契约函数核对（实现 ↔ 调用 ↔ 签名）

| 契约 | 实现处 | 调用处 | 签名一致性 |
|---|---|---|---|
| `Enemies.spawnBoss(level)→bossEntity` | nb.enemies.js L327 | nb.game.js L91-101（level 实参） | ✅ 返回含 type/subtype/hp/maxHp/phase/phaseHp/attackTimer/mesh/alive/x/z/y/radius，挂 mesh.userData.enemyRef |
| `Game.onBossDefeated(boss)` | nb.game.js L199 | nb.enemies.js L290（kill 内 `e.type==='boss'` 分支） | ✅ |
| `World.arenaForBoss()→{x,z}` | nb.world.js L351 | nb.game.js L94/L162（对象访问 .x/.z）、nb.enemies.js L47（数组解构 [ax,az]） | ✅ 实现返回「数组 + 附带 .x/.z 属性」，两种调用均兼容 |
| `HUD.showBossBar(hp,max,name)` | nb.hud.js L335 | nb.enemies.js L351（spawnBoss）/ L417（_updateBoss 每帧） | ✅ |
| `HUD.hideBossBar()` | nb.hud.js L356 | nb.enemies.js L289（kill） | ✅ |
| `HUD.showVictory(stats,isRecord)` | nb.hud.js L410 | nb.game.js L237（win()） | ✅ |
| `Enemies.hpScale(level)` | nb.enemies.js L25 | L123（spawn 计算 hp） | ✅ 公式与 §5.4 一致 |
| `Enemies.dmgScale(level)` | nb.enemies.js L27 | L239（_fire）/ L315（_explode） | ✅ |
| `Game.toMenu()` | nb.game.js L287 | HUD `_btnToMenu` L479、暂停面板 L270 | ✅ |
| `Game.restartRun()` | nb.game.js L303 | HUD `_btnRestart` L474、暂停面板 L269 | ✅ |
| `Game.win()` | nb.game.js L224 | L219（onBossDefeated 内 finalLayer） | ✅ |
| `Enemies._updateBoss(boss,dt)` | nb.enemies.js L356 | L144（update 内 `type==='boss'` 分支） | ✅ |
| `Enemies._explode(e)` | nb.enemies.js L309 | L163（update 内 drone 分支） | ✅ |
| `Audio.sfx.bossIntro/bossHit/bossPhase` | nb.audio.js L67/73/74 | nb.enemies.js L352/L273/L438 | ✅ |
| `CFG.BOSS / CFG.DIFFICULTY / CFG.ENEMIES.drone` | nb.core.js L56-69/L45-53/L39 | 读取方 nb.enemies.js / nb.game.js | ✅ |
| `Models.weapon('arc')`（P1-1） | nb.models.js L342 | 由 Player 初始化按 CFG.WEAPONS 遍历 | ✅ |
| `Player.tryShoot` Digit4→switchTo(3) + pierce | nb.player.js L115/L214-228 | — | ✅ |
| `Entities.Pickups._apply` ammo 槽 3 | nb.entities.js L174 | — | ✅ |
| `Settings.DEFAULTS` 增 shake/crosshair/dmgNumbers/difficulty | **✗ 缺失** | Enemies._diff() L20-23 读 `values.difficulty`（恒回退 1） | ❌ 见问题 3 |
| `HUD.showPauseMenu` | nb.hud.js L429 | nb.game.js L266-271 | ✅ 继续/设置/重开/回主菜单 4 按钮齐全 |
| `HUD.showTutorialStep/hideTutorial` | nb.hud.js L449/L470 | **✗ 无任何调用** | ❌ 见问题 4 |
| `Game.stats` 五字段 + `state='victory'` | nb.game.js L66/L30 | shotsFired 于 player.js L175 自增、timeSec 于 _loop L315 累计 | ✅ |

### 2.5 P0-1 命中盒验收（§5.5）
隐形命中盒配置与 DESIGN 表一致：core `[0.9,1.5,0.9]@y0.35`、stalker `[0.8,1.7,0.8]@y1.45`、mech `[1.0,1.8,1.0]@y1.0`，乘组 scale 后世界顶均 ≥ EYE_H+0.1=1.65（core 1.65 / stalker 1.67 / mech 2.62 / drone 1.66）。`_realtest.cjs` 实测 pistol 单发命中（伤害 28 = 手枪单发伤害），命中判定修复生效。

---

## 3. 问题列表（按严重程度）

### 🔴 问题 1【中 · 功能逻辑】drone 自爆「引信倒计时」永不结束（P0-6 行为偏离）
- 位置：`src/nb.enemies.js` L153-163（drone 分支）
- 细节：自爆条件 `if (d < def.blastRadius || (e.fuseT >= 0 && e.fuseT <= 0))` 中 `e.fuseT >= 0 && e.fuseT <= 0` 等价于 `e.fuseT === 0`；而 `fuseT` 每帧 `-= dt`（dt≈0.0167），几乎不可能恰为 0。且 L156 `if (e.fuseT < 0) { e.fuseT = def.fuse ... }` 会在倒计时穿过 0 的下一帧**重置引信**。
- 后果：引信结束自爆永不触发，蜂群只有贴脸（d < blastRadius=1.8）才爆；玩家拉开距离即可无伤风筝，与 DESIGN §4.2「引信结束/贴脸时自爆」不符，精英「闪烁更快、爆炸半径 2.3」的定位也弱化。
- 建议：条件改为 `d < def.blastRadius || e.fuseT <= 0`，并去掉每帧重置（改为 `fuseT < 0` 时保持负数即可）。

### 🔴 问题 2【中 · 回归防线】`_realtest.cjs` 输出为假绿（DESIGN §1.3 痛点 2 未修复）
- 位置：`_realtest.cjs` L42-57
- 细节：实测输出 `damage dealt per weapon (3 shots): {"pistol":28}` → `ALL WEAPONS DEAL REAL DAMAGE`（exit 0）。但：
  1. L48 `if(enemy.hp<=0){break;}` —— 手枪一轮即击杀敌人（28 hp），霰枪/SMG **从未被测试**；
  2. 3 次 `tryShoot` 之间未推进 `ws.cd`（`cd` 首次射击后被设为 fireRate），实际每武器只开 **1 枪**；
  3. `results.smg` 为 `undefined`，`undefined<=0` 为 false，连报错都不会报。
- 后果：门禁名义通过，实际回归覆盖仅「手枪 1 枪」；DESIGN §6 门槛 #1 要求的三处修复（respawn 重构 / 推进 cd / `!results.smg` 即 FAIL）均未落地。
- 注：本文件属测试代理职责（QA 只读，未改动）。

### 🟡 问题 3【低 · P1 契约缺口】Settings.DEFAULTS 未按 §5.7 增加新字段
- 位置：`src/nb.settings.js` L7（DEFAULTS 仅 mouseSens/invertX/invertY/fov/volume）
- 细节：§5.7 契约要求新增 `{ shake:1, crosshair:0, dmgNumbers:1, difficulty:1 }`。缺失导致：`Enemies._diff()`（L20-23）恒返回 1（难度选项无效、数值曲线不随难度缩放）；`HUD.dmgNumber`（L369）的开关判断恒为「开」。
- 影响：P1-5（设置扩充）未落地；不阻塞 P0 功能，但「字段先行」约定未兑现。

### 🟡 问题 4【低 · P1 缺失调用】新手引导函数未接线
- 位置：`src/nb.hud.js` L449/L470 实现 `showTutorialStep(i)` / `hideTutorial()`，全工程 grep 无调用者。
- 后果：§5.7 契约「调用：nb.game.js / nb.entities.js 事件触发」缺失，P1-2 新手引导不会出现。

### 🟡 问题 5【低 · 测试缺口】DESIGN §6 门槛 #2–#7 未落地
- `_boss.cjs` 不存在（glob 仅 `_realtest.cjs`）；命中盒回归断言（core/stalker/mech 各一枪）、Boss 契约断言（spawnBoss/onBossDefeated/showBossBar）、drone 自爆断言、难度曲线断言、胜利条件断言均未实现。验收节奏「#3/#4/#5/#6 绿」无从验证。

### ⚪ 提示 1【P1 · 文案】电弧枪未入菜单文案
- index.html L133 与 nb.game.js MENU_HTML（L21-22）仍写「1/2/3 切换武器 · 三把武器」，未提第 4 把电弧枪（CFG.WEAPONS 已有 4 把、HUD 槽位自动生成 4 格）。纯文案滞后，无功能影响。

### ⚪ 提示 2【设计兜底】`Models.enemy('boss')` 恒取 titan
- nb.core.js `CFG.ENEMIES.boss` 无 `subtype` 字段 → nb.models.js L86 兜底 `|| 'titan'`。实际 Boss 生成走 `Models.boss(subtype)`（enemies.js L333），仅当 models 缺失时才走兜底，当前无实际影响；建议补 `subtype` 字段或注明兜底语义。

---

## 4. 冒烟测试记录（尽力而为）

- 尝试浏览器：`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（存在）、`C:\Program Files\Google\Chrome\Application\chrome.exe`（存在）。
- 命令：`--headless=new --disable-gpu --enable-unsafe-swiftshader --window-size=1280,720 --virtual-time-budget=4000 --screenshot=docs\smoke.png file:///.../index.html`（Edge 原样；Chrome 追加 `--no-sandbox --disable-crash-reporter`）。
- 结果：**均启动即崩溃，无截图产出**。崩溃签名一致：`FATAL mojo platform_channel.cc Check failed: 拒绝访问 (0x5)` + `crashpad ... OpenProcess 拒绝访问`。
- 原因判定：当前执行沙箱（DSH 受限模式）禁止子进程打开命名管道 / 跨进程句柄，Chromium 内部 browser↔renderer 的 Mojo IPC 无法建立 → 无头浏览器在本环境不可运行。**属运行环境限制，非项目缺陷**；未将失败计入项目问题。
- 替代验证（已执行）：Node VM + 真实 three.min.js（`_realtest.cjs`）加载全部 13 模块无异常、场景构建/射线命中路径可运行（`state: menu | THREE real: true`）。建议在正常桌面环境重跑一次截图冒烟。

---

## 5. 结论

- **静态与完整性**：13 个模块语法全绿；index.html ↔ src/ ↔ _realtest.cjs 三方加载清单与顺序完全一致。
- **契约**：DESIGN §5 全部函数级契约（Boss / 胜利 / 难度曲线 / 新敌人 / 命中盒 / 暂停菜单 / 统计）实现与调用齐备、签名一致；`arenaForBoss` 以「数组+属性」双兼容返回，两种调用风格均可工作。
- **主要风险**：
  1. drone 引信永不倒计时结束（问题 1）——P0-6 核心机制行为偏离，需修 1 行条件；
  2. `_realtest.cjs` 假绿（问题 2）——门禁未提供真实覆盖，需测试代理按 §6-1 修复。
  3. §6 门槛 #2–#7 断言缺失（问题 5），验收证据链不完整。
- **整体判定**：核心 P0 功能契约完整、代码健康、命中判定已修复，但存在 1 个明确的功能逻辑缺陷（drone 引信）与回归门禁假绿，按 DESIGN §6「全部通过才算本迭代完成」的标准，**本轮不建议直接发布**；上述问题修复成本低，修复后可放行。P1 项（问题 3/4/5、提示 1）可随下一迭代排期。

*报告生成：QA 只读审查 · 未改动 src/*、index.html、_realtest.cjs 及 docs/ 下其他文件。*

---

# R2 复审结论（追加）

> 审查角色：测试工程师（QA，R2 复审，只读）
> 审查对象：R2_SPEC.md（R2-1）声明的 P1-9/10/11/12 契约 + §6 平衡基线 + §7 遗留修复 vs `src/` 实际实现；R1 五测试回归；冒烟（尽力而为）
> 审查日期：2025-08-17（会话内）
> 权限说明：仅追加本小节；未改动 src/*、index.html、_test_*.cjs 及 docs/ 下其他文件。

## 1. 检查项清单与结果

| # | 检查项 | 方法 | 结果 |
|---|---|---|---|
| 1 | 13 个 src/*.js 静态语法 | `node --check` 逐文件 | ✅ 全部通过（0 语法错误） |
| 2 | index.html script 列表 ↔ src/ 文件清单 | 逐行比对 | ✅ 13 模块同序、无缺漏、无多余（vendor/three.min.js + nb.core→nb.game） |
| 3 | R2_SPEC 契约交叉核对（§2.4/§4.5/§5.3/§7） | grep 跨文件「实现处 + 调用处 + 签名」 | ✅ 全部就位且签名一致（见 §2.3 表） |
| 4 | R1 五测试回归（26 断言） | node 逐个运行 | ❌ 25 绿 / 1 红（`_realtest.cjs` #1 失败，见问题 1） |
| 5 | 冒烟（msedge --headless=new 截图） | 本轮仅尝试 1 次 | ⚠️ 环境限制失败（同 R1 签名，见 §3） |

## 2. 通过项（证据）

### 2.1 静态语法与完整性
`node --check` 对 src/ 下 13 个文件（nb.core / nb.input / nb.audio / nb.settings / nb.perks / nb.world / nb.models / nb.entities / nb.enemies / nb.player / nb.renderer / nb.hud / nb.game）全部 OK。index.html L142-155 按 `nb.core → nb.game` 固定顺序加载 13 个模块，与 src/ 目录一一对应；未新增 src 模块（R2 新对象均挂 nb.core.js：`NB.Palette`、`CFG.RENDER_QUALITY`）✅。

### 2.2 R2 契约数值锁定（nb.core.js）
- P1-9：`CFG.WEAPONS[2].unlockLevel === 3`（等离子速射）、`[3].unlockLevel === 5`（电弧枪）；手枪/霰枪无 `unlockLevel`（L1 即用）✅
- P1-10：`CFG.PLAYER.jumpBuffer === 0.12`、`sprintCd === 0.25` ✅
- P1-11：`CFG.RENDER_QUALITY = { low:{particles:450,dust:300,sky:250,projectiles:40}, std:{particles:900,dust:600,sky:500,projectiles:60}, detect(env) }`（std == R1 现状）✅
- §6：武器 28/16×8@0.72/13@0.07/38·pierce2；`DIFFICULTY.hpBase=0.10/hpQuad=0.006/dmgBase=0.045/countCap=22/eliteCap=0.32`；`BOSS.base={hp:1600,dmg:20,projSpeed:6,score:2500}` ✅
- §7.1：`CFG.ENEMIES.boss.subtype === 'titan'`（数据表补齐，兜底链「数据默认 + 代码兜底」双保险）✅

### 2.3 契约交叉核对表（实现 ↔ 调用 ↔ 签名一致）

| 契约（R2_SPEC） | 实现处 | 调用处 | 结论 |
|---|---|---|---|
| `Player.isUnlocked(i)→boolean`（§2.4） | nb.player.js L172（`!w\|\|!w.unlockLevel` 或 `!Game/!level` 视为已解锁，与规格语义逐条一致） | nb.player.js L182（switchTo 拒绝分支）；nb.hud.js L173（update 槽位刷新） | ✅ |
| `Player.switchTo(i)→boolean`（§2.4） | nb.player.js L179（未解锁 → toast「⚠ …需抵达数据层 N 解锁」+ sfx.empty + return false；成功 return true） | nb.player.js L124-127（Digit1-4）；`_realtest.cjs` 等测试 | ✅ |
| HUD 槽位锁态渲染（§2.4，update 内部） | nb.hud.js L170-187（`🔒` 替换数字 + 灰化边框 + `title="数据层 N 解锁"`；解锁恢复数字；`data-i` 结构不变，回归 #7e 安全） | 自身每帧 | ✅ |
| `Game._loadLevel()` 解锁 toast（§2.4） | nb.game.js L93（`w.unlockLevel === this.level` → toast「🔓 …已解锁」；startGame L1 不触发，_continue 递增后触发） | 自身 | ✅ |
| `MENU_HTML` 文案同步（§2.4，兼修 FIX_REPORT §10 #1） | nb.game.js L21（「③ 等离子速射（3 层解锁）④ 电弧枪·穿透（5 层解锁）」） | Game.toMenu()（L322 还原 overlay） | ✅ |
| 跳跃缓冲（§3.2） | nb.player.js L111-114（按下 Space 写缓冲 → 落地窗口内起跳并清零） | 自身 update() | ✅ |
| 冲刺冷却（§3.2） | nb.player.js L93-97（松开后 `_sprintCd = 0.25`；冷却期内 `sprint=false`；reset/softReset L61/L69 清零） | 自身 update() | ✅ |
| 装弹完成重置 cd（§3.2） | nb.player.js L143（补弹后 `ws.cd = 0`） | 自身 update() | ✅ |
| 死亡拦截射击（§3.2，确认已实现+注释锁定） | nb.player.js L198（`tryShoot` 首行 `if (!this.alive) return;`） | 自身 | ✅ |
| `CFG.RENDER_QUALITY.detect(env)`（§4.3） | nb.core.js L77-81（dpr<1.5 或 宽<1024 或 核数≤4 → low；支持 `e.dpr`/`e.width`/`e.cores`） | nb.settings.js L23（init 自动检测赋值 `this.quality`） | ✅ |
| `Settings.quality` 自动分档（§4.5） | nb.settings.js L23 | nb.entities.js L14-34（quality()/tierValue）；nb.renderer.js L14-35（同规则回落 std） | ✅ |
| `Particles.budget`（§4.5） | nb.entities.js L41/L44（init 按档位赋值；spawn L68 按 budget 截断） | 自身 spawn() | ✅ |
| `Projectiles.spawn()` 峰值保护（§4.5，签名不变） | nb.entities.js L131-135（超限 shift 最旧一发 + scene 移除，新弹必出现） | nb.enemies.js 既有弹幕调用点 | ✅ |
| 障碍 InstancedMesh + `userData.tile`（§4.4） | nb.world.js L454-523（pillar/crate/barrier/bunker 全部实例化并打 tile 标签） | buildThree() 自身；_test_perf 断言目标 | ✅ |
| 尘埃/星空点数分档（§4.4） | nb.renderer.js L87（sky）/ L129（dust）按 `tierValue` 取值 | 自身 | ✅ |
| `NB.Palette = { MODES, map, css, apply }`（§5.3，nb.core.js 纯函数） | nb.core.js L169-214（map: RGB→HSL 仅改色相+饱和度下限；apply: ①深拷贝快照 ②改写 CFG.ENEMIES/WEAPONS/BOSS.types 色 ③World.palette 映射（不改写 theme 本体）④场景已建则重跑 buildThree；mode=0 幂等还原） | nb.settings.js L25（init）/ L44（applyAll）/ L90（setPalette onchange） | ✅ |
| `Settings.DEFAULTS.palette = 0` + `_els.palette` UI 行（§5.4-1） | nb.settings.js L12 / L73（「色觉模式」select#setPalette 正常/红绿/蓝黄）/ L79 / L90 | 自身 | ✅ |
| HUD 色板替换（§5.3） | nb.hud.js `_css()` L111-115；HP/SH 条 L130（0x0f6/0xf33/0x0af）；敌人血条 L266（0x19ff9c/0xff3344/0xffe600/0x0ff 经 css 映射）；小地图 L332 读 `World.palette` | 自身每帧 | ✅ |
| 敌人/武器模型色（§5.3） | nb.models.js L200-206（boss titan 主色 0xff2255 / hive 0x88ff33 及 glowSprite 经 `Palette.map` 映射，mode 读 Settings.values.palette） | 自身 + nb.enemies.js（弹幕用 t.color 已映射） | ✅ |
| World.generate 的 palette 赋值点（§5.3） | nb.world.js `setPaletteMode` L43-48（复制后逐色映射，不改写 theme.palette 本体），generate L228 调用 | regionColor/buildThree/HUD 小地图读 `this.palette` 自动跟随 | ✅ |
| Boss 音效接线（§7.2，结论已接线） | nb.audio.js L67 `bossIntro` / L74 `bossPhase` | nb.enemies.js L361（spawnBoss）/ L447（_bossEnterPhase） | ✅ |

### 2.4 R1 五测试回归明细（合计 26 断言：25 绿 / 1 红）

| 测试文件 | 断言 | 结果 |
|---|---|---|
| `_realtest.cjs` | 4（#1 武器循环、#2 命中盒 core/stalker/mech） | ❌ #1 失败；#2 三条通过 |
| `_test_boss.cjs` | 9（#3a-3e Boss 契约、#6a-6d 胜利条件） | ✅ 全绿 |
| `_test_drone.cjs` | 6（#4a-4f 自爆蜂群 + 引信/边缘伤害） | ✅ 全绿 |
| `_test_difficulty.cjs` | 2（#5a-5b 难度曲线单调、hpScale(10)=2.386） | ✅ 全绿 |
| `_test_regression.cjs` | 5（#7a-7e 全模块/连通/出生舱/刷点/4 武器 4 槽） | ✅ 全绿 |

## 3. 冒烟测试记录（尽力而为，仅 1 次）

- 浏览器：`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`（存在）。
- 命令：`--headless=new --disable-gpu --enable-unsafe-swiftshader --window-size=1280,720 --virtual-time-budget=4000 --screenshot=smoke_r2.png file:///D:/project/AIWork/DSH/One/index.html`。
- 结果：**启动即崩溃，无截图产出**（exit -1）。崩溃签名与 R1 完全一致：`FATAL mojo platform_channel.cc Check failed: 拒绝访问 (0x5)` + `crashpad ... OpenProcess 拒绝访问`。
- 原因判定：当前执行沙箱禁止子进程打开命名管道 / 跨进程句柄，Chromium browser↔renderer 的 Mojo IPC 无法建立。**属运行环境限制，非项目缺陷**；本轮按任务要求仅尝试 1 次，不反复重试。与 R2_SPEC §8「无头冒烟维持环境限制」一致，建议桌面环境人工截图冒烟。

## 4. 问题列表（R2 复审发现）

### 🔴 问题 1【严重 · 回归门禁破坏】`_realtest.cjs` #1 红：P1-9 解锁机制合入后未按 R2_SPEC §9.1 适配
- 现象：`damage dealt: {"pistol":84,"shotgun":16,"smg":0,"arc":0}`，shots：pistol 3 / shotgun 1 / smg 0 / arc 0 → 断言「smg/arc 均造成真实伤害且开火」失败，exit 1。
- 根因（已用临时验证脚本证实）：P1-9 后 L1 下 `switchTo(2/3)`（SMG L3 / 电弧 L5）被 `isUnlocked` 拒绝 → weaponIdx 停在霰枪，且测试在 smg/arc 的 weaponState 上重置 cd，霰枪 cd 未推进 → `tryShoot` 直接 return，smg/arc 一枪未开。R2_SPEC §9.1 明确要求 `startGame()` 后加一行 `NB.Game.level = 10;`，**该适配行未合入**（§10 风险提示「1 与适配必须同批」命中）。
- 验证：临时脚本按 §9.1 加 `NB.Game.level = 10;` 后 #1 全绿（pistol 84 / shotgun 16 / smg 39 / arc 76，weaponIdx 最终 3）——证明 P1-9 实现本身正确，问题仅在测试适配缺失。
- 影响：违反硬性约束 #5（R1 必须保持全绿）→ **本轮不可发布**。
- 修复：`_realtest.cjs` L25 后补一行 `NB.Game.level = 10;`（属测试代理职责；QA 只读未改）。

### 🔴 问题 2【中 · R2 验收缺口】§9.2 规划的 5 个新测试文件与 §7.2 增补断言未交付
- `glob _test*.cjs` 仅 6 个文件（harness + 5 个 R1 测试）；R2_SPEC §9.2 要求的 `_test_unlock.cjs`（≈9）/ `_test_feel.cjs`（≈6）/ `_test_perf.cjs`（≈8）/ `_test_colorblind.cjs`（≈8）/ `_test_balance.cjs`（≈10）均不存在；`_test_boss.cjs` 亦无 §7.2 的 #3f/#3g 音效防回归断言。
- 影响：R2_SPEC 验收底线「既有 26 + 新增 ≈43 = ≥69 断言全绿」**未达成且无法演示**；色板 map 关键对（0xff0066→0xff6a00 等）、跳跃缓冲/冲刺冷却行为、draw call ≤40、弹幕峰值 40/60 等 R2 新逻辑目前无自动断言兜底。
- 修复：测试代理按 §9.2 交付 5 个新测试文件 + §7.2 两条增补，重跑确认 ≥69 断言全绿。

## 5. R2 复审结论

- **代码实现层**：R2_SPEC 全部契约（P1-9 解锁、P1-10 手感、P1-11 性能分档与 InstancedMesh、P1-12 色板替换、§6 数值基线、§7 遗留修复）在实现处与调用处**均存在且签名一致**，数值与规格逐项吻合；未新增 src 模块，index.html 13 模块顺序未变；文案全中文、无外部资源引用。
- **回归层**：R1 五测试 26 断言中 25 绿，但 `_realtest.cjs` #1 红——**硬性约束 #5 被破坏**。
- **整体判定**：因问题 1（回归门禁红，且为 R2_SPEC §9.1 明确要求的适配缺失）与问题 2（§9.2 验收测试未交付），按「R1 全绿 + R2 验收底线」双重标准，**本轮不建议发布（passed=false）**。修复路径明确且成本低：测试代理补 `_realtest.cjs` 一行适配 + 交付 §9.2 五个新测试与 §7.2 增补断言，全部 `node _*.cjs` 退出码 0 后即可放行。

*R2 复审：QA 只读 · 未改动 src/*、index.html、_realtest.cjs、_test_*.cjs 及 docs/ 下其他文件；临时验证脚本已删除。*
