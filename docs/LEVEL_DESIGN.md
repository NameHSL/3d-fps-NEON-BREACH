# NEON BREACH 3D · 霓虹突袭 — 关卡设计规格（可实施版）

> 版本：LD1 · 与 docs/DESIGN.md（D1）配套
> 阅读对象：并行开发的各代理（敌人/世界/拾取/HUD/Boss 各司其职）
> 约定：**「契约」= 签名以 DESIGN.md §5 为准或本规格 §6 新增；「规格」= 实现细节建议，无跨模块依赖。**
> 一致性声明：本规格以 DESIGN.md §5 接口契约为唯一权威；§3.2 表格中"精英率建议"（L1=6%）与 §5.4 公式 `min(0.06+0.02×L, 0.32)`（L1=8%）不一致，判定为 §3.2 草案笔误，**精英率一律按 §5.4 公式实施**（如需改回表格值，只调 `CFG.DIFFICULTY.eliteBase` 并同步本文 §1.2 表）。

---

## 0. 核心循环与关卡骨架（背景）

```
出生舱 → 迷宫(按层变大) → 清空该层敌人 → perk 三选一 → 层+1 → …
每 5 层（L5/L10）为 Boss 层：杂兵×0.4 + 1 Boss（arenaForBoss 竞技场）
L10 击杀蜂巢母体 → 胜利（win）→ 结算（showVictory）
```

- 迷宫尺寸 `N = clamp(8 + floor(level×0.9), 8, 16)`（现有 `World.generate` L21），网格 `(2N+1)²`。
- 敌人数量上限从 18 提升到 22（`CFG.DIFFICULTY.countCap`）。
- 本规格新增三块内容：深度主题（世界配色随层演变）、死路奖励+秘密房（探索回报）、Boss 竞技场（战斗高潮）。

---

## 1. 敌人构成表（spawnForLevel 重写规格）

### 1.1 总公式（全部写入 `CFG.DIFFICULTY`，见 DESIGN §5.4 契约）

```js
count(L)      = min(countBase + L*countPer, countCap)            // min(4+2L, 22)
eliteChance(L)= min(eliteBase + L*elitePer, eliteCap)            // min(0.06+0.02L, 0.32)
hpScale(L)    = 1 + hpBase*(L-1) + hpQuad*(L-1)²                 // 1+0.10(L-1)+0.006(L-1)²
dmgScale(L)   = 1 + dmgBase*(L-1)                                // 1+0.045(L-1)
Boss 层杂兵   = max(3, round(count(L) × 0.4))                    // 每 5 层生效
```

类型权重（按层分段，`CFG.DIFFICULTY.weights`，顺序 [core, stalker, mech, drone]）：

| 层段 | core | stalker | mech | drone |
|---|---|---|---|---|
| L=1（band 0） | 100% | – | – | – |
| L=2..4（band 1） | 60% | 20% | – | 20% |
| L≥5（band 2） | 40% | 25% | 15% | 20% |

### 1.2 分层明细表（实施基准值；L15/L20 为无尽模式预留，标准流程到 L10 结束）

| L | 迷宫 N | 数量 count | Boss 层杂兵 | 精英率 | HP 倍率 | 伤害倍率 | 构成期望（core/stalker/mech/drone） | 理论峰值火力密度 |
|---|---|---|---|---|---|---|---|---|
| 1 | 8 | 6 | – | 8% | 1.00 | 1.00 | 6 / – / – / – | ≈ 3.5 发/秒 |
| 2 | 9 | 8 | – | 10% | 1.11 | 1.05 | 5 / 2 / – / 1 | ≈ 4.5 发/秒 |
| 3 | 10 | 10 | – | 12% | 1.22 | 1.09 | 6 / 2 / – / 2 | ≈ 5.6 发/秒 |
| 5 | 12 | 14 | 6 + Boss | 16% | 1.50 | 1.18 | 2 / 2 / 1 / 1（杂兵） | ≈ 3.5 发/秒 + Boss 弹幕 ≈ 5.5 弹丸/秒 |
| 8 | 15 | 20 | – | 22% | 2.07 | 1.32 | 8 / 5 / 3 / 4 | ≈ 11.6 发/秒 |
| 10 | 16 | 22 | 9 + Boss | 26% | 2.39 | 1.41 | 4 / 2 / 1 / 2（杂兵） | ≈ 5.5 发/秒 + Boss 弹幕 |
| 15 | 16 | 22 | 9 + Boss | 32%(封顶) | 3.98 | 1.63 | 9 / 6 / 3 / 4 | ≈ 11.6 发/秒 |
| 20 | 16 | 22 | 9 + Boss | 32% | 5.77 | 1.86 | 9 / 6 / 3 / 4 | ≈ 11.6 发/秒 |

> 火力密度定义（§5.2 用于节奏评估）：`fireDensity = Σ (1/def.fireRate) × [dist<12 且 LoS]`，即单位时间进入射程的敌人弹丸数；core≈0.59/秒、stalker≈1.05/秒、mech≈0.53/秒、drone 不射击（自爆型）。实际受 LoS 与 aggro 限制，实战有效值约为理论峰值的 50–70%。

### 1.3 drone（自爆蜂群）数值（契约 DESIGN §5.2，直接引用）

