# NEON BREACH 3D · 霓虹突袭 — 美术与表现设计文档（Art & VFX 版）

> 版本：A1 · 对齐主策划文档 docs/DESIGN.md D1
> 项目：NEON BREACH 3D（Three.js r128 · 100% 程序化生成 · 离线 · 中文 UI）
> 文档目的：给出**可实施**的模型 / 环境 / 光照 / HUD / 音频表现规格，全部落实到「哪个文件哪个函数怎么改」。
> 阅读对象：程序 / 测试代理（模型、渲染、HUD、音频四路并行开发时以本文档 §6 契约为准）。
> 一致性约定：与 DESIGN.md §5 冲突时**以 DESIGN.md 为准**，本文档差异点统一记录在 §6.5「与 DESIGN.md 的关系 / notes」。

---

## 0. 总则：视觉语言与性能预算

### 0.1 风格公约（所有新增模型必须遵守）

1. **低多边形**：几何体段数封顶（球 ≤18 段、环 ≤40 段、柱 ≤10 段），优先 Icosahedron / Octahedron / Box / Cylinder / Torus 的组合，禁止细分曲面与外部素材。
2. **深色底 + 霓虹发光**：主体用 `mat(color, {emissive, emissiveIntensity})`（`src/nb.models.js` L10-13 现有 helper，metalness 0.55 / roughness 0.38）；发光件用 `MeshBasicMaterial` + `glowSprite()`（additive、`depthWrite:false`）；**发光优先靠材质 emissive / 加法精灵，不靠真光源**（性能纪律见 §0.3）。
3. **每实体 1 个 `userData.glow` 光晕精灵**（现有约定，`enemy()` 末尾统一 `g.add(g.userData.glow)`），精英按 DESIGN §1.2 放大。
4. **动画钩子**：可动部件挂 `g.userData`（现有 `ring/ring2/legs/core/glow`），由 `src/nb.enemies.js` `_animate(e, dt)` 驱动；新增部件必须同步在 `_animate` 加对应分支。
5. **隐形命中盒**（P0，见 §1.1）：所有可被枪击的敌人组内挂一个 `visible=false` 的 Box 子 Mesh，**不参与渲染、不影响外观**。

### 0.2 调色板（层带）

| 层带 | 主氛围色 | 地面网格色 | 雾/背景 | 说明 |
|---|---|---|---|---|
| L1–3 | 青蓝 `0x00e6ff` | `0x22e6ff` | `0x0c0628` | 冷色数据层（现状基调） |
| L4–6 | 品红 `0xff2bd6` | `0xff2bd6` | `0x1a0424` | 越深越暖 |
| L7–9 | 绯红 `0xff4455` | `0xff4455` | `0x24060e` | 逼近警报 |
| L10 | 警报红 `0xff2233` | `0xff2233` | `0x2a0410` | 最终 Boss 层 |

- 迷宫区域 5 色板 `PALETTE`（`nb.world.js` L11）**保留**用于墙体分区（每层带只换「氛围色」与雾/光，区域色板不变，保证小地图与墙体识别稳定）。
- 新增 `CFG.MOOD`（见 §6.4），`World.paletteFor(level)` 与 `Renderer.setMood(level)` 共用同一张表。

### 0.3 性能预算（硬约束）

| 资源 | 预算 | 现状 | 备注 |
|---|---|---|---|
| Draw calls | ≤ 200 | ~100 | 新增均为 InstancedMesh 或单次 Points，禁止逐物体 Mesh |
| 光源总数（同屏活跃） | ≤ 10 | 4（Ambient/Hemi/Dir/手电）+ fill/枪口 2 | 静态点光 ≤4、瞬态光池 ≤3、Boss 光 ≤2 |
| 阴影 | **0** | 0 | 全部 `castShadow/receiveShadow=false`，禁止烘焙 |
| 粒子 | 上限 900（现有 `PMAX`） | 900 | 尘埃 600 独立池 + 星空 500 静态池不计入战斗池 |
| 动态材质 | 每帧改材质颜色 ≤2 个 | – | Boss 转阶段变色用「换 emissive」，不新建材质 |

---

## 1. 模型规格（src/nb.models.js）

> 文件内现有函数：`mat / glowTex / glowSprite / flashSprite / Models.enemy(type) / Models.weapon(key) / Models.pickup(kind) / Models.projectile(color) / Models.impactBurst(color)`。
> 本节每个条目给出：几何体组合 / 局部尺寸 / 配色 / 发光件 / `userData` 钩子 / 改哪个函数。

### 1.1 ★P0 隐形命中盒（DESIGN.md §5.5，本轮第一优先）

**改 `Models.enemy(type, elite)`（签名扩展，elite 可选，向后兼容）内部、`g.scale.setScalar(def.scale)` 之前：**

```js
// 新增内部 helper（挂在 Models 上，便于测试直接调用）
_hitboxFor(def) {
  const THREE = T(); if (!THREE || !def.hitbox) return null;
  const [w, h, d, y] = def.hitbox;                 // 局部尺寸（受组 scale 缩放）
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 })
  );
  m.visible = false;                               // r128 Raycaster 不检查 visible（已验证）
  m.position.y = y;
  return m;
}
// enemy() 内、add(glow) 之后、setScalar 之前：
const hb = Models._hitboxFor(def);
if (hb) g.add(hb);
```

**命中盒配置表（写入 `CFG.ENEMIES[*].hitbox`，单一数据源；DESIGN §5.5 表 + drone/Boss 建议）：**

| 敌人 | 局部尺寸 `[w,h,d]` | 局部 y | 世界顶（floatY + 局部顶×scale） | 判定 |
|---|---|---|---|---|
| core | `0.9×1.5×0.9` | 0.35 | 1.1 + 1.1×0.5 = **1.65** ✓ | DESIGN §5.5 原表 |
| stalker | `0.8×1.7×0.8` | 1.45 | 0.7 + 2.3×0.42 ≈ **1.667** ✓ | DESIGN §5.5 原表 |
| mech | `1.0×1.8×1.0` | 1.0 | 1.25 + 1.9×0.72 ≈ **2.618** ✓ | DESIGN §5.5 原表 |
| drone（新增建议） | `0.9×1.6×0.9` | 1.5 | 0.85 + 2.3×0.35 ≈ **1.655** ✓ | 见 §1.6，高瘦盒（小而快的敌人给慷慨判定） |
| boss·歼灭者（建议） | `3.2×3.4×3.2` | 1.2 | 2.2 + 2.9×1.6 ≈ **6.84** ✓ | 底部世界 y≈1.4，可钻裆 |
| boss·蜂巢母体（建议） | `2.9×3.0×2.9` | 1.1 | 1.9 + 2.6×1.5 ≈ **5.8** ✓ | 底部世界 y≈1.3 |

- 验收：`_realtest.cjs` 或新增 `_hitbox.cjs` 对 6 种实体各 spawn 一次，眼睛高度（1.55）水平射线 `tryShoot` 单发伤害 > 0（DESIGN §6-#2）。**`nb.player.js` 与 `nb.enemies.js` 零改动**（`enemyRef` 父链查找已存在）。
- **改 `src/nb.core.js`**：`CFG.ENEMIES.core/stalker/mech` 各加 `hitbox:[w,h,d,y]`；新增 `CFG.ENEMIES.drone`（含 hitbox）；新增 `CFG.ENEMIES.boss`（stub，见 §1.7 说明）。
- 注意：`Enemies.kill()` / `HUD._minimap()` 会读 `CFG.ENEMIES[e.type].score/color`，Boss 实体 type 为 `'boss'`，**必须**有 `CFG.ENEMIES.boss` stub（见 §1.7），否则这两个函数抛错。

