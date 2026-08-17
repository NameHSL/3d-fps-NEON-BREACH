/* ============================================================
   _test_perf.cjs — R2 验收测试 C：P1-11 渲染性能（R2_SPEC §4.6）
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   断言（§4.6 共 8 条，本文件 16 条：C14 拆 a/b 两断言）：
     C1-C4  RENDER_QUALITY 配置锁（粒子 450/900、尘埃 300/600、
             星空 250/500、弹幕 40/60）
     C5     detect 分档（低配机→low / 高配机→std）
     C6-C9  L10 静态 draw call 预算（isMesh 总数 ≤ 40、普通网格 ≤ 20、
             障碍零普通网格、障碍 InstancedMesh ≤ 8）
     C10-C11 粒子预算随档位（std=900 / low=450；连发 600 粒 ≤ 450）
     C12-C13 尘埃/星空点数分档（300/600、250/500）
     C14-C15 弹幕峰值保护（low ≤ 40 / std ≤ 60，新弹恒出现）
   退出码：全部通过 0，否则 1。
   说明：仅改测试侧；未修改任何 src/* 与 index.html。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const W = NB.World;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

R.section('R2-C 渲染性能（P1-11）');
const RQ = NB.CFG.RENDER_QUALITY;
R.check('C1 配置锁：粒子 low/std = 450/900', RQ.low.particles === 450 && RQ.std.particles === 900,
  JSON.stringify([RQ.low.particles, RQ.std.particles]));
R.check('C2 配置锁：尘埃 low/std = 300/600', RQ.low.dust === 300 && RQ.std.dust === 600);
R.check('C3 配置锁：星空 low/std = 250/500', RQ.low.sky === 250 && RQ.std.sky === 500);
R.check('C4 配置锁：弹幕 low/std = 40/60', RQ.low.projectiles === 40 && RQ.std.projectiles === 60);
const dLow = RQ.detect({ dpr: 1, width: 800, cores: 8 }), dStd = RQ.detect({ dpr: 2, width: 1920, cores: 8 });
R.check('C5 detect：低配机→low / 高配机→std', dLow === 'low' && dStd === 'std', dLow + '/' + dStd);

// C6-C9 静态 draw call 预算（L10 最坏层，R2_SPEC §4.2：静态 ≤40、普通网格 ≤20、障碍零普通网格）
NB.Game.level = 10;
W.generate(10);
W.buildThree(NB.Renderer.scene);
NB.Entities.clear();
NB.Enemies.clear();
let meshTotal = 0, plainMesh = 0, instTiles = 0;
for (const o of NB.Renderer.scene.children) {
  if (!o.isMesh) continue;
  meshTotal++;
  if (!o.isInstancedMesh) plainMesh++;
  if (o.isInstancedMesh && o.userData && o.userData.tile) instTiles++;
}
R.check('C6 L10 静态 draw call 估算（scene isMesh 总数）≤ 40', meshTotal <= 40, 'total=' + meshTotal);
R.check('C7 普通 Mesh（非 Instanced）≤ 20', plainMesh <= 20, 'plain=' + plainMesh);
const plainTile = NB.Renderer.scene.children.some(o => o.isMesh && !o.isInstancedMesh && o.userData && o.userData.tile);
R.check('C8 障碍零普通网格：无 isMesh && !isInstancedMesh && userData.tile', !plainTile);
const tileCount = W.grid.reduce((n, row) => n + row.filter(v => v >= 6).length, 0);
R.check('C9 障碍 InstancedMesh 数量 ≤ 8（网格含障碍时 > 0）', instTiles <= 8 && (tileCount === 0 || instTiles > 0),
  'instTiles=' + instTiles + ' gridTiles=' + tileCount);

// C10/C11 粒子预算分档与 spawn 上限
NB.Settings.quality = 'std';
NB.Entities.Particles.dispose(); NB.Entities.Particles.init();
const budgetStd = NB.Entities.Particles.budget;
NB.Settings.quality = 'low';
NB.Entities.Particles.dispose(); NB.Entities.Particles.init();
const budgetLow = NB.Entities.Particles.budget;
R.check('C10 粒子预算分档：std=900 / low=450', budgetStd === 900 && budgetLow === 450, 'std=' + budgetStd + ' low=' + budgetLow);
NB.Entities.Particles.clear();
for (let i = 0; i < 600; i++) NB.Entities.Particles.spawn(0, 0, 0, 0xff00ff, 1);
R.check('C11 低配连发 600 粒 → 活跃粒子数 ≤ 450（上限受控）', NB.Entities.Particles._count <= 450,
  'count=' + NB.Entities.Particles._count);

// C12/C13 尘埃与星空点数分档
NB.Settings.quality = 'low';
NB.Renderer._buildDust();
const dustLow = NB.Renderer._dust.geometry.attributes.position.count;
const skyLow = NB.Renderer._skyGeom().attributes.position.count;
NB.Settings.quality = 'std';
NB.Renderer._buildDust();
const dustStd = NB.Renderer._dust.geometry.attributes.position.count;
const skyStd = NB.Renderer._skyGeom().attributes.position.count;
R.check('C12 尘埃点数：low=300 / std=600', dustLow === 300 && dustStd === 600, 'low=' + dustLow + ' std=' + dustStd);
R.check('C13 星空点数：low=250 / std=500', skyLow === 250 && skyStd === 500, 'low=' + skyLow + ' std=' + skyStd);

// C14/C15 弹幕峰值保护（新弹恒出现，只压总量）
NB.Settings.quality = 'low';
NB.Entities.Projectiles.clear();
for (let i = 0; i < 50; i++) NB.Entities.Projectiles.spawn(i, 0, 0, 1, 0, 0, 0xff0000, 10);
R.check('C14a low 档连发 50 发 → list ≤ 40', NB.Entities.Projectiles.list.length <= 40,
  'len=' + NB.Entities.Projectiles.list.length);
R.check('C14b 最新一发（x=49）在列、最早一发（x=0）已被移除',
  NB.Entities.Projectiles.list.some(p => p.x === 49) && !NB.Entities.Projectiles.list.some(p => p.x === 0));
NB.Settings.quality = 'std';
NB.Entities.Projectiles.clear();
for (let i = 0; i < 70; i++) NB.Entities.Projectiles.spawn(i, 0, 0, 1, 0, 0, 0xff0000, 10);
R.check('C15 std 档连发 70 发 → list ≤ 60（新弹恒出现）',
  NB.Entities.Projectiles.list.length <= 60 && NB.Entities.Projectiles.list.some(p => p.x === 69),
  'len=' + NB.Entities.Projectiles.list.length);
NB.Entities.Projectiles.clear();
NB.Settings.quality = 'std';

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