```
CFG.ENEMIES.drone = { name:'自爆蜂群', hp:14, speed:3.4, radius:0.32, dmg:26,
  fireRate:0, projSpeed:0, score:120, scale:0.35, color:0xff3355,
  floatY:0.85, stopDist:0.1, blastRadius:1.8, fuse:0.55, fuseRange:2.2 }
精英 drone：blastRadius 2.3、fuse×0.7（闪得更快）、speed×1.15、hp×2.2
```
- 行为：无视 stopDist 直线冲刺（现有 `update()` 追击分支天然满足）；进入 `fuseRange`(2.2) 开始红灯闪烁 + 减速 30%（`fuseT` 倒计时 0.55s）；玩家离开 `fuseRange` 则 fuse 重置（可"拉开距离"化解）；`d < blastRadius` 或 `fuseT<=0` → `_explode`。
- 应对设计：hp 14（L2 实际 15，精英 34）≈ 手枪 1 发 + 补 1 发，**必须优先集火**，否则 26×dmgScale 近身爆炸。

### 1.4 `nb.enemies.js` 改动点（函数级）

**① `spawnForLevel(level, isBossLayer)` — 重写（契约 §5.4 + 本规格）**

```js
spawnForLevel(level, isBossLayer) {
  this.reset();
  this.level = level;
  this.bossActive = !!isBossLayer;              // 新字段（§6）：Boss 层清层流程接管标志
  this.spawnCells = [];                         // 新字段（§6）：本层刷怪格，拾取物避让用
  const D = CFG.DIFFICULTY;

  // 1) 数量
  let total = Math.min(D.countBase + level * D.countPer, D.countCap);
  if (isBossLayer) total = Math.max(3, Math.round(total * 0.4));
  this.total = total + (isBossLayer ? 1 : 0);   // HUD 计数含 Boss（"幽灵 6/7"）

  // 2) 候选格：远离出生舱(>4 格)；Boss 层再排除竞技场周边 3 格（保持竞技场干净）
  const cells = NB.World.openCells().filter(c => util.dist(c[0], c[1], 1, 1) > 4);
  let pool = cells;
  if (isBossLayer) {
    const [ax, az] = NB.World.arenaForBoss();
    pool = cells.filter(c =>
      util.dist(c[0]*CFG.CELL, c[1]*CFG.CELL, ax, az) > 3*CFG.CELL);
  }

  // 3) 精英率
  const eliteChance = Math.min(D.eliteBase + D.elitePer * level, D.eliteCap);

  // 4) 遭遇簇：岔路口(开邻≥3)优先作锚点，每簇 2-3 只，簇数 k=ceil(total/3)
  const junctions = pool.filter(c => this._openNeighbors(c) >= 3);
  const anchors = [];                            // 先岔路口、不足用 pool 补、乱序
  const shuf = a => { for (let i=a.length-1;i>0;i--){ const j=(Math.random()*(i+1))|0; [a[i],a[j]]=[a[j],a[i]]; } return a; };
  anchors.push(...shuf(junctions.slice()));
  for (const c of shuf(pool.slice())) if (anchors.length < Math.ceil(total/3)) anchors.push(c);

  let spawned = 0;
  for (const anchor of anchors) {
    if (spawned >= total) break;
    const cluster = [anchor];
    for (const n of this._openNeighborsOfCell(anchor)) {   // 邻近开格取 1-2 个
      if (cluster.length >= 3 || spawned + cluster.length >= total) break;
      if (pool.indexOf(n) >= 0) cluster.push(n);
    }
    for (const c of cluster) {
      if (spawned >= total) break;
      const type = this._weightedType(level);
      this.spawn(type, c[0], c[1], Math.random() < eliteChance);
      this.spawnCells.push(c);
      spawned++;
    }
  }
}

_openNeighbors(c) { /* 计数 grid 四邻中 ===0 的个数 */ }
_openNeighborsOfCell(c) { /* 返回四邻中开格数组 */ }
_weightedType(level) {
  const W = CFG.DIFFICULTY.weights;
  const band = level >= 5 ? 2 : (level === 1 ? 0 : 1);
  const w = W[band], types = ['core','stalker','mech','drone'];
  const r = Math.random(); let acc = 0;
  for (let i = 0; i < 4; i++) { acc += w[i]; if (r < acc) return types[i]; }
  return 'core';
}
```

**② `spawn(type, cx, cz, elite)` — HP 公式替换（契约 §5.4）**

```js
// 删除现有 L42 的 lvlScale 行，改为：
const diff = (NB.Settings && NB.Settings.values && NB.Settings.values.difficulty) || 1; // P1-5 预留
const hp = Math.round(def.hp * (elite ? 2.2 : 1) * this.hpScale(this.level) * diff);
```
并在实体上补 `e.blink = 0`（drone 闪烁用）。

**③ 新增纯函数（契约 §5.4）**

```js
hpScale(level)  { const D = CFG.DIFFICULTY; return 1 + D.hpBase*(level-1) + D.hpQuad*(level-1)*(level-1); }
dmgScale(level) { const D = CFG.DIFFICULTY; return 1 + D.dmgBase*(level-1); }
```

**④ `_fire(e, P)` — 伤害成长（契约 §5.4）**

```js
// L129 行 `def.dmg` 改为：
const dmg = def.dmg * this.dmgScale(this.level) * diff;
```

**⑤ `update(dt)` — drone 分支（契约 §5.2）**