### 1.2 敌人·core 漂浮核心（增强现有）

改 `Models.enemy()` 的 `type==='core'` 分支：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 外壳（现有） | Icosahedron r0.42, detail1 | 原点 | `mat(0x0a0a18, emissive:col 0.45)` | – |
| 内核（新增） | Sphere r0.17, 12段 | 原点 | `MeshBasic 0xffffff` | `eyeCore`（呼吸缩放） |
| 外环（现有） | Torus r0.62×0.05, 8×28 | `rot.x=π/2` | Basic col | `ring` |
| 内环（现有） | Torus r0.5×0.035, 8×24 | 倾斜 | Basic col, α0.6 | `ring2` |
| 浮游晶片（新增） | 2×Octahedron r0.09, detail0 | 环绕 r0.52 | Basic col（半透明 0.8） | `chips` |
| 眼（现有） | Sphere r0.16, 16段 | `z=0.34` | Basic 白 | – |
| 光晕（现有） | Sprite | – | glowSprite(col,1.7) | `glow` |

`nb.enemies.js _animate()` core 分支追加：`u.chips` 绕 Y 轴 2.2 rad/s 公转；`u.eyeCore.scale = 1 + sin(phase*2.4)*0.2`。

### 1.3 敌人·stalker 潜行蛛机（增强现有）

改 `type==='stalker'` 分支：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 身体（现有） | Box 0.5×0.22×0.62 | `y=0.42` | `mat(0x07070f, emissive:col 0.2)` | – |
| 背脊灯条（新增） | Box 0.06×0.3×0.5 | `y=0.62` | Basic col（呼吸） | `spine` |
| 目镜（现有） | Box 0.4×0.06×0.04 | `y=0.46, z=0.3` | Basic col | – |
| 六足（现有） | Cylinder 0.03→0.015, 长0.5, 6段 | 两侧×3 | `mat(0x101018)` | `legs` |
| 光晕（现有） | Sprite | `y=0.5` | glowSprite(col,1.1) | `glow` |

`_animate()` stalker 分支追加：`u.spine.scale.y = 1 + sin(phase*5)*0.25`（背脊呼吸）。

### 1.4 敌人·mech 重装机甲（增强现有）

改 `type==='mech'`（当前 `else` 分支）分支：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 躯干（现有） | Box 0.7×0.8×0.5 | `y=1.0` | `mat(0x0c0a16, emissive:col 0.18)` | – |
| 胸口散热片（新增） | 2×Box 0.14×0.08×0.04 | `x=±0.2, y=1.15, z=0.26` | Basic col | `vents` |
| 核心（现有） | Sphere r0.16 | `y=1.05, z=0.27` | Basic col | `core` |
| 头（现有） | Box 0.34×0.3×0.34 | `y=1.55` | `mat(0x0a0a14)` | – |
| 目镜（现有） | Box 0.3×0.07×0.05 | `y=1.58, z=0.18` | Basic col | – |
| 肩炮（现有） | Box肩+ Cylinder炮管 | `x=±0.5` | 现有 | – |
| 腿（现有） | 2×Box 0.24×0.6×0.3 | `x=±0.18, y=0.3` | 现有 | – |
| 光晕（现有） | Sprite | `y=1.0` | glowSprite(col,2.0) | `glow` |

`_animate()` mech 分支追加：`u.vents` 交替亮度（`sin(phase*8)` 正负号），炮口在 `_fire` 时闪烁（见 §1.10 弹丸炮口）。

### 1.5 精英变体（共用，P0 视觉随行）

- **改签名**：`Models.enemy(type, elite)`，`elite=false` 默认（`nb.enemies.js spawn()` 改为 `NB.Models.enemy(type, elite)`，其余调用不变）。
- **表现**：精英 = 类型主色不变 + **金色饰件**：构建时给「装饰性发光件」标 `m.userData.trim = true`（外环/目镜/胸口片/背脊等），elite 时统一替换为 `MeshBasicMaterial({color:0xffd700})`；`glow` 精灵换色 `0xffd700` 并 `scale×1.7`（现有 spawn 已做放大，补换色）；头顶加金环 `Torus(0.5, 0.03, 8, 24)` 局部 `y=2.0`（悬浮光环，各体型通用）。
- HUD 侧：精英血条金色 + ★ 已存在（`nb.hud.js _enemyBars`），无需改。

### 1.6 新敌人·drone 自爆蜂群（P0-6）

**改 `Models.enemy()` 新增 `else if (type==='drone')` 分支**（与 DESIGN §5.2 一致：菱形机身 + 旋转警示灯，`g.userData.blink` 供闪烁）：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 菱形机身 | Octahedron r0.32, detail0，`rot.y=π/4` | 原点 | `mat(0x0c0410, emissive:0xff3355 0.5)` | `body` |
| 独眼 | Sphere r0.08, 10段 | `z=0.18` | Basic 白 | – |
| 警示灯（新增） | Sphere r0.05, 8段 | `y=0.28` | Basic `0xff3355` | `blink` |
| 尾喷口（新增） | 4×Cone r0.06×高0.16, 4段，尖端朝下 | 四角 `(±0.2, -0.1, ±0.2)` | `mat(0x0a0a14)` | `thrust` |
| 光晕 | Sprite | – | glowSprite(0xff3355, 0.9) | `glow` |

`nb.enemies.js`：
- `_animate()` 新增 drone 分支：`u.body.rotation.y += dt*3`；警示灯闪烁——平时 `u.blink.scale = 1+sin(phase*10)*0.5`，**引信期**（`e.fuseT>0`）改为 `1+sin(phase*28)*0.8`（红灯狂闪）+ `u.blink.material.color` 白↔红切换（引信视觉核心，配合 `sfx.fuse()`）。
- `spawn()` 处 `def.floatY=0.85` 生效，drone 上下浮动幅度 0.12（现有逻辑自动适用）。
- `_explode(e)`（DESIGN §5.2）表现：`Particles.spawn(e.x,e.y,e.z, 0xff3355, 40, {speed:6,life:0.6})` + `Particles.spawn(...,0xffffff,14,...)` + `NB.Renderer.flashLight(0xff5533, x,y,z, 2.5, 0.3)` + `NB.Entities.Shockwaves.spawn(x,y,z,0xff3355,1.8)` + `NB.Audio.sfx.explosion()`。

### 1.7 Boss 模型（P0-3）

**新增 `Models.boss(subtype)`**（`'titan'` / `'hive'`），返回 Group；`g.userData.type='boss'`、`g.userData.subtype=subtype`。由 `Enemies.spawnBoss(level)`（DESIGN §5.1）建实体并 `mesh.userData.enemyRef=e`。**必须新增 `CFG.ENEMIES.boss = { name:'Boss', color:0xff2233, scale:1.5, radius:1.6, floatY:2.2, score:0 }`**（stub：`kill()` 计分走 `onBossDefeated` +2500，score 置 0 防双计；`_minimap`/`_enemyBars` 读色不炸）。

