/* ============================================================
   _test_regression.cjs — 测试门槛 DESIGN §6：#7 全模块回归
   ------------------------------------------------------------
   断言：
     a) 13 个模块 VM 加载无异常
     b) World.generate(1..10) 全部连通（_reachable BFS）
     c) 出生舱完整（3x2 房间 + 2 宽门口 + 上/左封闭）
     d) 玩家 spawnPoint 不在墙内
     e) 若 CFG.WEAPONS.length===4 则 HUD slots 生成 4 格（stub DOM 下查 innerHTML）
   退出码：全部通过 0，否则 1。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const W = NB.World;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

R.section('#7 全模块回归');

/* ---------- a) 13 个模块 VM 加载 ---------- */
const bad = h.loadResults.filter(r => !r.ok);
R.check('#7a 13 个模块 VM 加载无异常', bad.length === 0,
  bad.length ? bad.map(b => b.file + ': ' + (b.error && b.error.message)).join('; ') : '共加载 ' + h.loadResults.length + ' 个模块');

/* ---------- b/c/d) 迷宫生成 1..10 层 ---------- */
const connFail = [], chamberFail = [], spawnFail = [];
for (let lv = 1; lv <= 10; lv++) {
  W.generate(lv);
  const g = W.grid, w = W.gridW, hh = W.gridH;
  // b) 连通性：从出生舱 (1,1) 出发 BFS 可达所有开格
  if (!W._reachable(g, 1, 1, w, hh)) connFail.push(lv);
  // c) 出生舱完整：3x2 房间 + 右侧 2 宽门口 + 上/左侧封闭
  let okCh = true;
  for (let y = 1; y <= 2; y++) for (let x = 1; x <= 3; x++) if (g[y][x] !== 0) okCh = false;
  if (g[1][4] !== 0 || g[2][4] !== 0) okCh = false;
  for (let x = 1; x <= 4; x++) if (g[0][x] === 0) okCh = false;   // 上沿封闭
  for (let y = 1; y <= 3; y++) if (g[y][0] === 0) okCh = false;   // 左沿封闭
  if (!okCh) chamberFail.push(lv);
  // d) spawnPoint 不在墙内
  const sp = W.spawnPoint();
  if (W.worldBlocked(sp.x, sp.z)) spawnFail.push(lv);
}
R.check('#7b World.generate(1..10) 全部连通', connFail.length === 0,
  connFail.length ? '断连层: ' + connFail.join(',') : '1..10 层全部连通');
R.check('#7c 出生舱完整（3x2 房间 + 门口 + 封闭）', chamberFail.length === 0,
  chamberFail.length ? '异常层: ' + chamberFail.join(',') : '1..10 层全部完整');
R.check('#7d 玩家 spawnPoint 不在墙内', spawnFail.length === 0,
  spawnFail.length ? '异常层: ' + spawnFail.join(',') : '1..10 层全部合法');

/* ---------- e) 第 4 把武器 → HUD slots 4 格 ---------- */
if (NB.CFG.WEAPONS.length === 4) {
  const slotsEl = h.elCache['slots'];
  const html = slotsEl ? String(slotsEl.innerHTML) : '';
  const n = (html.match(/data-i=/g) || []).length;
  R.check('#7e CFG.WEAPONS.length===4 且 HUD slots 生成 4 格', n === 4,
    'weapons=' + NB.CFG.WEAPONS.length + ' slots=' + n + ' keys=' + NB.CFG.WEAPONS.map(w => w.key).join(','));
} else {
  R.check('#7e CFG.WEAPONS.length===4', false, '当前 length=' + NB.CFG.WEAPONS.length);
}

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