```js
// 在通用追击/开火逻辑之前插入：
if (e.type === 'drone') {
  if (e.fuseT == null) e.fuseT = -1;
  if (d < def.fuseRange) {                     // 进入引信范围
    if (e.fuseT < 0) e.fuseT = def.fuse * (e.elite ? 0.7 : 1);
    e.fuseT -= dt;
  } else e.fuseT = -1;                         // 拉开距离 → 引信重置
  e.blink = e.fuseT > 0 ? 1 - e.fuseT % 0.12 : 0;   // 闪烁相位（供 _animate 用）
  if (e.fuseT > 0) { /* 追击速度 ×0.7（在 chase 分支里乘） */ }
  if (d < def.blastRadius || (e.fuseT >= 0 && e.fuseT <= 0)) { this._explode(e); continue; }
}
```

**⑥ 新增 `_explode(e)`（契约 §5.2）**

```js
_explode(e) {
  const def = CFG.ENEMIES[e.type];
  const P = NB.Player;
  const d = P ? util.dist(e.x, e.z, P.x, P.z) : 99;
  if (P && d < def.blastRadius) {
    P.hurt(Math.round(def.dmg * (1 - d / def.blastRadius) * this.dmgScale(this.level))); // 中心满伤、随距衰减
  }
  NB.Entities.Particles.spawn(e.x, e.y, e.z, def.color, 34, { speed: 6, life: 0.5 });
  NB.Audio.sfx.explode();                       // 新音效（§6）
  this.kill(e);
}
```

**⑦ `_animate(e, dt)` — 加 drone 分支**：闪烁 `u.blink`（旋转警示灯 emissive 强度随 `e.blink` 起伏）。

**⑧ `kill(e, point)` — Boss 分支（契约 §5.1）**

```js
if (e.type === 'boss') {
  this.bossActive = false;
  NB.Game.onBossDefeated(e);                    // 内部已含奖励+继续/胜利
  return;                                       // 不走 onAllCleared（清层流程由 onBossDefeated 接管）
}
```

---

## 2. 拾取物预算（_loadLevel 与 Pickups 规格）

### 2.1 每层预算表

基础公式沿用现有 `4 + floor(level/2)` 个游走拾取（40% 生命 / 35% 弹药 / 25% 护盾，`nb.game.js` L58-62 现有分配），其上叠加三类**保证性投放**：

| L | 游走拾取 | 死路奖励 | 秘密房奖励 | Boss 竞技场补给 | 合计(约) |
|---|---|---|---|---|---|
| 1 | 4 | 1 | 0（L2 起） | 0 | 5 |
| 2 | 5 | 1 | 2（血+盾） | 0 | 8 |
| 3 | 5 | 1 | 2 | 0 | 8 |
| 5 | 6 | 1 | 2 | 2（弹+血） | 11 |
| 8 | 8 | 2 | 2 | 0 | 12 |
| 10 | 9 | 2 | 2 | 2 | 15 |

> 补给数值沿用现值：health +30、shield +40、ammo +14/+70（`nb.entities.js` `_apply` L152-159，无需改动）。Boss 击杀另有 +50HP / 补满弹药 / 3 拾取物（§4.5）。

### 2.2 放置规则（硬性约束）

1. **避开出生舱**：只用 `World.openCells()`（已排除 chamber），并保持距舱门格 (1,1) > 2 格（现有过滤保留）。
2. **避开刷怪格**：排除 `Enemies.spawnCells`（本规格 §1.4 新字段）——**spawnForLevel 必须先于拾取投放执行**（_loadLevel 现有顺序已满足）。
3. **避开障碍**：`openCells()` 只返回 `grid===0`，天然排除 6/7/8/9 障碍。
4. **避开秘密房**：排除 `World._secretCells`（奖励由专门规则放置，§3.3）。
5. **死路奖励**：从 `World.deadEndCells()` 取（§3.2），L≥8 取 2 个；不足时回退为随机远格。
6. **Boss 竞技场补给**：只放 Boss 层，位于竞技场中心格与中心 +2 格（5×5 竞技场内部，保证开格）。

### 2.3 `nb.game.js` 改动点

**`_loadLevel(full)` 重构**（L52-65）：

```js
_loadLevel(full) {
  NB.World.generate(this.level);
  NB.World.buildThree(NB.Renderer.scene);
  if (NB.Renderer.applyTheme) NB.Renderer.applyTheme(NB.World.theme);   // 新契约 §6

  const isBoss = (this.level % CFG.BOSS.every === 0);
  NB.Enemies.spawnForLevel(this.level, isBoss);                         // 必须先于拾取（spawnCells）
  if (isBoss) {                                                          // 契约 §5.1
    const boss = NB.Enemies.spawnBoss(this.level);
    const [bx, bz] = NB.World.arenaForBoss();
    boss.x = bx; boss.z = bz;
    boss.mesh.position.set(bx, boss.y, bz);
    boss.mesh.rotation.y = Math.atan2(NB.Player.x - bx, NB.Player.z - bz);
  }
  this._placePickups();                                                  // 新私有函数（§2.4）
  if (full) NB.Player.reset(); else NB.Player.softReset();
}
```

**新增私有 `_placePickups()`**（实现 §2.1/§2.2 全部规则；调用现有 `NB.Entities.Pickups.spawn(kind, cx, cz)`，`nb.entities.js` Pickups 本体零改动）。

---

## 3. 迷宫生成增强（nb.world.js）

### 3.1 深度主题（配色随层演变）

**新契约**：`CFG.THEMES`（nb.core.js 数据）+ `World.themeForLevel(level)` + `World.palette` 字段 + `Renderer.applyTheme(theme)`。