**歼灭者 titan（L5，红 `0xff2255`，scale 1.6，floatY 2.2，hitbox 见 §1.1）**：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 主体 | Icosahedron r1.15, detail1 | 原点 | `mat(0x0c0614, emissive:0xff2255 0.35)` | – |
| 环A | Torus r1.7×0.09, 10×40 | `rot.x=π/2` | Basic `0xff2255` | `ringA` |
| 环B | Torus r2.05×0.06, 10×36 | `rot.z=1.1` | Basic `0xff44aa`, α0.8 | `ringB` |
| 主眼 | Sphere r0.5, 18段 | `z=0.9` | Basic 白 | `eyeCore`（阶段越深越红越快） |
| 主炮×4 | Cylinder r0.16→0.2, 长1.4, 10段 | `±x/±z` 环布 | `mat(0x05050c, emissive:0xff2255 0.3)` | `cannons` |
| 炮口球×4 | Sphere r0.18, 12段 | 炮管外端 | Basic `0xff2255` | `gunTips`（开火闪烁） |
| 背鳍×4 | Cone r0.55×高1.5, 4段 | `y=1.3` 四向 | `mat(0x0a0a18)` + 边发光 | – |
| 裙甲×4 | Box 0.3×1.0×0.3 | `y=-0.6` 环布 | `mat(0x0a0a18)` | – |
| 光晕 | Sprite | 原点 | glowSprite(0xff2255, 4.2) | `glow` |

**蜂巢母体 hive（L10 最终，毒绿 `0x88ff33`，scale 1.5，floatY 1.9，hitbox 见 §1.1）**：

| 部件 | 几何体 | 局部位置 | 材质/颜色 | userData |
|---|---|---|---|---|
| 主体 | Octahedron r1.35, detail1 | 原点 | `mat(0x07120a, emissive:0x66ff22 0.3)` | – |
| 卵囊×5 | Sphere r0.28, 10段 | 环布 `y=0.6` | Basic `0xccff44`（自转+呼吸） | `eggs` |
| 产卵口 | Cone r0.7×高0.5, 6段，尖端朝下 | `y=-1.2` | Basic `0xccff44`（朝玩家旋转） | `maw` |
| 复眼带 | Box 0.9×0.12×0.1 | `z=1.0` | Basic `0xccff44` | `band`（召唤时频闪） |
| 机械腿×6 | Cylinder r0.06→0.03, 长1.6, 5段 | 环布斜向下 | `mat(0x0a0a18)` | `legs` |
| 光晕 | Sprite | 原点 | glowSprite(0x88ff33, 3.8) | `glow` |

**Boss 通用钩子**（`nb.enemies.js _updateBoss(boss, dt)` 内）：
- 双环反向自转（titan `ringA`/`ringB`、hive `eggs` 公转），`eyeCore`/`eggs` 随 `boss.hp/maxHp` 加速（低血狂闪）。
- **转阶段变色**（DESIGN §4.1）：新增 `Models.bossTint(mesh, phase)`——收集 `mesh.userData.phaseMats`（构建时把主体 emissive 材质、环、眼灯材质都 push 进去），phase2 → `0xff4444` / `0xffaa00`，phase3 → `0xff0044` / `0xff5500`（`emissive.setHex` 换色，不新建材质）；同时 `HUD` Boss 血条加 `flash` 类 + `sfx.bossPhase()` + `Renderer.setAlert` 脉冲加强。
- Boss 头顶挂红灯：`mesh.add(PointLight(0xff2233, 1.4, 26, 1.5))` 局部 `y=2.5`（随 mesh 自动跟随，零每帧开销；hive 用 `0x88ff33`）。

### 1.8 武器（viewmodel，增强现有 3 把 + 新增 arc）

改 `Models.weapon(key)`。公共增强：每把武器在枪口加「膛口环」与 `userData.tip`（枪口世界锚点，供 `Player.tryShoot` 弹粒子/光，见 §3.4）。

| 武器 | 增强部件 | 局部位置 | 材质 |
|---|---|---|---|
| pistol | 膛口环 Torus r0.045×0.015, 6×14 | `y=0.02, z=-0.47`，`rot.y=π/2` | Basic col（环住枪口） |
| shotgun | 双管枪口球×2 Sphere r0.05 | `(±0.05, 0.03, -0.58)` | Basic col |
| smg | 膛口环 Torus r0.04×0.012, 6×12 | `y=0.03, z=-0.42` | Basic col |
| **arc（新增，P1-1）** | 见下 | – | – |

**arc 电弧枪（P1-1，`CFG.WEAPONS[3]` 已定 `color:0x66ff33`）**：

| 部件 | 几何体 | 局部位置 | 材质 |
|---|---|---|---|
| 枪身 | Box 0.14×0.15×0.36 | `y=-0.02, z=-0.1` | dark |
| 双管（喇叭口） | 2×Cylinder r0.035→0.05, 长0.42, 10段 | `x=±0.045, y=0.03, z=-0.34`，`rot.x=π/2` | dark + 口部 Basic 绿 |
| 电弧球 | Sphere r0.05, 10段 | `z=-0.55` | Basic `0x66ff33`（userData.tipGlow） |
| 线圈×3 | Torus r0.05×0.014, 6×14 | `x=0, z=-0.18/-0.25/-0.32` | accent（现有 accent 材质） |
| 弹匣 | Box 0.09×0.2×0.1 | `y=-0.17` | dark |
| 膛口闪光 | 现有 flashSprite | `(0,0.03,-0.6)` | col |

（arc 完整落地含 `Player.tryShoot` 绑定 Digit4 / `_firePelletDir` pierce 支持 / Pickups 弹药，归 DESIGN §4.4/§5.6 程序侧，本文档只负责造型。）

### 1.9 拾取物（增强）

改 `Models.pickup(kind)`（颜色不变：health `0x19ff9c` / ammo `0xffe600` / shield `0x1fa6ff`）：

| 种类 | 主体（现有） | 增强 |
|---|---|---|
| health | Icosahedron r0.26 | 内嵌十字：2×Box 0.07×0.34×0.07，白/绿 emissive（userData.cross，缓转） |
| ammo | Octahedron r0.26 | 3×Box 0.05×0.14×0.05 环绕公转（userData.chips，黄色） |
| shield | Torus r0.22×0.08 | 内嵌圆盘 Circle r0.16, 16段，Basic 蓝 α0.35（userData.disc） |
| 公共 | 外环 Torus r0.4 + 光晕 glowSprite 1.3（现有） | 底部光柱（可选）：Cylinder r0.02→0.12, 高2.4, 6段，加法 α0.18 |

### 1.10 弹丸与特效

