/* ============================================================
   _test_boss.cjs — 测试门槛 DESIGN §6：#3 Boss 契约 + #6 胜利条件
   ------------------------------------------------------------
   #3  Boss 契约：spawnBoss(5) 返回 {type:'boss', hp>0, phase:1}；
       damage 至 0 → onBossDefeated 被调（stub NB.Game）；
       HUD.showBossBar/hideBossBar 在 HUD stub 下可调用无异常。
   #6  胜利条件：模拟击杀最终 Boss（level=10）→ Game.state==='victory'；
       HUD.showVictory 可调用；localStorage nb_highscore 写入。
   退出码：全部通过 0，否则 1。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const E = NB.Enemies;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

/* ================= #3 Boss 契约 ================= */
R.section('#3 Boss 契约（spawnBoss / damage→0 / HUD stub）');
const origGame = NB.Game, origHUD = NB.HUD;
const bossCalls = [];
NB.Game = { onBossDefeated: (e) => bossCalls.push(e) };      // stub NB.Game（契约 §5.1）
const hudCalls = [];
NB.HUD = {                                                    // HUD stub
  showBossBar: (...a) => { hudCalls.push(['show', a[0], a[1], a[2]]); },
  hideBossBar: () => { hudCalls.push(['hide']); },
};
const boss = E.spawnBoss(5);
R.check('#3a spawnBoss(5) 返回实体且 type===\'boss\'', !!(boss && boss.type === 'boss'), boss ? 'type=' + boss.type : '返回 null');
R.check('#3b hp>0 且 phase===1', !!(boss && boss.hp > 0 && boss.phase === 1),
  boss ? ('hp=' + boss.hp + ' maxHp=' + boss.maxHp + ' phase=' + boss.phase) : 'null');
R.check('#3c spawnBoss 调用 HUD.showBossBar（stub 下无异常）', hudCalls.some(c => c[0] === 'show'),
  JSON.stringify(hudCalls));
E.damage(boss, 999999);   // damage 至 0
R.check('#3d damage 至 0 → onBossDefeated 被调（stub NB.Game）', bossCalls.length === 1,
  'calls=' + bossCalls.length + (bossCalls.length ? '（subtype=' + bossCalls[0].subtype + '）' : ''));
R.check('#3e 击杀后 HUD.hideBossBar 被调', hudCalls.some(c => c[0] === 'hide'),
  JSON.stringify(hudCalls));
NB.Game = origGame; NB.HUD = origHUD;

/* ================= #3f/#3g Boss 音效接线（R2_SPEC §7.2 防回归） ================= */
R.section('#3f/#3g Boss 音效接线（bossIntro / bossPhase stub 计数）');
const origSfx = NB.Audio.sfx;
const sfxCalls = { bossIntro: 0, bossPhase: 0 };
NB.Audio.sfx = Object.assign({}, origSfx, {
  bossIntro: () => { sfxCalls.bossIntro++; },
  bossPhase: () => { sfxCalls.bossPhase++; },
});
const bossSfx = E.spawnBoss(5);
R.check('#3f spawnBoss 调用 sfx.bossIntro（stub 计数 1）', sfxCalls.bossIntro === 1, 'calls=' + sfxCalls.bossIntro);
E.damage(bossSfx, Math.round(bossSfx.maxHp * 0.5));   // 半血 → 过 66% 转阶段阈值
E.update(0.05);                                       // 驱动 _updateBoss 转阶段
R.check('#3g 转阶段调用 sfx.bossPhase（stub 计数 ≥1）', sfxCalls.bossPhase >= 1, 'calls=' + sfxCalls.bossPhase);
NB.Audio.sfx = origSfx;

/* ================= #6 胜利条件 ================= */
R.section('#6 胜利条件（击杀最终 Boss → victory + 最高分）');
NB.Game.startGame();
NB.Game.level = NB.CFG.BOSS.finalLayer;   // 模拟到达第 10 层（最终 Boss 层）
E.clear();                                // 清掉 startGame 生成的杂兵

let victoryShown = 0, victoryArgs = null;
const origShowVictory = NB.HUD.showVictory;
NB.HUD.showVictory = function (...a) { victoryShown++; victoryArgs = a; return origShowVictory.apply(NB.HUD, a); };

const finalBoss = E.spawnBoss(NB.CFG.BOSS.finalLayer);
R.check('#6a 第 10 层 spawnBoss 为蜂巢母体（hive）', !!finalBoss && finalBoss.subtype === 'hive',
  finalBoss ? 'subtype=' + finalBoss.subtype + ' hp=' + finalBoss.hp : 'null');
E.damage(finalBoss, 99999999);            // 模拟击杀最终 Boss
R.check('#6b 击杀最终 Boss → Game.state===\'victory\'', NB.Game.state === 'victory',
  'state=' + NB.Game.state);
R.check('#6c HUD.showVictory 被调用且可执行无异常', victoryShown === 1, 'calls=' + victoryShown);
const hs = h.storage._calls.filter(c => c[0] === 'nb_highscore');
R.check('#6d localStorage nb_highscore 已写入', hs.length >= 1 && Number(hs[hs.length - 1][1]) > 0,
  JSON.stringify(hs));
NB.HUD.showVictory = origShowVictory;

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