```js
// nb.core.js — 新数据（每主题 5 色，对齐现有 PALETTE 长度）
CFG.THEMES = [
  { name:'初始化层',  maxLevel:2,  palette:[0x00e6ff,0xff2bd6,0x8a5cff,0xffae00,0x19ff9c], floor:0x12122c, fog:0x0c0628, accent:0x00e6ff },
  { name:'失稳层',    maxLevel:4,  palette:[0xff3355,0xffae00,0xff2bd6,0x8a5cff,0x19ff9c], floor:0x180a18, fog:0x16061c, accent:0xff2bd6 },
  { name:'崩溃层',    maxLevel:8,  palette:[0x8a5cff,0x19ff9c,0x00e6ff,0xffae00,0xff2bd6], floor:0x0d1030, fog:0x0a0630, accent:0x8a5cff },
  { name:'终末层',    maxLevel:99, palette:[0xff3355,0xffffff,0xffae00,0xff2bd6,0x8a5cff], floor:0x1c0a12, fog:0x1c0408, accent:0xff3355 },
];
```

- `World.themeForLevel(level)`：取第一个 `maxLevel >= level` 的主题（纯选择函数）。
- `generate(level)` 末尾：`this.theme = themeForLevel(level); this.palette = this.theme.palette;`。
- 墙色：模块私有 `PALETTE` 改为读 `this.palette`（`generate` 内 L88-93 写区域号逻辑不变，号仍 1..5；`regionColor` L159-165、`buildThree` L261-282 改读 `this.palette`）。
- 地板/天花板：`buildThree` L235-251 用 `this.theme.floor` 替换硬编码 `0x12122c`；`_gridTexture` 网格线色可随 `theme.accent`。
- `nb.renderer.js` 新增 `applyTheme(theme)`（契约 §6）：`scene.background.setHex(theme.fog)`、`scene.fog.color.setHex(theme.fog)`（fog 不存在则 new 一个）；`Game._loadLevel` 在 buildThree 后调用。
- `nb.hud.js` `_minimap` L242：删除硬编码 `palette` 数组，改 `const palette = NB.World.palette || [0x00e6ff,...]`；障碍格（v≥6）用 `theme.accent` 暗化绘制。

### 3.2 死路尽头奖励

**新契约**：`World.deadEndCells() → [x,y][]`（generate 内计算并缓存 `this._deadEnds`）。

- 定义：`grid===0`、四邻开格数 ===1、不在出生舱、不在竞技场、不在秘密房。
- 计算时机：`generate()` 末尾（迷宫、障碍、秘密房、连通修复全部完成后），纯遍历。
- 用途：`Game._placePickups` 保证性奖励（§2.1）；同时给玩家"探索到死路有回报"的正反馈。
- 回退：若某层迷宫无死路（环形结构），返回 `[]`，拾取回退随机远格。

### 3.3 秘密房间（L≥2，每层 1 个）

**新契约**：`World.secretRoomCell() → [x,y] | null` + 字段 `World._secretCells`（Set of `y*gridW+x`）。

- 算法（在障碍放置之后、连通修复之前执行）：
  1. 候选：死路格 `dead`（开邻 1 个），且距出生舱 > 6 格；
  2. 取 `dead` 的封闭侧墙格 `door`（即其开邻的反方向相邻格，须为墙 `===1`）；
  3. 以 `door` 为一角打开 2×2 房间（4 格全部 `=0`）；
  4. 记录 `_secretCells`（4 格）与 `_secretReward` = 与 door 对角的那格；
  5. 最多尝试 8 个候选死路，全部失败则本层无秘密房（`secretRoomCell()` 返回 null）。
- 连通性：`door` 打通后 `dead—door—房间` 已连，随后的 `_repairConnectivity` 兜底。
- 排除：`spawnForLevel` 与 `_placePickups` 均排除 `_secretCells`（刷怪/游走拾取不进去），奖励由 `_placePickups` 用 `secretRoomCell()` 固定放 health+shield。
- 视觉提示（buildThree）：房间地板用 `theme.accent` 微光平面 + 门口顶灯条（见 §3.5 复用 accent 材质）。

### 3.4 掩体/障碍组合扩充

**新契约**：`CFG.TILE = { PILLAR:6, CRATE:7, BARRIER:8, BUNKER:9 }`（nb.core.js，消灭魔法数字）。

| 值 | 名称 | 造型（buildThree L293-309 扩展） | 尺寸 |
|---|---|---|---|
| 6 | 霓虹柱（现有） | 圆柱 + 顶环 | 全高（挡视线/挡弹） |
| 7 | 能量箱（现有） | 半高箱 + 顶条 | 高 1.2（蹲姿掩体） |
| 8 | 低矮屏障（新） | 长条薄壁 1.8×1.5×0.18 + 顶发光条 | 高 1.5 |
| 9 | 复合碉堡（新） | 柱 + 四向箱裙边（单格视觉堆叠） | 全高 |

- 障碍数量：`obstacleTarget = min(roomCells.length, 4 + floor(N*0.8) + floor(level*0.5))`（L1≈10、L5≈15、L10≈21，随层变密）。
- 类型权重（`generate()` L60-70 处替换 `rng()<0.55?6:7`）：

| L | 6 柱 | 7 箱 | 8 屏障 | 9 碉堡 |
|---|---|---|---|---|
| 1-2 | 50% | 50% | – | – |
| 3-4 | 40% | 40% | 20% | – |
| 5+ | 30% | 30% | 20% | 20% |