- **`Models.projectile(color, opts)`**（签名扩展，opts 可选）：内核 Sphere r0.12 白 + 前亮后暗双光晕（现有 1 个，新增后置拖尾 glowSprite 0.55 同色 α0.5，局部 `z=-0.22`）。`opts.stretch` 时返回组带 `userData.stretch=true`。
- **`nb.entities.js Projectiles.spawn` 增强**：`m.lookAt(x+vx, y+vy, z+vz)` 朝向飞行方向 + `m.scale.set(0.9, 0.9, 1.7)` 沿轴拉伸（弹道感），Boss 弹可传大号（`Models.projectile` 增加 `opts.size` 倍率）。
- **新增 `Models.shockwave(color)`**：Torus r0.4×0.035, 10×40，Basic color，`userData.life=0.5/maxLife=0.5`。用于 drone 自爆（maxR 1.8）与 Boss nova（maxR 5）。
- **新增 `nb.entities.js` 内 `Shockwaves` 小池**（不新增模块）：`spawn(x,y,z,color,maxR)` / `update(dt)`（scale 0.4→maxR 线性扩张、加法透明度 0.9→0 衰减）/ `clear()`，挂 `NB.Entities.Shockwaves`。调用：`Enemies._explode`、`_updateBoss` nova、`Projectiles` 不涉及。
- `impactBurst` 现有保留（命中火花）。

---

## 2. 环境与氛围（src/nb.world.js buildThree / src/nb.renderer.js）

### 2.1 地面网格纹理变体（`nb.world.js _gridTexture(THREE)` → `_gridTexture(THREE, tint)`）

- 参数化：主边框色 `tint`、副线 `rgba(tint,0.45)`、内十字线（0.5 格）`rgba(tint,0.18)`；底色随层带微调（L1-3 `0x0a0820`、L4-6 `0x160620`、L7-9 `0x1c0610`、L10 `0x200610`）。
- `buildThree()`：`const tint = this.paletteAccent()`（`World.paletteFor(level)` 的氛围色）；`floorMat.emissive` 用 tint、`emissiveIntensity` 0.55（现状 0.9 太亮，降低让墙灯与敌人更突出）。
- 地板外延：地板平面从 `fw×fh` 扩到 `(fw+4C)×(fh+4C)`，外圈用同纹理但重复次数更大、亮度减半（远景感），Boss 天窗看出去不再「悬空」。

### 2.2 墙体发光装饰带（`nb.world.js buildThree()` 墙循环之后）

- 新增几何体 `stripGeom = BoxGeometry(C*1.02, 0.1, C*1.02)`，每区域一张 `InstancedMesh`（与墙同 list 同矩阵循环），`MeshBasicMaterial({color, transparent:true, opacity:0.55})`：
  - 低带：`y=0.5`（踢脚线光带）
  - 高带：`y=H-0.5`（檐口光带，与顶帽呼应）
- 开销：5 区域 × 2 = +10 draw calls（InstancedMesh，可接受）；`frustumCulled=false` 同现有墙。
- 效果：走廊四面墙都有连续霓虹光带，解决「墙面色块过平」问题。

### 2.3 支柱 / 掩体样式（`buildThree()` 障碍物循环）

- **支柱（v=6）**：圆柱段数 10→**6**（六边形，低多边形语言）+ 两侧竖灯带 `2×Box(0.05, H*0.9, 0.05)` 局部 `x=±0.22`（Basic 区域色 α0.8）+ 基座 `Cylinder(0.34→0.38, 高0.1, 6段)` `y=0.05` + 现有顶部环。
- **掩体（v=7）→ 数据终端**：Box 主体不变 + 屏幕面板 `Box(0.5, 0.34, 0.03)` 发光 `0xffae00`（朝向随机四向 `rot.y∈{0,π/2,π,3π/2}`，z 偏 0.4C）+ 四角 LED `4×Sphere r0.03` Basic 橙；顶部条现有保留。
- 颜色跟随层带：支柱灯带/屏幕用 `this.palette` 氛围色或区域色（支柱用区域色，掩体屏幕固定橙 `0xffae00` 保持可读性）。

### 2.4 漂浮尘埃粒子（`nb.renderer.js`）

- `Renderer.init()` 追加：`this._dust` = `THREE.Points`（600 点，随机位置 32×6×32 盒 + 随机速度数组 `_dustVel`，`PointsMaterial({size:0.06, color:0x88ccff, transparent:true, opacity:0.35, depthWrite:false, blending:Additive, fog:false})`），加入 scene。
- 新增 `Renderer.updateDust(dt, px, pz)`：每帧 `pos += vel*dt`，以玩家为中心环绕（`pos = ((pos - center + R) % 2R) - R + center`，R=16）；`frustumCulled=false`。
- 调用：`nb.game.js _loop()` 内 `NB.Renderer.updateDust(dt, P.x, P.z)`。
- 开销：600 顶点单次 draw call，战斗粒子池不受影响。

### 2.5 远景星空 / 网格地平线 / Boss 天穹（`nb.renderer.js` + `nb.world.js`）

- **星空**：`Renderer.init()` 追加 `this._sky` = `Points`（500 星，均匀分布半径 90 穹顶上半球，`PointsMaterial({size:0.5, color:0xaaccff, transparent:true, opacity:0.8, fog:false})`，`frustumCulled=false`）。默认不可见（天花板盖住）；Boss 层天窗打开后可见。
- **网格地平线**：距玩家 ~80 处竖立大网格面 `PlaneGeometry(160, 60)` ×4 围合（或单面朝玩家），加法半透明网格纹理（复用 `_gridTexture` 变体），`fog:false`，位置固定场景中心外圈——通过天窗看到「数据地平线」。
- **天花板改瓦片（`buildThree()`）**：天花板从整张平面改为**逐开放格 InstancedMesh 瓦片** `BoxGeometry(C, 0.06, C)`（250 个实例 1 次 draw call，`frustumCulled=false`），**Boss 竞技场中心半径 3 格的瓦片跳过** → 形成天窗。`World.arenaForBoss()`（DESIGN §5.1 已有）记录竞技场中心 cell，`buildThree` 复用其坐标算跳过集合。
- Boss 层效果链：天窗 + 星空 + 网格地平线 + 红雾（§2.6）+ 红色警报光（§3.5）= 最终战「城市上空」史诗感。

### 2.6 雾效与区域色演变（`nb.renderer.js setMood` + `nb.core.js CFG.MOOD`）

- **新增 `CFG.MOOD`**（`src/nb.core.js`）：
```js
CFG.MOOD = {
  bands: [
    { min:1, fog:0x0c0628, bg:0x0c0628, amb:0x5566aa, accent:0x00e6ff },
    { min:4, fog:0x1a0424, bg:0x1a0424, amb:0xaa4466, accent:0xff2bd6 },
    { min:7, fog:0x24060e, bg:0x24060e, amb:0xaa4444, accent:0xff4455 },
    { min:10,fog:0x2a0410, bg:0x2a0410, amb:0xcc3333, accent:0xff2233 },
  ],
  bossFogFar: 40,          // Boss 层雾距拉远（看清天窗）
  alert: { fog:0x3a0410, bg:0x2a0410, amb:0xff4444 },
};
```
- **新增 `Renderer.setMood(level, isBoss)`**：取 band → `scene.fog.color.setHex`、`scene.background.setHex`、Ambient 光 `color.setHex(band.amb)`、Directional 光色微调；`isBoss` 时 `Fog` 的 far 拉到 `CFG.MOOD.bossFogFar` 并叠加 `setAlert`（§3.5）。
- **`World.paletteFor(level)`**：返回 `{ accent, floorTint }`（band 派生），`buildThree` 的 floor/墙灯带/支柱读它；`PALETTE` 区域色板本身不变。
- 调用：`nb.game.js _loadLevel()` 末尾 `NB.Renderer.setMood(this.level, this.level % CFG.BOSS.every === 0)`；Boss 击杀后 `setMood(level, false)`。

