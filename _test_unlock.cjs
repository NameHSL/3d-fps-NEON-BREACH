/* ============================================================
   _test_unlock.cjs — R2 验收测试 A：P1-9 武器层数解锁（R2_SPEC §2.5）
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   断言（§2.5 共 9+ 条，本文件 13 条）：
     A1-A3  CFG.unlockLevel 数值（smg=3 / arc=5 / 手枪霰枪无）
     A4     startGame 后 L1：smg/arc 均未解锁
     A5-A6  L1 下 switchTo(2) 被拒（false + weaponIdx 不变）+ toast 提示含「3」
     A7-A9  L3 smg 解锁 / L4 arc 未解锁 / L5 arc 解锁且切换成功
     A10    手枪恒可用
     A11-A12 _loadLevel 解锁 toast（层 3 触发；菜单态 L1 不触发）
     A13    toMenu() 主菜单文案含「电弧枪」「3 层解锁」「1 / 2 / 3 / 4」
   退出码：全部通过 0，否则 1。
   说明：仅改测试侧；未修改任何 src/* 与 index.html。
   ============================================================ */
'use strict';
const { createHarness, makeRunner } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const P = NB.Player;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

R.section('R2-A 武器层数解锁（P1-9）');
const WPN = NB.CFG.WEAPONS;
R.check('A1 CFG.WEAPONS[2](smg).unlockLevel === 3', WPN[2].unlockLevel === 3, 'actual=' + WPN[2].unlockLevel);
R.check('A2 CFG.WEAPONS[3](arc).unlockLevel === 5', WPN[3].unlockLevel === 5, 'actual=' + WPN[3].unlockLevel);
R.check('A3 手枪/霰枪不设 unlockLevel（L1 即用）', !('unlockLevel' in WPN[0]) && !('unlockLevel' in WPN[1]));

NB.Game.startGame();
R.check('A4 开局 L1：smg/arc 均未解锁', NB.Game.level === 1 && P.isUnlocked(2) === false && P.isUnlocked(3) === false, 'level=' + NB.Game.level);

const toastCalls = [];
const origToast = NB.HUD.toast;
NB.HUD.toast = function (...a) { toastCalls.push(a); };
P.weaponIdx = 0;
const rej = P.switchTo(2);
R.check('A5 L1 下 switchTo(2) 被拒（返回 false 且 weaponIdx 不变）', rej === false && P.weaponIdx === 0, 'ret=' + rej + ' idx=' + P.weaponIdx);
R.check('A6 拒绝时 HUD.toast 提示含解锁层「3」', toastCalls.some(a => String(a[0]).indexOf('3') >= 0), JSON.stringify(toastCalls));

toastCalls.length = 0;
NB.Game.level = 3;
R.check('A7 L3：smg 解锁且 switchTo(2) 成功', P.isUnlocked(2) === true && P.switchTo(2) === true && P.weaponIdx === 2, 'idx=' + P.weaponIdx);
NB.Game.level = 4;
R.check('A8 L4：arc 仍未解锁', P.isUnlocked(3) === false);
NB.Game.level = 5;
R.check('A9 L5：arc 解锁且 switchTo(3) 成功', P.isUnlocked(3) === true && P.switchTo(3) === true && P.weaponIdx === 3, 'idx=' + P.weaponIdx);
R.check('A10 手枪恒可用 isUnlocked(0) === true', P.isUnlocked(0) === true);

// A11 _loadLevel 解锁 toast（层 3 → 「🔓 等离子速射 已解锁」）
toastCalls.length = 0;
NB.Game.level = 3;
NB.Game._loadLevel(true);
const unlockT = toastCalls.filter(a => String(a[0]).indexOf('🔓') >= 0).map(a => String(a[0]));
R.check('A11 层 3 _loadLevel 触发「🔓 等离子速射 已解锁」', unlockT.some(t => t.indexOf('等离子速射') >= 0), JSON.stringify(unlockT));

// A12 菜单态（state=menu, level=1）无解锁 toast
toastCalls.length = 0;
NB.Game.state = 'menu'; NB.Game.level = 1;
NB.Game._loadLevel(true);
const unlockT2 = toastCalls.filter(a => String(a[0]).indexOf('🔓') >= 0);
R.check('A12 菜单态 L1 无解锁 toast', unlockT2.length === 0, 'calls=' + unlockT2.length);
NB.HUD.toast = origToast;

// A13 toMenu() 还原主菜单文案（R2_SPEC §2.5 #9：overlay.innerHTML 含「电弧枪」与「3 层解锁」）
// harness 的 getElementById 桩恒返回 truthy proxy → toMenu 的 `!startBtn` 分支不触发；
// 适配：临时让 startBtn 返回 null，走真实 MENU_HTML 还原路径。
const origGEBI = h.doc.getElementById;
h.doc.getElementById = function (id) {
  if (id === 'startBtn') return null;
  return origGEBI(id);
};
let menuOk = false, menuHtml = '';
try {
  NB.Game.toMenu();
  const ov = h.doc.getElementById('overlay');
  menuHtml = String((ov && ov.innerHTML) || '');
  menuOk = menuHtml.indexOf('电弧枪') >= 0 && menuHtml.indexOf('3 层解锁') >= 0 && menuHtml.indexOf('1 / 2 / 3 / 4') >= 0;
} finally {
  h.doc.getElementById = origGEBI;
}
R.check('A13 toMenu() 后 overlay 含主菜单文案（电弧枪 / 3 层解锁 / 1-4 键）', menuOk, menuHtml.slice(0, 90) + '…');

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