- 硬约束：障碍仍只在房间内部（现有 `nb<4 continue` 保证）、避开出生舱（现有 `dist<3.5 continue`）、**新增避开竞技场格**（`_arenaCell` 所在房间禁放）。
- `isWallCell` 保持 `>0` 判定不变（6-9 全部阻挡，无需改动碰撞/射线）。

### 3.5 出生舱美化（buildThree 新增段）

- 出生舱墙帽改用 `theme.accent` 高亮（L275-281 处按 `_chamberIdx` 判断换色）。
- 舱内地板加发光起降环（`RingGeometry` + `MeshBasicMaterial(accent)`，平铺 y=0.02，位于 `spawnPoint`）。
- 舱门（x=4 双格口）两侧加两柱 + 顶部横梁（发光 accent），形成"拱门"视觉引导。
- 全部复用现有材质/几何，不新增灯光（控制性能）。

### 3.6 Boss 竞技场记录（arenaForBoss 落点）

**现有契约 §5.1 的实现位置**：

- `generate()` 内新增记录：普通层 → 在房间循环（L51-57）里按 `roomCells` 格数跟踪**最大房间**，记 `this._arenaCell = 该房间质心最近格`；Boss 层（`level % CFG.BOSS.every === 0`）→ 在房间循环后**专门雕 5×5 竞技场**：选择距出生舱最远的区域中心，`m[y][x]=0` 覆盖 5×5，`this._arenaCell = 中心格`，随后 `_repairConnectivity` 保证连通。
- 新增 `arenaForBoss()`：

```js
arenaForBoss() {
  const a = this._arenaCell;
  if (a) { const [wx, wz] = this.cellToWorld(a[0], a[1]); return { x: wx, z: wz }; }
  return this.cellToWorld(Math.floor(this.gridW/2), Math.floor(this.gridH/2)); // 兜底：地图中心
}
```

- 约束：竞技场格不得被障碍占用（§3.4）、不得被刷怪占用（§1.4 排除 3 格）、死路与秘密房分析排除竞技场。
- 竞技场布局规格：5×5 = 10m×10m 开阔地，Boss 驻守中心（半径 1.1），玩家可绕圈走位；入口方向朝出生舱（保证玩家正面入场）。

### 3.7 nb.world.js 改动清单（并行任务卡）

| # | 函数 | 改动 | 契约 |
|---|---|---|---|
| W1 | `generate()` | 主题（palette/theme）、最大房间/竞技场雕凿、障碍扩展、秘密房、死路计算 | §3.1/3.3/3.4/3.6 |
| W2 | `buildThree()` | 地板/天花板/墙色随 theme、障碍 8/9 造型、出生舱美化、秘密房微光 | §3.1/3.4/3.5 |
| W3 | 新增 `themeForLevel / deadEndCells / secretRoomCell / isChamberCell` | 访问器 | §6 |
| W4 | 新增 `arenaForBoss()` | 竞技场中心 → 世界坐标 | DESIGN §5.1 |
| W5 | `regionColor / _gridTexture` | 读 `this.palette / theme.accent` | §3.1 |

---

## 4. Boss 层设计（契约 DESIGN §4.1/§5.1）

### 4.1 竞技场布局

- 尺寸：5×5 cell（10m×10m）开阔地，中心 = `_arenaCell`（§3.6）。
- 入场：唯一门洞朝出生舱方向；Boss 驻守中心，玩家进门即触发 `Audio.sfx.bossIntro()`（P1-7 占位）。
- 补给：竞技场 2 格补给（ammo+health，§2.2 规则 6），保证残血进场的玩家有翻盘机会。
- 杂兵：Boss 层杂兵在竞技场 3 格外（§1.4 规则 2），形成"清杂 → 进竞技场 → 决战"三段式。

### 4.2 Boss 层杂兵 40% 与摆放流程

- 数量：`count(L) × 0.4`（§1.2 表：L5→6 只、L10→9 只），类型权重不变（band 2）。
- 摆放顺序（`_loadLevel`，§2.3 伪代码）：`spawnForLevel(level, true)` → `spawnBoss(level)` → `arenaForBoss()` 定位 → 拾取投放。**spawnForLevel 在 spawnBoss 之前**（保证 `spawnCells` 记录、`bossActive` 置位）。

### 4.3 Boss 实体与阶段（spawnBoss / _updateBoss）

```js
// nb.enemies.js — 契约 §5.1
spawnBoss(level) {
  const bossIndex = Math.floor(level / CFG.BOSS.every);            // L5→1, L10→2
  const subtype = bossIndex >= 2 ? 'hive' : 'titan';
  const t = CFG.BOSS.types.find(x => x.key === subtype);
  const hp = Math.round(CFG.BOSS.base.hp * Math.pow(2, bossIndex - 1)); // 1600 / 3200
  const mesh = NB.Models.enemy('boss');                             // nb.models.js 新分支（§6）
  mesh.position.set(0, 1.2, 0);                                     // 稍后 _loadLevel 定位
  const scene = NB.Renderer.scene; scene.add(mesh);
  const e = { type:'boss', subtype, name:t.name, hp, maxHp:hp, phase:1, phaseHp:[0.66,0.33],
    attackTimer:2.0, attacks:t.attacks, x:0, z:0, y:1.2, radius:1.1,
    mesh, alive:true, hurt:0, hitFlash:0, baseY:1.2, elite:false, defScale:t.scale,
    dmg:t.dmg, projSpeed:t.projSpeed, score:CFG.BOSS.base.score, invulnT:0 };
  mesh.userData.enemyRef = e;
  this.list.push(e);
  if (NB.HUD) NB.HUD.showBossBar(e.hp, e.maxHp, e.name);           // 契约：初始化血条
  if (NB.Audio && NB.Audio.sfx.bossIntro) NB.Audio.sfx.bossIntro();
  return e;
}
```