---

## 3. 光照（src/nb.renderer.js + src/nb.player.js 手电/枪口）

### 3.1 现状盘点

`Renderer.init`：Ambient `0x5566aa×1.15` + Hemisphere `0x6677cc/0x180f30×1.0` + Directional `0xaabbff×0.7@(5,10,3)`。
`Player.init`：手电 SpotLight `0xeaf6ff, 6.0, 距离34, 角0.62, 半影0.45, decay1.0` + 补光 PointLight `0x7788cc, 1.8, 12` + 枪口 PointLight `0xffffff, 0→3, 8, decay2`。
问题：手电过亮导致远处一片白、无衰减感；场景无任何点位光源，房间内除手电外全平。

### 3.2 手电衰减增强（`nb.player.js init/update`）

- 参数：`SpotLight(0xeaf6ff, 7.0, 30, 0.55, 0.5, 1.6)`（角度收窄、decay 提到 1.6，配合 r128 legacy 模式得到「中心亮、快速衰减」的手电质感）。
- 动态：`update()` 中 `this._flashlight.intensity = 7.0 + sin(t*37)*0.4`（微呼吸）+ 冲刺时 `+1.2`（步伐感）；开火瞬间 `color.lerp(武器色, 0.25)` 80ms 内回弹（用现有 `_muzzle` 同款 `damp` 模式）。
- 手电锥体光晕辅助：枪口方向加 1 个加法 glowSprite（尺寸 1.6，`visible=flashOn`，随相机，纯视觉）——弥补 r128 无体积光。

### 3.3 点光源布点（`nb.world.js buildThree` 静态灯柱）

- 上限 **4 个**静态点光：从支柱障碍格（v=6）中挑 4 个互相距离 > 5 cell 的格子，`PointLight(区域色, 0.55, 15, 1.6)` 置于 `(wx, H*0.55, wz)`；`World._lights` 数组保存，`dispose()` 一并移除。
- 选格规则：优先「出生室附近 + 最大房间」；不够 4 个就少放（允许 0 个，不兜底）。
- 效果：房间中央光柱（与支柱造型呼应），走廊靠手电。**禁止**逐墙/逐柱打光（draw call 与 fragment 成本）。

### 3.4 动态光效（`nb.renderer.js` 瞬态光池 + 现有枪口）

- **新增 `Renderer.flashLight(color, x, y, z, intensity, life)`**：内部 3 槽池 `this._flashes`，每个 `{light:PointLight(decay 2, distance 12), t, life}`；`update()`（并入 render 或 `_loop`）逐帧 `intensity` 线性衰减、到期 `scene.remove` + 复用。调用方：
  - `Enemies._explode`（drone 自爆）：`0xff5533, 2.5, 0.3`
  - `_updateBoss` nova：`0xff2244, 4.0, 0.5`
  - `Enemies.kill` 击杀 Boss：`0xffffff, 3.5, 0.4`
- **枪口光增强（`nb.player.js tryShoot`）**：现有 `_muzzle` 已按武器色闪烁；追加在 `Models.weapon(key)` 的 `userData.tip`（本地坐标）用 `localToWorld` 取世界枪口，在那里 `Particles.spawn(..., w.color, 6, {speed:2.5, life:0.12})`（比现有「前 0.6 固定偏移」更贴枪口）。
- 击杀/命中闪光：现有粒子已足够，不加光（省预算）。

### 3.5 Boss 战红色警报光（`nb.renderer.js setAlert` + Boss 实体光）

- **新增 `Renderer.setAlert(on)`**：
  - `on=true`：`scene.background/fog` 立即 set 到 `CFG.MOOD.alert`；Ambient 色 `0xff4444`；`render()` 里 `amb.intensity = 1.15 + sin(performance.now()/180)*0.3`（红色脉冲）；`this._alert=true`。
  - `on=false`：`this._alert=false`，由 `Game._loadLevel` 调 `setMood(level)` 恢复层带。
- Boss 本体红灯：`spawnBoss` 时 `mesh.add(PointLight(0xff2233, 1.4, 26, 1.5))` 局部 `y=2.5`（自动跟随，零每帧代码）；hive 用 `0x88ff33`。
- 转阶段（`_updateBoss`）：`Renderer.flashLight(0xff2244, boss.x, boss.y, boss.z, 3, 0.4)` + HUD 红闪（`#damageFlash` 复用）+ `sfx.bossPhase()`。
- 性能：警报光 = 2 个点光 + Boss 挂载 1 个，瞬态池共享，总量在 §0.3 预算内。

### 3.6 性能纪律（照做）

1. 全部 `castShadow=false / receiveShadow=false`（保持现状）。
2. 静态点光 ≤4 且 distance≤15；瞬态光池 ≤3；Boss 光 ≤2。
3. 发光优先 emissive/加法精灵，**绝不**为「好看」加光源。
4. 每帧改 `emissive` 的材质 ≤2 个（Boss 阶段色），改 `intensity` 的光 ≤3 个。

---

## 4. HUD / UX（src/nb.hud.js + index.html CSS）

### 4.1 准星（`_drawFx` 内，新增状态 `this._hitT`）

- 样式开关：读 `NB.Settings.values.crosshair`（DESIGN §5.7 新增：0 十字 / 1 圆点 / 2 无）：
  - 0 十字：现有 4 线 + 中心点，展开量 `spread = 4 + recoil*16 + _hitT*10`（命中时张开回缩）；
  - 1 圆点：`arc(cx, cy, 3+spread*0.4)` 描边；
  - 2 无：跳过准星绘制。
- 命中变色：`_hitT>0` 时准星颜色闪白 `#fff`（命中反馈），crit 闪金 `#ffd700`；平时武器色（现状）。
- 瞄准红显（可选，P2）：每 6 帧做一次短距 `Raycaster` 对 `Enemies.hitMeshes()`，命中时准星转红 `#ff4455`。

### 4.2 命中反馈（hitmarker / 屏震 / 伤害方向 / 伤害数字）

- **hitmarker**：新增 `HUD.hitmark(crit)`：`this._hitT=0.18; this._hitCrit=!!crit`；`_drawFx` 在中心画 4 条对角短刻线（白/金），长度随 `_hitT` 由 9→3 收缩。调用：`nb.enemies.js damage()` 命中分支（`if (NB.HUD) NB.HUD.hitmark(crit)`）——**不碰 nb.player.js**。
- **屏震**：新增 `Player.addShake(m)`（`this._shake = min(1, this._shake+m)`），`update()` 中 `this._shake = damp(...,6,dt)`，相机 `rotation.x/y` 叠加 `shake*sin(t*47±rand)*0.02`；`hurtT>0` 时再叠红闪（现有）。数值：受伤 0.35、击杀 0.12、nova 0.5、drone 爆炸 0.4（`d<2` 内）。受 `Settings.values.shake`（DESIGN §5.7）开关控制（0 时 `addShake` 直接 return）。调用：`nb.player.js hurt()`、`nb.enemies.js kill()/_explode()`。
- **伤害方向指示**：`Player.hurt(dmg, sx, sz)`（签名扩展，可选参数，向后兼容）；`this._hitDir={x:sx,z:sz,t:1.2}`。`_drawFx`：把源方向投影到屏幕——`rel = yaw 相对角度`，在屏幕边缘半径 R=min(W,H)*0.42 处画红色三角箭头，α 随 t 衰减；正面 30° 内不画（已被受击红闪覆盖）。调用：`Entities.Projectiles.update` 传 `p.x,p.z`；`Enemies._explode`、Boss 攻击传 Boss 位置。
- **伤害数字**：`HUD.dmgNumber(x,y,z,dmg,crit)` = 复用 `pickupFloat`（世界→屏幕浮字）：文案 `''+dmg`，普通白 `#fff`、暴击金 `#ffd700` 字号 +4。受 `Settings.values.dmgNumbers` 开关。调用：`nb.enemies.js damage()` 内（crit 已有入参）。

