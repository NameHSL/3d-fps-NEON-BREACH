/* ============================================================
   _test_drone.cjs — 测试门槛 DESIGN §6：#4 自爆蜂群（drone）
   ------------------------------------------------------------
   断言：spawn('drone') 后 update 逼近 → 触发自爆：
     a) alive===false
     b) 玩家受伤（P.hp 下降）
     c) 不再出现在活跃列表（hitMeshes / alive 过滤）
     d) 从 Enemies.list 移除（契约 §5.2 / §6 #4 字面要求）
     e) 引信倒计时结束自爆（QA 问题 1 回归：不依赖贴脸）
     f) 爆炸边缘伤害 ≥ 1（QA 观察项：Math.max(1,…) 保底）
   退出码：全部通过 0，否则 1。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const E = NB.Enemies, P = NB.Player, W = NB.World;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

NB.Game.startGame();
// 开放 5x5 地图
W.gridW = 5; W.gridH = 5;
W.grid = [[1, 1, 1, 1, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 1, 1, 1, 1]];
P.x = 5; P.z = 5; P.yaw = 0; P.pitch = 0; P.eyeY = 1.55;
P.hp = 100; P.hurtT = 0; P.alive = true;
P.update(0.016);
E.clear();
// 自爆后 kill() 会触发 onAllCleared（killed>=total），本测试不关心，记录即可
let cleared = 0;
const origOnAllCleared = NB.Game.onAllCleared;
NB.Game.onAllCleared = () => { cleared++; };

const hpBefore = P.hp;
// cell (2,1) → world (5,3)：距玩家 2.0（fuseRange=2.2 / blastRadius=1.8）
// 前几帧 drone 冲刺逼近 → 进入引信 → 贴脸自爆（dt=0.05，爆炸瞬间距离约 1.762 → 伤害=1）
const drone = E.spawn('drone', 2, 1);
for (let i = 0; i < 120 && drone.alive; i++) E.update(0.05);

R.section('#4 自爆蜂群（drone 逼近 → 自爆）');
R.check('#4a 自爆后 alive===false', !drone.alive, 'alive=' + drone.alive);
R.check('#4b 玩家受到伤害', P.hp < hpBefore, 'hp ' + hpBefore + ' → ' + P.hp);
const inActiveList = E.list.some(e => e === drone && e.alive);
R.check('#4c 从活跃列表移除（hitMeshes/alive 过滤）', !inActiveList && !E.hitMeshes().includes(drone.mesh),
  '活跃残留=' + inActiveList);
R.check('#4d 从 Enemies.list 移除（契约字面要求）', !E.list.includes(drone),
  E.list.includes(drone) ? 'list 仍含已死亡 drone（kill() 未 splice，靠 alive 标志过滤）' : '已移除');

NB.Game.onAllCleared = origOnAllCleared;

/* ================= QA 问题 1 / 观察项回归（修复代理新增） ================= */
R.section('#4e/#4f 引信倒计时结束自爆 + 爆炸边缘伤害保底');
// #4e 引信耗尽自爆：玩家在 blastRadius 外（d=2.0 ∈ (1.8, 2.2)）且引信已进行到最后一帧，
// 原实现 `fuseT>=0 && fuseT<=0` ≡ ===0 永不触发且穿 0 后重新武装 → 该用例在旧代码下必然 FAIL。
E.clear();
const d2 = E.spawn('drone', 2, 1);
d2.fuseT = 0.001;                 // 引信剩最后一帧（未贴脸，仅引信路径可触发）
E.update(0.05);                   // fuseT ≤ 0 → 自爆
R.check('#4e 引信倒计时结束自爆（不依赖贴脸）', !d2.alive && !E.list.includes(d2),
  'alive=' + d2.alive + (E.list.includes(d2) ? '（仍在 list）' : '（已从 list 移除）'));
// #4f 爆炸边缘伤害保底 1 点：d≈1.79 处 26×(1−d/1.8) 取整为 0 → Math.max(1,…) 保底
E.clear();
P.hurtT = 0;                      // 清掉 #4 首次爆炸的受伤无敌窗（hurtT>0.25 会吞伤害）
const hpF = P.hp;
const d3 = E.spawn('drone', 2, 1);
d3.x = P.x; d3.z = P.z + 1.79;    // 拉近到 blastRadius 边缘 (d≈1.79)
d3.fuseT = 0.001;
E.update(0.05);
R.check('#4f 爆炸边缘伤害 ≥ 1（Math.max 保底）', P.hp <= hpF - 1, 'hp ' + hpF + ' → ' + P.hp);

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