`update()` 内加分支：`if (e.type === 'boss') { this._updateBoss(e, dt); continue; }`（Boss 不走通用追击/开火）。

`_updateBoss(boss, dt)`（契约 §5.1）：
1. **阶段判定**：`hp/maxHp` 首次越过 `phaseHp[phase-1]` → `phase++`，执行转阶段：材质 `emissive` 换色（`mesh.traverse` 改 emissive 为 `t.phaseColors[phase-1]`）、`invulnT=0.6`（期间 `damage()` 免疫）、`NB.Entities.Projectiles.clear()`（冲击波清弹）、`Audio.sfx.bossPhase()`、`HUD` 血条阶段格闪红（P1-7）。
2. **攻击轮换**（`attackTimer` 倒计时，阶段越深越快：2.0 / 1.6 / 1.2s）：
   - 扇形弹幕：`t.attacks.fan`（12 发、60° 扇形、`projSpeed`）；
   - 追踪弹+冲锋：`Projectiles.spawn(..., {homing:true, turnRate:2.2})`（新契约 §6，`nb.entities.js` 加轻微转向）+ Boss 自身 0.6s 直线冲锋（位移 6m/s，冲前 0.4s 红光预警）；
   - nova（低血）：半径 5 圆形弹幕 24 发 + 地面冲击粒子（`Particles.spawn(..., 40, {speed:5, life:0.6, up:0.2})`）；
   - hive 专属：每 8s 在竞技场边缘召唤 2 只 `spawn('drone', ...)`（计入 `this.total`，需同步 HUD 计数）。
3. **每帧**：`boss.mesh.position.set(boss.x, boss.y + sin(phase*2)*0.15, boss.z)`、`HUD.showBossBar(hp, maxHp, name)` 刷新。

### 4.4 Boss 血条显示流程（nb.hud.js）

- `HUD.init()`（L16-44 末尾追加，隐藏态）：

```html
<div id="bossBar" style="position:absolute;top:64px;left:50%;transform:translateX(-50%);width:min(560px,60vw);display:none;">
  <div style="display:flex;justify-content:space-between;font-size:13px;color:#f55;text-shadow:0 0 10px #f55;">
    <span id="bossName">歼灭者</span><span id="bossPct">100%</span></div>
  <div style="height:10px;background:rgba(0,0,0,.55);border:1px solid #f55;position:relative;overflow:hidden;">
    <div id="bossFill" style="height:100%;width:100%;background:linear-gradient(90deg,#f55,#ff0);"></div>
    <div style="position:absolute;inset:0;display:flex;">
      <div style="flex:1;border-right:2px solid rgba(0,0,0,.6);"></div>
      <div style="flex:1;border-right:2px solid rgba(0,0,0,.6);"></div>
      <div style="flex:1;"></div></div></div>
</div>
```

- `showBossBar(hp, max, name)`：`el.bossFill.style.width = %`、`bossPct.textContent`、`bossName.textContent = name`、`bossBar.style.display='block'`；`update()` 内检测跨过 66%/33% 时加 `bossPhaseFlash` 类（0.8s CSS 闪烁动画）。
- `hideBossBar()`：`bossBar.style.display='none'`。
- 小地图：`_minimap` 中 `e.type==='boss'` 恒显示红点（无视 10m 距离限制，L253-260 加分支）。
- 调用链：`spawnBoss`（显示）→ `_updateBoss`（每帧刷新）→ `kill`（隐藏）——契约 DESIGN §5.1 已定义。

### 4.5 奖励与胜利闭环（nb.game.js）

```js
// 契约 §5.1
onBossDefeated(boss) {
  this.addScore(CFG.BOSS.base.score);                    // +2500
  NB.Player.heal(50);
  for (let i = 0; i < CFG.WEAPONS.length; i++) {         // 补满弹药
    const ws = NB.Player.weaponState[i], w = CFG.WEAPONS[i];
    ws.ammo = NB.Perks.effectiveMag(w);
    ws.reserve = (w.reserve === Infinity) ? Infinity : w.reserve;
  }
  const [bx, bz] = [boss.x, boss.z];
  NB.Entities.Pickups.spawnAtWorld('health', bx, bz);
  NB.Entities.Pickups.spawnAtWorld('shield', bx + 1, bz);
  NB.Entities.Pickups.spawnAtWorld('ammo', bx, bz + 1);
  if (this.level >= CFG.BOSS.finalLayer) { this.win(); return; }
  this._showUpgradeAndContinue();                        // 抽自 onAllCleared 的公共流程（perk 三选一 → _continue）
}
onAllCleared() {                                          // 加 Boss 层守卫
  if (this.state !== 'play') return;
  if (NB.Enemies.bossActive) return;                     // Boss 层由 onBossDefeated 接管
  ...现有 perk 流程...
}
win() {                                                   // 契约 §5.3
  this.state = 'victory';
  this.stats.layersCleared = this.level;
  const prev = +(localStorage.getItem('nb_highscore') || 0);
  const isRecord = this.score > prev;
  localStorage.setItem('nb_highscore', String(Math.max(prev, this.score)));
  NB.Audio.drone(false); NB.Input.exitLock();
  NB.HUD.showVictory(this.stats, isRecord);
}
```

