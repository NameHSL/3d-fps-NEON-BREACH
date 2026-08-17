/* ============================================================
   _test_feel.cjs — R2 验收测试 B：P1-10 手感微调（R2_SPEC §3.4）
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   断言（§3.4 共 6 条，本文件 7 条：B4 拆 a/b 两断言）：
     B1  跳跃缓冲：空中按跳（缓冲 0.1s）→ 落地瞬间仍起跳（vy>0）
     B2  缓冲过期：窗口耗尽后落地不再起跳（vy===0）
     B3  冲刺冷却：松开 Shift 后 _sprintCd === 0.25
     B4a 冷却期内位移 ≈ 4.6×0.016（无 sprintMul）
     B4b 冷却结束位移 ≈ 4.6×1.65×0.016（冲刺生效）
     B5  装弹完成瞬间 ws.cd 重置为 0（且弹药已补）
     B6  死亡瞬间 tryShoot 被拦截（弹药/开火计数不变）
   退出码：全部通过 0，否则 1。
   说明：仅改测试侧；未修改任何 src/* 与 index.html。
   ============================================================ */
'use strict';
const { createHarness, makeRunner, dispatch } = require('./_test_harness.cjs');

const h = createHarness();
const NB = h.NB;
const P = NB.Player, W = NB.World;
const R = makeRunner();

if (h.gameInitError) { console.error('Game.init 失败:', h.gameInitError.message); process.exit(1); }

// 前置：startGame 初始化 stats（B6 断言 shotsFired 计数）与 weaponState（B5 改弹匣状态）；
// 与 _realtest.cjs 一致的适配：解锁到 L10 后置 paused，屏蔽 onAllCleared 流程干扰。
NB.Game.startGame();
NB.Game.level = 10;
NB.Game.state = 'paused';

// 开放 5x5 地图（中心 3x3 开阔），隔离移动/碰撞干扰
W.gridW = 5; W.gridH = 5;
W.grid = [[1, 1, 1, 1, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 0, 0, 0, 1], [1, 1, 1, 1, 1]];
P.x = 5; P.z = 5; P.yaw = 0; P.pitch = 0; P.eyeY = 1.55; P.hp = 999; P.alive = true;
P.vy = 0; P.jumpOff = 0; P.onGround = true;
P._jumpBuffer = 0; P._sprintCd = 0; P._wasSprint = false;

R.section('R2-B 手感微调（P1-10）');

// B1 跳跃缓冲：空中按跳（缓冲 0.1s）→ 落地瞬间仍起跳
P._jumpBuffer = 0.1; P.onGround = false;
P.jumpOff = 0; P.vy = 0; P.onGround = true;   // 模拟落地
P.update(0.016);
R.check('B1 跳跃缓冲：落地前 0.1s 按跳 → 落地仍起跳（vy>0）', P.vy > 0, 'vy=' + P.vy.toFixed(3));

// B2 缓冲过期：窗口耗尽后落地不跳
P._jumpBuffer = 0.01; P.onGround = false;
P.jumpOff = 0; P.vy = 0;
P.update(0.02);                                // 窗口耗尽（0.01-0.02→0）且落地（jumpOff<=0）
P.update(0.016);
R.check('B2 缓冲过期：落地后不再起跳（vy===0）', P.vy === 0, 'vy=' + P.vy);

// B3 冲刺冷却：松开 Shift 后置 0.25s
P._sprintCd = 0; P._wasSprint = true;
P.update(0.016);
R.check('B3 松开 Shift 后 _sprintCd === 0.25', Math.abs(P._sprintCd - 0.25) < 1e-9, 'cd=' + P._sprintCd);

// B4 冷却期内不加速 / 冷却结束恢复冲刺（按住 Shift+W）
dispatch(h.win, 'keydown', { code: 'ShiftLeft' });
dispatch(h.win, 'keydown', { code: 'KeyW' });
P.x = 5; P.z = 5; P.yaw = 0; P._sprintCd = 0.2;
const bx0 = P.x, bz0 = P.z;
P.update(0.016);
const d1 = Math.hypot(P.x - bx0, P.z - bz0);
P._sprintCd = 0;
const bx1 = P.x, bz1 = P.z;
P.update(0.016);
const d2 = Math.hypot(P.x - bx1, P.z - bz1);
R.check('B4a 冷却期内位移 ≈ 4.6×0.016（无 sprintMul）', Math.abs(d1 - 4.6 * 0.016) < 0.005, 'd=' + d1.toFixed(4));
R.check('B4b 冷却结束位移 ≈ 4.6×1.65×0.016（冲刺生效）', Math.abs(d2 - 4.6 * 1.65 * 0.016) < 0.008, 'd=' + d2.toFixed(4));
dispatch(h.win, 'keyup', { code: 'ShiftLeft' });
dispatch(h.win, 'keyup', { code: 'KeyW' });

// B5 装弹完成瞬间重置武器 cd（霰枪+快速装填场景：reload 短于 cd 不再被拖尾）
const ws0 = P.weaponState[0];
ws0.ammo = 0; ws0.reserve = 10; ws0.reload = 0.01; ws0.cd = 0.5;
P.update(0.02);
R.check('B5 装弹完成瞬间 ws.cd 重置为 0（且弹药已补）', ws0.ammo > 0 && ws0.cd === 0, 'ammo=' + ws0.ammo + ' cd=' + ws0.cd);

// B6 死亡瞬间拦截射击（tryShoot 首行 !alive 守卫）
P.weaponIdx = 0;
const wsB = P.weaponState[0];
wsB.ammo = 5; wsB.cd = 0; wsB.reload = 0;
P.alive = false;
const ammoBefore = wsB.ammo, shotsBefore = NB.Game.stats.shotsFired;
P.tryShoot();
R.check('B6 死亡后 tryShoot 被拦截（弹药/开火计数不变）', wsB.ammo === ammoBefore && NB.Game.stats.shotsFired === shotsBefore,
  'ammo=' + wsB.ammo + ' shots=' + NB.Game.stats.shotsFired);
P.alive = true;

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