### 4.3 低血量警示

- `HUD.update()`：`P.hp / NB.Perks.maxHp() <= 0.3` → 给 `document.body`（或新 `#lowHp` div，index.html 加元素）加 class `lowHp`；CSS：
```css
#lowHp { position:fixed; inset:0; pointer-events:none; z-index:6;
  background:radial-gradient(ellipse at center, transparent 40%, rgba(255,20,40,.28) 100%);
  opacity:0; transition:opacity .3s; }
body.lowHp #lowHp { opacity:1; animation: lowPulse 1.1s infinite; }
@keyframes lowPulse { 0%,100%{opacity:.55} 50%{opacity:1} }
```
- 心跳音：低血时 `HUD.update` 内计时器每 0.9s 调 `NB.Audio.sfx.lowHp()`（音量低、不叠）。
- 现有 HP 条变红逻辑保留（`el.hp.style.background` 已是 30% 阈值）。

### 4.4 Boss 血条（DESIGN §5.1 契约：`showBossBar(hp,max,name)` / `hideBossBar()`）

- `HUD.init()` 内追加 DOM（隐藏态）：
```html
<div id="bossBar" style="position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(560px,62vw);display:none;z-index:8;">
  <div id="bossName" style="text-align:center;color:#ff4455;font-size:15px;letter-spacing:3px;text-shadow:0 0 10px #ff4455;"></div>
  <div style="height:14px;border:1px solid #ff4455;border-radius:3px;overflow:hidden;background:rgba(0,0,0,.6);box-shadow:0 0 18px rgba(255,68,85,.5);">
    <div id="bossHp" style="width:100%;height:100%;background:linear-gradient(90deg,#ff2233,#ff8800);transition:width .1s;"></div>
  </div>
  <div id="bossPhase" style="display:flex;justify-content:space-between;margin-top:2px;font-size:10px;color:#ff8899;">
    <span>PHASE I</span><span>PHASE II</span><span>PHASE III</span>
  </div>
</div>
```
- `showBossBar(hp, max, name)`：`display:block`；`bossName` 文本；`bossHp.style.width = clamp(hp/max*100,0,100)+'%'`。`hideBossBar()`：`display:none`。
- 转阶段闪烁：`_updateBoss` 相位变化时给 `#bossBar` 加 class `flash`（CSS keyframes 亮度闪 0.4s 后移除）；阶段格当前段高亮（`bossPhase` 子 span 加 `color:#fff;text-shadow`）。
- 调用方（DESIGN §5.1）：`nb.enemies.js spawnBoss`（初始化）/ `_updateBoss`（每帧刷新）/ `kill`（隐藏）。
- 细节：`_enemyBars` 对 `e.type==='boss'` `continue`（不画头顶小血条，避免双条）。

### 4.5 击杀连杀提示（P1-8 前置，视觉先行）

- `nb.enemies.js` 加字段 `streak:0`；`kill()` 内 `this.streak++` 并调 `NB.HUD.killStreak(this.streak)`；`Player.hurt()` 调 `NB.HUD.killStreak(0)`（打断）。
- `HUD.killStreak(n)`：n<2 → 隐藏计数；n≥2 → 中央 toast 级大字 + 顶部小计数：
  - 文案：2 双杀 / 3 三连杀 / 4 四连杀 / 5 狂怒连杀 / 7 屠杀盛宴 / 10 灭世机器（+ 对应 `sfx.streak(n)` 音高递增）。
  - 实现：复用 `toast()` 主文案 + 新 `#streakTxt` 小元素（右上 score 下方）常显 `×n`，2s 淡出。
- 精英击杀额外金色 toast（`#ffd700`）「精英清除 +200」。

### 4.6 升级卡动画（`HUD.showUpgradeChoices` + index.html CSS）

- `showUpgradeChoices` 生成的 `.perkCard` 加 `style.animation = 'cardIn .5s cubic-bezier(.2,1.4,.4,1) both'; style.animationDelay = (i*0.08)+'s'`（i 为卡片索引）。
- index.html CSS 追加：
```css
@keyframes cardIn { from { opacity:0; transform:translateY(30px) scale(.8) rotateX(18deg); } to { opacity:1; transform:none; } }
.perkCard { transition:transform .15s, box-shadow .15s, border-color .15s; }
.perkCard:hover { transform:scale(1.07) translateY(-4px); box-shadow:0 0 30px #0ff, 0 0 60px #f0f; border-color:#f0f; }
```
- 标题「LAYER X CLEARED」加扫光：`.glow-title` 已有 flicker；面板加数据网格背景（`repeating-linear-gradient` 细线，α 0.05）与入场 `fadeUp`。
- 现有 hover 内联样式可删（交给 CSS 类）。

### 4.7 菜单 / 暂停界面美化（index.html CSS + `HUD.showPauseMenu`）

- **主菜单**：`#overlay` 背景追加网格渐变（`repeating-linear-gradient(0deg, transparent 0 2px, rgba(0,255,255,.05) 2px 3px)` 双方向叠加）；标题下加「数据流」装饰行（CSS 动画 `marquee`，低开销）；现有 glow-title/panel/btn 保留。
- **暂停菜单（P1-4，DESIGN §5.7 契约 `HUD.showPauseMenu(handlers)`）**：新增函数，面板 4 按钮：继续 / ⚙ 设置 / 重新开始本局 / 返回主菜单；样式复用 `.btn`（改小号 `.btn-sm`：padding 12px 34px、字号 15px、间距 8px 竖排）；背景沿用 `#overlay` 遮罩 + blur。调用：`nb.game.js pause()` 替换现有 `showOverlay` 文案。
- 新增 CSS：`.btn-sm`、`#overlay` 网格背景、`.pausePanel`（复用 `.panel`）。

### 4.8 胜利结算界面（DESIGN §5.3 契约 `HUD.showVictory(stats, isRecord)`）

- 新增 `HUD.showVictory(stats, isRecord)`：
```js
showVictory(stats, isRecord) {
  this.showOverlayTitle('网格突破', 'VICTORY · 数据网格已净化', ...) // 内部组装
  // 面板: 数据层 X · 得分 Y · 击杀 Z · 用时 M:SS · 强化摘要(Perks.list())
  // 最高分行: isRecord → '<b class="record">★ 新纪录 ' + score + '</b>'（金色 + pulse 动画）
  // 按钮: 再来一局 / 回主菜单（Game.restartRun() / Game.toMenu()）
}
```
- CSS：`.record { color:#ffd700; text-shadow:0 0 14px #ffd700; animation: recordPulse 1s infinite alternate; }`；金色标题（`#ffd700` 渐变）。
- 死亡结算（P1-3）：`onPlayerDead` 的 `showOverlay` 内嵌 `HUD.showStats(panelEl, stats)`（复用统计行渲染，胜利/死亡共用组件）。
- 调用：`nb.game.js win()`（DESIGN §5.3）。

