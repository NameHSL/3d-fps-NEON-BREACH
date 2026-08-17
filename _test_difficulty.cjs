/* ============================================================
   _test_difficulty.cjs — 测试门槛 DESIGN §6：#5 难度曲线（P0-5）
   ------------------------------------------------------------
   断言：
     a) 纯函数 hpScale：hpScale(1) < hpScale(5) < hpScale(10)
     b) spawnForLevel(10) 平均 hp > spawnForLevel(1)
   退出码：全部通过 0，否则 1。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const E = NB.Enemies, W = NB.World;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

/* ---------- a) hpScale 纯函数单调性 ---------- */
R.section('#5 难度曲线');
const s1 = E.hpScale(1), s5 = E.hpScale(5), s10 = E.hpScale(10);
R.check('#5a hpScale(1) < hpScale(5) < hpScale(10)', s1 < s5 && s5 < s10,
  'hpScale(1)=' + s1.toFixed(3) + ' < hpScale(5)=' + s5.toFixed(3) + ' < hpScale(10)=' + s10.toFixed(3));

/* ---------- b) spawnForLevel 平均 HP 随层上升 ---------- */
W.generate(1);
E.spawnForLevel(1);
const n1 = E.list.length;
const avg1 = n1 ? E.list.reduce((s, e) => s + e.hp, 0) / n1 : 0;

W.generate(10);
E.spawnForLevel(10);
const n10 = E.list.length;
const avg10 = n10 ? E.list.reduce((s, e) => s + e.hp, 0) / n10 : 0;

R.check('#5b spawnForLevel(10) 平均 hp > spawnForLevel(1)',
  n1 > 0 && n10 > 0 && avg10 > avg1,
  'L1: ' + n1 + ' 只 平均 hp=' + avg1.toFixed(1) + '；L10: ' + n10 + ' 只 平均 hp=' + avg10.toFixed(1));

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
