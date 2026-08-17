/* ============================================================
   _realtest.cjs — 决定性测试：真实 Three.js + 真实游戏命中判定路径
   （无需 WebGL：射线检测不依赖 GPU）
   ------------------------------------------------------------
   测试门槛 DESIGN §6：
     #1 武器循环回归（修复：击杀后 respawn 换下一武器而非 break；
         每枪间推进冷却；results.smg 存在性断言）
     #2 命中盒回归（core/stalker/mech 各 spawn 一次，眼睛高度水平
         射线单发 pistol → 伤害 > 0）
   退出码：全部通过 0，否则 1。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const THREE = h.THREE;
const E = NB.Enemies, P = NB.Player, W = NB.World;
const R = makeRunner();

console.log('state:', NB.Game.state, '| THREE real:', typeof THREE.Scene === 'function');
if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }
if (NB.Game.state !== 'menu') { console.error('Game.init 未进入 menu 状态'); process.exit(1); }

NB.Game.startGame();
// R2 适配（R2_SPEC §9.1）：P1-9 后 SMG/电弧枪按层解锁（L3/L5），L1 下 switchTo(2/3) 会被拒绝，
// 武器循环回归无法跑满 4 把 → 解锁到 L10（覆盖全部 4 把武器），既有断言语义不变。
NB.Game.level = 10;
NB.Game.state = 'paused';   // 击杀可能触发 onAllCleared → levelclear 流程，本测试不关心，屏蔽之

// 开放 5x5 地图（中心 3x3 开阔）
W.gridW = 5; W.gridH = 5;
W.grid = [[1, 1, 1, 1, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 1, 1, 1, 1]];
P.x = 5; P.z = 5; P.yaw = 0; P.pitch = 0; P.eyeY = 1.55; P.hp = 99999; P.alive = true; P.hurtT = 0;
P.update(0.016);            // 同步相机（position/rotation）
NB.Renderer.render();       // 刷新 matrixWorld（射线方向依赖 camera.matrixWorld）
E.clear();

/* ================= #1 武器循环回归 ================= */
// 目标用 mech（85 HP）：手枪 3×28=84 打不死、SMG 3×13=39 打不死，
// 从而保证每把武器都真正开满 3 枪（修复 c：每枪间置 cd=0）。
console.log('\n== #1 武器循环回归（击杀后 respawn 换下一武器） ==');
let enemy = E.spawn('mech', 2, 1);   // cell (2,1) → world (5,3)，玩家面 -Z 前方 2 单位
const results = {}, shots = {};
for (let wi = 0; wi < NB.CFG.WEAPONS.length; wi++) {
  const w = NB.CFG.WEAPONS[wi];
  const ws = P.weaponState[wi];
  P.switchTo(wi);
  ws.ammo = 99; ws.reload = 0; ws.cd = 0;
  NB.Renderer.render();
  const hpBefore = enemy.hp;
  // 修复 c）：每枪之间置 ws.cd=0（等价于 P.update(dt) 推进冷却），确保真开 3 枪
  for (let s = 0; s < 3; s++) {
    ws.cd = 0; ws.reload = 0;
    P.tryShoot();
    if (!enemy.alive) break;   // 目标已死则停止该武器（避免对尸体结算）
  }
  results[w.key] = hpBefore - enemy.hp;
  shots[w.key] = 99 - ws.ammo; // 实际消耗弹药数 = 实际开火数
  // 修复 a)/b）：击杀后正确 respawn 到下一武器，而不是 break（原死代码分支已删除）
  if (!enemy.alive) enemy = E.spawn('mech', 2, 1);
}
console.log('damage dealt per weapon (3 shots):', JSON.stringify(results));
console.log('shots actually fired per weapon:', JSON.stringify(shots));
console.log('enemy hp after:', enemy.hp);

const errs = [];
for (const w of NB.CFG.WEAPONS) {
  // 修复 d）：results.smg 等存在性断言（undefined 即 FAIL，原实现被 undefined<=0 掩盖）
  if (!(w.key in results)) errs.push(w.key + ' 结果缺失（undefined）');
  else if (!(results[w.key] > 0)) errs.push(w.key + ' 无伤害（' + results[w.key] + '）');
  if (!(shots[w.key] > 0)) errs.push(w.key + ' 实际未开火');
}
// 手枪/SMG 打不死 mech，必须真实打出 3 枪（3 发弹药）
if (shots.pistol !== 3) errs.push('pistol 应开 3 枪，实际 ' + shots.pistol);
if (shots.smg !== 3) errs.push('smg 应开 3 枪，实际 ' + shots.smg);
R.check('#1 全部武器（' + NB.CFG.WEAPONS.length + ' 把，含 smg/arc）均造成真实伤害且冷却推进有效',
  errs.length === 0, errs.join('; ') || undefined);
console.log(errs.length ? 'FAIL: ' + errs.join(', ') : 'ALL WEAPONS DEAL REAL DAMAGE');

/* ================= #2 命中盒回归 ================= */
console.log('\n== #2 命中盒回归（眼睛高度水平射线 · 单发 pistol） ==');
for (const type of ['core', 'stalker', 'mech']) {
  E.clear();
  const t = E.spawn(type, 2, 1);          // cell (2,1) → world (5,3)
  P.switchTo(0);
  P.weaponState[0].ammo = 99; P.weaponState[0].reload = 0; P.weaponState[0].cd = 0;
  P.yaw = 0; P.pitch = 0; P.eyeY = 1.55;  // 眼睛高度 + 水平射线
  P.recoil = 0; P.hurtT = 0;              // 清零 #1 残留后坐力，确保射线严格水平（否则会扫过命中盒顶部而脱靶）
  P.update(0.016);
  NB.Renderer.render();
  const hp0 = t.hp;
  P.tryShoot();                            // 单发
  const dmg = hp0 - t.hp;
  R.check('#2 命中盒 ' + type + '：pistol 单发伤害 > 0', dmg > 0, 'hp ' + hp0 + ' → ' + t.hp + '（伤害 ' + dmg + '）');
}

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