- `Game.stats`（契约 §5.3）：`{ layersCleared, kills, shotsFired, timeSec, score }`；`shotsFired` 在 `nb.player.js tryShoot()` 内 `NB.Game.stats.shotsFired++`；`timeSec` 在 `_loop` 的 play 分支累加 `dt`；死亡时 `layersCleared = level - 1`。
- `_loop`：`state==='victory'` 时仅 `Renderer.render()` + `HUD.update()`（不再更新 Player/Enemies/Entities）。

---

## 5. 难度曲线与节奏

### 5.1 每层预期时长（标准难度 ×1.0）

| L | 探索/移动 | 杂兵战斗 | Boss | 合计 | 备注 |
|---|---|---|---|---|---|
| 1 | 15s | 25-40s | – | 40-60s | 教学层：前 3 只 core 在教学走廊（出生舱外 3-4 格） |
| 2 | 18s | 35-55s | – | 50-75s | drone 首现，教"优先集火/拉开距离" |
| 3 | 20s | 40-65s | – | 60-90s | 蜂群混战层 |
| 5 | 25s | 25-40s | 20-40s | 2.5-3.5min | 歼灭者（1600HP，DPS 180-260 → 本体 6-9s + 走位） |
| 8 | 28s | 60-90s | – | 90-120s | 最大杂兵潮（20 只） |
| 10 | 30s | 35-55s | 40-70s | 3.5-5min | 蜂巢母体（3200HP + 蜂群召唤，最终决战） |

### 5.2 转角遭遇（刷怪分布规则）

- 锚点优先**岔路口**（开邻 ≥3 的格）与走廊拐角，每簇 2-3 只（§1.4 遭遇簇逻辑）——保证玩家在转角/路口遭遇，而非开阔对射。
- **首个遭遇簇**固定落在出生舱门外 3-4 格（`dist` 4-6 的候选格优先），L1 约 10-15s 内开战，避免空跑。
- 出生舱与秘密房内**永不刷怪**；Boss 竞技场 3 格内不刷杂兵（§1.4 规则 2）。
- 每层最后 1 簇（剩余 ≤3 只）放在**距出生舱最远区域**，驱动玩家探索整个迷宫，死路奖励/秘密房随之被发现。

### 5.3 压力峰值位置

| 峰值 | 位置/时机 | 强度 | 设计意图 |
|---|---|---|---|
| P1 教学开火 | L1 出生舱门外 | 1 簇 2-3 core | 首次战斗教学 |
| P2 蜂群危机 | L2-4 任意转角，drone 入 fuseRange | 单只 drone 26×dmgScale | 建立"优先处理高威胁"心智 |
| P3 中盘深潜 | 每层清敌 40-70% 时（玩家距出生舱最远） | 多簇剩余敌人 + 精英 | 纵深压力，考验弹药/血线管理 |
| P4 Boss 竞技场门 | L5/L10 清杂后入场 | Boss 弹幕首轮 | 阶段切换的仪式感 |
| P5 Boss 转阶段 | 66%/33% 阈值 | 清弹+变色+新攻击模式 | 战斗节奏突变点 |
| P6 蜂群海 | L10 hive 每 8s 召唤 2 drone | 场上 drone ≤4 | 逼玩家在 Boss 战中分心 |

> 安全阀：出生舱（无刷怪）、秘密房（双拾取）为两个"喘息点"；Boss 层竞技场 2 补给 + 击杀奖励保证最终战不缺资源。

---

## 6. 新增接口契约（本规格新增；命名与 DESIGN.md §5 保持一致，已有契约不重复列出）