### 4.9 新手引导（P1-2，样式约定）

`HUD.showTutorialStep(i)` / `HUD.hideTutorial()`：底部居中提示条（复用 toast 样式 + 深色底条），图标 + 文案（移动/射击/拾取/强化/Boss），不打断操作、Esc 可关。触发点见 DESIGN §4.5。

---

## 5. 音频（src/nb.audio.js）

### 5.1 工具回顾

现有原语：`tone(freq, dur, type, vol, slideTo)`（振荡器+增益包络）、`noise(dur, vol, filt, type)`（噪声缓冲+滤波器）、`drone(on)`（55/82.5Hz 双正弦 + 0.18Hz LFO 底垫）、`SFX` 对象、`master` 增益。所有新音效只用这 3 个原语，**不引入采样/外部资源**。

### 5.2 新增音效清单（精确配方 = 可直接照抄）

| 音效 | 配方（tone/noise 调用） | 触发 |
|---|---|---|
| `sfx.headshot()` 爆头 | `tone(1500,0.05,'square',0.16,700); noise(0.03,0.08,4500,'highpass')` | 命中判定 crit（`nb.player.js` 或 `nb.enemies.js damage`，随 hitmarker 实现走 `damage` 处） |
| `sfx.upgrade()` 强化 | `[660,880,1320].forEach((f,i)=>setTimeout(()=>tone(f,0.18,'triangle',0.24), i*90)); tone(1980,0.5,'sine',0.1)` | `Game.onAllCleared` 打开升级面板时 |
| `sfx.alarm(dur=2)` 警报 | 交替方波：`for(i<4){setTimeout(()=>tone(880,0.18,'square',0.16), i*440); setTimeout(()=>tone(660,0.18,'square',0.16), i*440+220)}` | 敌人进入警戒（P1-8）、Boss 出场（bossIntro 内嵌） |
| `sfx.fuse()` 引信 | `[1200,1600,2000].forEach((f,i)=>setTimeout(()=>tone(f,0.03,'square',0.12), i*80))` | drone 引信倒计时（`Enemies.update` drone 分支） |
| `sfx.explosion()` 爆炸 | `noise(0.6,0.5,260); tone(70,0.5,'sawtooth',0.32,28)` | `Enemies._explode` |
| `sfx.bossIntro()` | `tone(110,1.4,'sawtooth',0.3,52); noise(1.0,0.28,420); setTimeout(()=>this.alarm(2.4),300); tone(55,2.0,'sine',0.2)` | `Enemies.spawnBoss`（DESIGN §5.1 占位→落地） |
| `sfx.bossHit()` | `noise(0.16,0.34,700); tone(210,0.16,'square',0.26,80)` | `Enemies.damage` 且 `e.type==='boss'` |
| `sfx.bossPhase()` | `tone(520,0.5,'sawtooth',0.24,1040); noise(0.4,0.3,900); tone(130,0.6,'square',0.22,260)` | `_updateBoss` 转阶段 |
| `sfx.nova()` | `noise(1.1,0.5,180); tone(52,1.0,'sine',0.4,24)` | Boss nova 攻击 |
| `sfx.victory()` | `[523,659,784,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,0.5,'triangle',0.26), i*140)); tone(262,1.6,'sine',0.12,523)` | `Game.win()` |
| `sfx.lowHp()` 心跳 | `tone(68,0.09,'sine',0.24); setTimeout(()=>tone(55,0.09,'sine',0.2),260)` | HUD 低血计时器（§4.3） |
| `sfx.streak(n)` 连杀 | `tone(520+n*70,0.12,'square',0.18,1040+n*70)` | `HUD.killStreak(n)` |
| `sfx.reload()`（增强） | 现有 2 音 + `setTimeout(()=>noise(0.04,0.12,2400,'highpass'),200)`（弹匣卡入） | 不变（`Player.reload`） |

### 5.3 氛围音乐层方案（`NB.Audio.music` 对象）

> 目标：无采样、纯振荡器分层，音量预算 ≤0.2（master 0.45 下）。全部可开关、可淡入淡出。

| 层 | 节点构成 | 默认状态 | 控制 |
|---|---|---|---|
| **A 底垫 pad** | 现有 `drone()` 升级为 3 音：55 / 82.5 / 110Hz（110 为新加，detune ±4），gain 0.04，0.15Hz LFO 调制 | 常开（play 状态） | `music.start()/stop()` |
| **B 节拍 kick** | `setInterval` 调度：每 1.15s `tone(55,0.12,'sine',0.09)`（低音鼓）；Boss 期加速 0.85s | play 常开 | `start/stop`，`setBoss(on)` 改周期 |
| **C 战斗层** | 2 振荡器 110/165 sawtooth（gain 各 0.012）+ 噪声层 highpass 2000（gain 0.015），随 `setCombat` gain 0↔0.04 淡入（ramp 0.6s） | 关闭 | `music.setCombat(on)` |
| **D Boss 层** | pad 频率降到 41.2/55（不协和）、kick 加速、战斗层常开、可叠一次 `sfx.alarm(3)` | 关闭 | `music.setBoss(on)` |

- **新增函数**：`NB.Audio.music = { start(), stop(), setCombat(on), setBoss(on), _pad, _kickTimer, _combatGain }`，内部用 `actx.createGain()` 做各层总线（方便 ramp）。
- **调用方**：`Game.startGame()/resume()` → `music.start()`；`pause()/onPlayerDead()/win()/toMenu()` → `music.stop()`；`onAllCleared()` → `setCombat(false)`；`spawnBoss` → `setBoss(true)`；Boss 击杀 → `setBoss(false)`；`tryShoot()/_fire()` → `setCombat(true)`。
- **音量预算**：pad 0.04 + kick 0.09 + combat 0.04 + boss 0.02 ≈ **0.19**，SFX 峰值 0.4 在其上，不压 master。

### 5.4 与 DESIGN.md 契约对齐

`NB.Audio.sfx.bossIntro()/bossHit()/bossPhase()` 在 DESIGN §5.1 为「字段占位」，本文档给出完整实现，**签名不变**；调用方按 §5.1：`nb.game.js` / `nb.enemies.js`。

---

## 6. 接口契约（新增/增强函数总表）

> 约定同 DESIGN §5：`实现文件` = 唯一实现处；`调用文件` = 所有调用处；签名即契约。所有新字段写入 CFG / 对象字面量，不隐式挂全局。

### 6.1 NB.HUD.*（实现：src/nb.hud.js）

