/* ============================================================
   _test_colorblind.cjs — R2 验收测试 D：P1-12 色盲模式（R2_SPEC §5.4）
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   断言（§5.4 共 8 条，本文件 13 条）：
     D1  Settings.DEFAULTS.palette === 0 且设置 UI 行已建（_els.palette）
     D2  map(x, 0) 恒等（正常模式零变化）
     D3-D6  红绿模式关键对：mech 红→琥珀 / stalker 绿→青蓝 /
             红绿可区分不塌缩 / 青色保持不变（青绿不塌缩）
     D7-D9  蓝黄模式关键对：世界青→紫 / 黄→橙 / 两色不等
     D10    apply(1) 改写敌人/武器/Boss 色，apply(0) 幂等还原
     D11    apply(1) 后 World.palette 首色被映射且 theme.palette 本体未变
     D12    Palette.css(0x0f6,1) 为合法 #rrggbb 且 ≠ #0f6
     D13    palette 持久化：save → load 后仍为 1（nb_settings 通道）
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

// 前置：generate 一层以建立 World.theme（D11 断言 world 色板映射依赖 theme.palette 存在）
W.generate(1);

R.section('R2-D 色盲模式（P1-12）');
const Pal = NB.Palette;
R.check('D1 Settings.DEFAULTS.palette === 0 且设置 UI 行已建（_els.palette）',
  NB.Settings.DEFAULTS.palette === 0 && !!(NB.Settings._els && NB.Settings._els.palette));
R.check('D2 map(x, 0) 恒等（正常模式零变化）', Pal.map(0xff0066, 0) === 0xff0066 && Pal.map(0x00e6ff, 0) === 0x00e6ff);
R.check('D3 红绿关键对：mech 红 → 琥珀 0xff6a00', Pal.map(0xff0066, 1) === 0xff6a00, 'got=0x' + Pal.map(0xff0066, 1).toString(16));
R.check('D4 红绿关键对：stalker 绿 → 青蓝 0x00bfff', Pal.map(0x00ff66, 1) === 0x00bfff, 'got=0x' + Pal.map(0x00ff66, 1).toString(16));
R.check('D5 红/绿映射后仍可区分（不塌缩同色）', Pal.map(0xff0066, 1) !== Pal.map(0x00ff66, 1));
R.check('D6 青色在红绿模式下保持不变（青/绿不塌缩）', Pal.map(0x00ffff, 1) === 0x00ffff);
R.check('D7 蓝黄关键对：世界青 → 紫 0xbf00ff', Pal.map(0x00e6ff, 2) === 0xbf00ff, 'got=0x' + Pal.map(0x00e6ff, 2).toString(16));
R.check('D8 蓝黄关键对：黄 → 橙 0xff4000', Pal.map(0xffe600, 2) === 0xff4000, 'got=0x' + Pal.map(0xffe600, 2).toString(16));
R.check('D9 蓝黄两色映射后不等', Pal.map(0x00e6ff, 2) !== Pal.map(0xffe600, 2));

// D10 apply(1) 改写 CFG / apply(0) 幂等还原
// 注：R2_SPEC §5.4 #5 示例「WEAPONS[2] 被映射」与 §5.2 算法不符（smg 品红 312° 不在红绿位移区间）；
// 实际被映射的是绿色系 WEAPONS[3]（arc 0x66ff33 → 0x33ccff），此处按算法断言 arc。
const origMech = NB.CFG.ENEMIES.mech.color, origStalker = NB.CFG.ENEMIES.stalker.color;
const origArc = NB.CFG.WEAPONS[3].color, origTitan = NB.CFG.BOSS.types[0].color;
Pal.apply(1);
const okMap = NB.CFG.ENEMIES.mech.color === 0xff6a00 && NB.CFG.ENEMIES.stalker.color === 0x00bfff &&
  NB.CFG.WEAPONS[3].color === Pal.map(origArc, 1) && NB.CFG.WEAPONS[3].color !== origArc &&
  NB.CFG.BOSS.types[0].color === Pal.map(origTitan, 1);
Pal.apply(0);
const okRestore = NB.CFG.ENEMIES.mech.color === origMech && NB.CFG.ENEMIES.stalker.color === origStalker &&
  NB.CFG.WEAPONS[3].color === origArc && NB.CFG.BOSS.types[0].color === origTitan;
R.check('D10 apply(1) 改写敌人/武器/ Boss 色，apply(0) 幂等还原', okMap && okRestore,
  'arc 0x' + origArc.toString(16) + ' → 0x' + Pal.map(origArc, 1).toString(16));

// D11 世界色板映射且不污染 theme.palette 本体（R2_SPEC §5.4 #6）
const themePal0 = NB.World.theme.palette[0];
Pal.apply(1);
const wpMapped = NB.World.palette[0];
const themeUntouched = NB.World.theme.palette[0] === themePal0;
Pal.apply(0);
R.check('D11 apply(1) 后 World.palette 首色被映射且 theme.palette 本体未变',
  wpMapped === Pal.map(themePal0, 1) && themeUntouched && NB.World.palette[0] === themePal0,
  'theme0=0x' + themePal0.toString(16) + ' wp=0x' + wpMapped.toString(16));

// D12 css 映射返回合法 #rrggbb 且 ≠ 原 '#0f6'
const cssStr = Pal.css(0x0f6, 1);
R.check('D12 Palette.css(0x0f6,1) 为合法 #rrggbb 且 ≠ #0f6', /^#[0-9a-f]{6}$/.test(cssStr) && cssStr !== '#0f6', 'got=' + cssStr);

// D13 持久化通道（nb_settings localStorage）
NB.Settings.values.palette = 1;
NB.Settings.save();
NB.Settings.load();
R.check('D13 palette 持久化：save → load 后仍为 1', NB.Settings.values.palette === 1, 'val=' + NB.Settings.values.palette);
NB.Settings.values.palette = 0;
NB.Settings.save();

/* ================= 汇总 ================= */
const ok = R.summary();
process.exit(ok ? 0 : 1);