| 契约 | 说明 | 实现/调用 |
|---|---|---|
| `CFG.THEMES`（§3.1） | 深度主题数据（4 段，含 5 色调色板/地板/雾/点缀色） | 实现：`src/nb.core.js`；调用：`nb.world.js`/`nb.renderer.js`/`nb.hud.js` |
| `NB.World.themeForLevel(level) → theme` | 纯选择函数：第一个 `maxLevel>=level` 的主题 | 实现：`src/nb.world.js`；调用：`generate()` |
| `NB.World.palette`（字段） | 当前层 5 色调色板（生成期写入） | 写：`nb.world.js generate`；读：`buildThree/regionColor`、`nb.hud.js _minimap` |
| `NB.Renderer.applyTheme(theme)` | 设置 `scene.background`/`scene.fog` 颜色（fog 缺失则创建） | 实现：`src/nb.renderer.js`；调用：`nb.game.js _loadLevel` |
| `NB.World.deadEndCells() → [x,y][]` | 死路格列表（生成期缓存 `this._deadEnds`） | 实现：`src/nb.world.js`；调用：`nb.game.js _placePickups` |
| `NB.World.secretRoomCell() → [x,y]|null`、`NB.World._secretCells`（Set） | 秘密房奖励格与全部秘密格 | 实现：`src/nb.world.js`；调用：`nb.game.js`、`nb.enemies.js spawnForLevel` |
| `NB.World.isChamberCell(cx,cz) → bool` | 出生舱格判定（现有 `_chamberIdx` 的公开访问器） | 实现：`src/nb.world.js`；调用：`buildThree` 美化、`nb.hud.js` |
| `NB.World._arenaCell`（字段） | `generate()` 记录最大房间/竞技场中心格；`arenaForBoss()` 读取 | 实现：`src/nb.world.js`；契约出口：DESIGN §5.1 `arenaForBoss()` |
| `NB.Enemies.spawnForLevel(level, isBossLayer)` | 现有契约签名扩展（第二参为 Boss 层标志） | 实现：`src/nb.enemies.js`；调用：`nb.game.js _loadLevel` |
| `NB.Enemies.spawnCells`（字段） | 本层已占刷怪格数组，拾取投放避让 | 写：`spawnForLevel`；读：`nb.game.js _placePickups` |
| `NB.Enemies.bossActive`（字段） | Boss 层标志：onAllCleared 守卫、kill 清层流程接管 | 写：`spawnForLevel/kill`；读：`nb.game.js onAllCleared` |
| `NB.Entities.Projectiles.spawn(x,y,z,vx,vy,vz,color,dmg,opts)` | 末尾可选 `opts`（`{homing, turnRate, life}`），向后兼容 | 实现：`src/nb.entities.js`；调用：`_updateBoss` 追踪弹 |
| `NB.Audio.sfx.explode()` | drone 自爆音效（P1-7 家族占位） | 实现：`src/nb.audio.js`；调用：`Enemies._explode` |
| `CFG.TILE = { PILLAR:6, CRATE:7, BARRIER:8, BUNKER:9 }` | 障碍格取值常量 | 实现：`src/nb.core.js`；调用：`nb.world.js generate/buildThree` |
| `NB.HUD` 内部 DOM：`#bossBar/#bossName/#bossPct/#bossFill` | Boss 血条节点（init 预埋） | 实现：`src/nb.hud.js`；契约出口：DESIGN §5.1 `showBossBar/hideBossBar` |

---

## 7. 与 DESIGN.md §6 测试门槛的对应

| 门槛 | 本规格提供的可断言点 |
|---|---|
| #1 全绿 | `spawnForLevel(1)` 不抛异常、`total===6`（回归） |
| #2 命中盒 | 不受本规格影响（P0-1 独立）；drone 命中盒同样按 §5.5 模式加（顶 ≥1.65） |
| #3 Boss 契约 | `spawnBoss(5)` → `{type:'boss', hp:1600, phase:1}`；`damage` 至 0 → `onBossDefeated` 被调且仅调一次（`bossActive` 守卫断言）；HUD stub 下 `showBossBar/hideBossBar` 无异常 |
| #4 drone | `spawn('drone')` 贴脸 → `_explode`：`alive=false`、玩家受伤、list 移除 |
| #5 难度曲线 | `hpScale(1)<hpScale(5)<hpScale(10)`；`spawnForLevel(10)` 平均 hp > `spawnForLevel(1)`（hpScale 生效）；`_weightedType` 分段权重可统计 |
| #6 胜利 | `onBossDefeated` 于 L10 → `state==='victory'`、`nb_highscore` 写入、`showVictory` 可调 |
| #7 全模块回归 | `World.generate(1..10)` 全连通（含 5×5 竞技场与秘密房雕凿后 `_reachable` 自检）；`themeForLevel` 全层返回非空；死路/秘密房访问器不越界 |

---

## 8. 并行开发落点清单（任务卡分派）

| 任务卡 | 文件/函数 | 依赖 |
|---|---|---|
| T1 敌人构成 | `nb.enemies.js`（spawnForLevel/spawn/_fire/hpScale/dmgScale） | 无（CFG.DIFFICULTY 先合入） |
| T2 drone | `nb.core.js`（CFG.ENEMIES.drone）+ `nb.models.js`（enemy('drone')）+ `nb.enemies.js`（update 分支/_explode/_animate）+ `nb.audio.js`（sfx.explode） | T1（dmgScale） |
| T3 拾取预算 | `nb.game.js`（_loadLevel/_placePickups） | T1（spawnCells）、W3（deadEndCells/secretRoomCell） |
| T4 迷宫增强 | `nb.world.js`（W1-W5）+ `nb.renderer.js`（applyTheme）+ `nb.hud.js`（_minimap 读 palette） | 无 |
| T5 Boss | `nb.core.js`（CFG.BOSS）+ `nb.models.js`（enemy('boss')）+ `nb.enemies.js`（spawnBoss/_updateBoss/kill 分支）+ `nb.hud.js`（bossBar DOM/showBossBar/hideBossBar）+ `nb.game.js`（_loadLevel Boss 分支/onBossDefeated/win/onAllCleared 守卫）+ `nb.entities.js`（Projectiles opts） | T4（arenaForBoss） |
| T6 主题 | `nb.core.js`（CFG.THEMES）+ `nb.world.js`（themeForLevel/palette）+ `nb.renderer.js`（applyTheme）+ `nb.hud.js`（minimap） | 可并入 T4 |

> 建议合入顺序：CFG 数据（DIFFICULTY/THEMES/TILE/BOSS/ENEMIES.drone）→ T1/T4 → T3/T6 → T2 → T5；测试门槛 #1/#5 随 T1 转绿，#3/#4/#6 随 T5/T2 转绿。

---

*本文档为活文档：节奏表（§5.1）与火力密度（§1.2）在实机 2-3 轮后校准；所有新增契约合入后回写 DESIGN.md §5。*
