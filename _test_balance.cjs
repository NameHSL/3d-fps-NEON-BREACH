/* ============================================================
   _test_balance.cjs — R2 验收测试 E：数值基线锁 + 遗留（R2_SPEC §6.3 / §7.1）
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   断言（§6.3 共 10 条，本文件 11 条：E10 合并 6 项 perk）：
     E1-E4  武器基线（pistol/shotgun/smg/arc 伤害·射速·散布·弹丸）
     E5     解锁基线 smg=3 / arc=5
     E6-E7  难度系数基线 + hpScale(10) ∈ [2.38, 2.40]
     E8-E9  Boss base 数值 + spawnBoss(5/10).hp = 1600/3200
     E10    Perks 叠加上限与系数（might/rapid/precision/bulwark/regen/vampire）
     E11    遗留：CFG.ENEMIES.boss.subtype === 'titan'（§7.1）
   退出码：全部通过 0，否则 1。
   说明：仅改测试侧；未修改任何 src/* 与 index.html。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const E = NB.Enemies;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

R.section('R2-E 数值基线锁 + 遗留');
const WPN = NB.CFG.WEAPONS;
R.check('E1 手枪基线 {28, 0.26, 0.012, pellets:1}',
  WPN[0].dmg === 28 && WPN[0].fireRate === 0.26 && WPN[0].spread === 0.012 && WPN[0].pellets === 1);
R.check('E2 霰枪基线 {16, 0.72, 0.14, pellets:8}',
  WPN[1].dmg === 16 && WPN[1].fireRate === 0.72 && WPN[1].spread === 0.14 && WPN[1].pellets === 8);
R.check('E3 SMG 基线 {13, 0.07, 0.05, pellets:1}',
  WPN[2].dmg === 13 && WPN[2].fireRate === 0.07 && WPN[2].spread === 0.05 && WPN[2].pellets === 1);
R.check('E4 电弧枪基线 {38, 0.5, 0.02, pellets:1, pierce:2}',
  WPN[3].dmg === 38 && WPN[3].fireRate === 0.5 && WPN[3].spread === 0.02 && WPN[3].pellets === 1 && WPN[3].pierce === 2);
R.check('E5 解锁基线 smg=3 / arc=5', WPN[2].unlockLevel === 3 && WPN[3].unlockLevel === 5);
const D = NB.CFG.DIFFICULTY;
R.check('E6 难度系数基线 {hpBase .10, hpQuad .006, dmgBase .045, countCap 22, eliteCap .32}',
  D.hpBase === 0.10 && D.hpQuad === 0.006 && D.dmgBase === 0.045 && D.countCap === 22 && D.eliteCap === 0.32,
  JSON.stringify([D.hpBase, D.hpQuad, D.dmgBase, D.countCap, D.eliteCap]));
const hs10 = E.hpScale(10);
R.check('E7 hpScale(10) ∈ [2.38, 2.40]', hs10 >= 2.38 && hs10 <= 2.40, 'hpScale(10)=' + hs10);
const BB = NB.CFG.BOSS.base;
R.check('E8 Boss base {hp:1600, dmg:20, projSpeed:6, score:2500}',
  BB.hp === 1600 && BB.dmg === 20 && BB.projSpeed === 6 && BB.score === 2500);
E.clear();
const b5 = E.spawnBoss(5), b10 = E.spawnBoss(10);
R.check('E9 spawnBoss(5).hp===1600 / spawnBoss(10).hp===3200', b5.hp === 1600 && b10.hp === 3200,
  'hp5=' + b5.hp + ' hp10=' + b10.hp);
E.clear();
const pd = id => NB.Perks.defs.find(x => x.id === id);
R.check('E10 Perks 叠加上限与系数（might/rapid/precision/bulwark/regen/vampire）',
  pd('might').max === 5 && pd('might').apply.toString().indexOf('1.15') >= 0 &&
  pd('rapid').max === 4 && pd('rapid').apply.toString().indexOf('0.85') >= 0 &&
  pd('precision').max === 5 && pd('precision').apply.toString().indexOf('0.08') >= 0 &&
  pd('bulwark').max === 3 &&
  pd('regen').max === 3 && pd('regen').apply.toString().indexOf('1.5') >= 0 &&
  pd('vampire').max === 3 && pd('vampire').apply.toString().indexOf('5') >= 0);
R.check('E11 遗留：CFG.ENEMIES.boss.subtype === \'titan\'', NB.CFG.ENEMIES.boss.subtype === 'titan',
  'subtype=' + NB.CFG.ENEMIES.boss.subtype);

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