| 契约 | 签名 | 调用文件 |
|---|---|---|
| Boss 血条（DESIGN §5.1 原契约） | `showBossBar(hp, max, name)` | `nb.enemies.js`（spawnBoss / `_updateBoss`） |
| 同上 | `hideBossBar()` | `nb.enemies.js`（kill） |
| 胜利结算（DESIGN §5.3 原契约） | `showVictory(stats, isRecord)` | `nb.game.js`（win） |
| 统计行组件（P1-3） | `showStats(panelEl, stats)` | `showVictory` / `Game.onPlayerDead` |
| 暂停菜单（DESIGN §5.7 原契约） | `showPauseMenu({resume, settings, restart, toMenu})` | `nb.game.js`（pause） |
| 命中刻线 | `hitmark(crit)` | `nb.enemies.js`（damage 命中分支） |
| 伤害数字 | `dmgNumber(x, y, z, dmg, crit)`（内部复用 pickupFloat） | `nb.enemies.js`（damage） |
| 连杀提示 | `killStreak(n)`（n=0 隐藏） | `nb.enemies.js`（kill）/ `nb.player.js`（hurt） |
| 引导（P1-2） | `showTutorialStep(i)` / `hideTutorial()` | `nb.game.js` / `nb.entities.js` |
| 内部状态 | `_hitT/_hitCrit/_streakTxt` | – |

### 6.2 NB.Audio.*（实现：src/nb.audio.js）

| 契约 | 签名 | 调用文件 |
|---|---|---|
| Boss 三音（DESIGN §5.1 占位→落地） | `sfx.bossIntro()` / `sfx.bossHit()` / `sfx.bossPhase()` | `nb.enemies.js` |
| 新增 SFX | `sfx.headshot() / upgrade() / alarm(dur) / fuse() / explosion() / nova() / victory() / lowHp() / streak(n)` | 见 §5.2 触发列 |
| 增强 | `sfx.reload()`（内部加第三音） | `nb.player.js` |
| 音乐层 | `music.start() / stop() / setCombat(on) / setBoss(on)` | `nb.game.js` / `nb.enemies.js` |

### 6.3 NB.Models.*（实现：src/nb.models.js）

| 契约 | 签名 | 调用文件 |
|---|---|---|
| 命中盒（DESIGN §5.5 原契约落地） | `enemy(type, elite?)` 内部 + `_hitboxFor(def)` | `nb.enemies.js`（spawn 传 elite） |
| 新敌人（DESIGN §5.2 原契约） | `enemy('drone')` 分支（`userData.blink`） | `nb.enemies.js` |
| Boss 模型 | `boss(subtype)`（'titan'/'hive'） | `nb.enemies.js`（spawnBoss） |
| Boss 转阶段变色 | `bossTint(mesh, phase)`（emissive 换色） | `nb.enemies.js`（`_updateBoss`） |
| 武器（含 arc，P1-1） | `weapon(key)` 增强 + `userData.tip` | `nb.player.js` |
| 弹丸增强 | `projectile(color, opts?)`（拖尾/拉伸/尺寸） | `nb.entities.js`（Projectiles.spawn） |
| 冲击波 | `shockwave(color)` | `nb.entities.js`（Shockwaves.spawn） |
| 拾取物增强 | `pickup(kind)`（十字/芯片/圆盘/光柱） | `nb.entities.js` |

### 6.4 NB.Renderer.*（实现：src/nb.renderer.js）

| 契约 | 签名 | 调用文件 |
|---|---|---|
| 层带氛围（雾/背景/环境光） | `setMood(level, isBoss)` | `nb.game.js`（`_loadLevel`） |
| Boss 红色警报光 | `setAlert(on)` | `nb.enemies.js`（spawnBoss / `_updateBoss` / kill） |
| 瞬态闪光（drone/Boss） | `flashLight(color, x, y, z, intensity, life)` | `nb.enemies.js` |
| 尘埃粒子 | `updateDust(dt, px, pz)` | `nb.game.js`（`_loop`） |
| 星空/地平线（内部） | `init()` 内建 `_sky` | – |

### 6.5 与 DESIGN.md §5 的关系 / notes

| # | 差异点 | 处理 |
|---|---|---|
| 1 | §5.5 命中盒尺寸表 → 写入 `CFG.ENEMIES[*].hitbox` | 不冲突（实现细节）；DESIGN 表为权威，CFG 为唯一数据源，两处数值必须一致 |
| 2 | §5.5 未定义 drone/Boss 命中盒 | **新增建议**（§1.1 表），drone 顶 ≈1.655 ≥1.65 达标 |
| 3 | `Models.enemy(type)` 签名扩展 `(type, elite?)` | 向后兼容；elite 视觉（金饰/金环）为表现层，数值仍走 spawn 现有 elite 逻辑 |
| 4 | Boss 实体 type=`'boss'`，需 `CFG.ENEMIES.boss` stub（score:0） | 防 `kill()` 双计分与 `_minimap` 崩；Boss 奖励只走 `onBossDefeated`（DESIGN §5.1） |
| 5 | §5.1 `bossIntro/bossHit/bossPhase` 为「占位」 | 本文档 §5.2 落地配方，**签名不变** |
| 6 | `NB.Renderer.*` 全部为新增（DESIGN 未列） | 表现层扩展，无冲突；若与 DESIGN 冲突一律以 DESIGN 为准并在本文档回写 |
| 7 | Boss 层杂兵数量 ×0.4 + Boss（DESIGN §4.1）：`Enemies.total` 计算需含 Boss | 程序侧注意 `onAllCleared` 触发条件（Boss 层不清杂不判层清，走 `onBossDefeated` 流程） |
| 8 | HUD 血条/小地图对 boss 的防御（§1.7 的 `CFG.ENEMIES.boss`） | 与 DESIGN §5.1「Boss 存活期间小地图红点」一致，红点色取 stub.color |

### 6.6 P0 落地清单（先做这些）

1. **P0-1 命中盒**（§1.1）：`nb.core.js` 加 `hitbox` 字段 → `nb.models.js` 加 `_hitboxFor` + `enemy()` 挂载 → `_realtest.cjs` 补 6 实体眼睛高度射线断言（DESIGN §6-#2）。
2. **CFG.ENEMIES.drone / CFG.ENEMIES.boss stub**（§1.1/§1.7，随 P0-1 一起，一行成本防崩）。
3. **Boss 模型 + 光**（§1.7/§3.5）：`Models.boss(subtype)`、`bossTint`、`setAlert`、`flashLight`。
4. **环境基座**（§2）：`CFG.MOOD` + `setMood` + 地板变体 + 墙灯带 + 天花板瓦片天窗。
5. **HUD 反馈组**（§4.2-4.5）：hitmark / 屏震 / 方向指示 / Boss 血条 / 连杀。
6. **音频组**（§5.2-5.3）：新增 SFX + music 层。

---

## 7. 验收建议（与 DESIGN.md §6 对齐）

- DESIGN §6-#2 命中盒回归 → §1.1 落地后全绿（`pistol ≥1`）。
- DESIGN §6-#3 Boss 契约：`spawnBoss(5)` 返回 `{type:'boss', hp>0, phase:1}`；`Models.boss('titan')` 可建组、`bossTint(mesh,2)` 不抛错。
- DESIGN §6-#4 drone：`Models.enemy('drone')` 有 `userData.blink`；自爆 VFX（粒子/闪光/冲击波/爆炸音）可调用无异常。
- 性能自检（§0.3 预算表）：`World.buildThree` 后 draw call ≤200、光源 ≤10、无阴影。
- 离线约束：全部纹理/音效程序化，无任何外部 URL（grep `http` / `fetch` 确认无新增）。

---

*本文档为活文档：与 DESIGN.md 同步维护；任何表现层新增/变更必须回写 §6 契约表。冲突时以 DESIGN.md 为准。*
