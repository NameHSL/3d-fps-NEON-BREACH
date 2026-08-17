/* ============================================================
   NEON BREACH 3D — nb.core.js
   Namespace bootstrap, global config, math/utility helpers.
   Pure (no THREE / DOM) so it is unit-testable in Node.
   ============================================================ */
(function (NB) {
  'use strict';

  const CFG = {
    CELL: 2.0,            // world units per maze cell
    WALL_H: 2.8,          // wall / ceiling height
    EYE_H: 1.55,          // camera eye height
    PLAYER: {
      radius: 0.32,
      speed: 4.6,
      sprintMul: 1.65,
      accel: 12,
      jumpV: 5.2,
      gravity: 14,
      maxHp: 100,
      mouseSens: 0.0022,
    },
    FOV: 76,
    FAR: 120,
    FOG_NEAR: 6,
    FOG_FAR: 26,
    FOG_COLOR: 0x0c0628,
    WEAPONS: [
      { name: '脉冲手枪', key: 'pistol', dmg: 28, fireRate: 0.26, spread: 0.012, pellets: 1, mag: 14, reserve: Infinity, auto: false, range: 22, color: 0x00ffff },
      { name: '散射霰枪', key: 'shotgun', dmg: 16, fireRate: 0.72, spread: 0.14, pellets: 8, mag: 6, reserve: 36, auto: false, range: 13, color: 0xffaa00 },
      { name: '等离子速射', key: 'smg', dmg: 13, fireRate: 0.07, spread: 0.05, pellets: 1, mag: 40, reserve: 240, auto: true, range: 18, color: 0xff00cc },
      { name: '电弧枪', key: 'arc', dmg: 38, fireRate: 0.5, spread: 0.02, pellets: 1, mag: 8, reserve: 48, auto: false, range: 22, color: 0x66ff33, pierce: 2 },
    ],
    ENEMIES: {
      core:    { name: '漂浮核心', hp: 28,  speed: 1.3, radius: 0.34, dmg: 8,  fireRate: 1.7, projSpeed: 7,  score: 100, scale: 0.5,  color: 0x00ffff, floatY: 1.1, stopDist: 1.6 },
      stalker: { name: '潜行蛛机', hp: 18,  speed: 2.5, radius: 0.30, dmg: 6,  fireRate: 0.95, projSpeed: 8, score: 150, scale: 0.42, color: 0x00ff66, floatY: 0.7, stopDist: 1.1 },
      mech:    { name: '重装机甲', hp: 85,  speed: 0.85, radius: 0.46, dmg: 16, fireRate: 1.9, projSpeed: 6,  score: 320, scale: 0.72, color: 0xff0066, floatY: 1.25, stopDist: 1.9 },
      // P0-6 自爆蜂群：fireRate/projSpeed 置 0 → 不走射击分支，近身自爆
      drone:   { name: '自爆蜂群', hp: 14,  speed: 3.4, radius: 0.32, dmg: 26, fireRate: 0, projSpeed: 0, score: 120, scale: 0.35, color: 0xff3355, floatY: 0.85, stopDist: 0.1, blastRadius: 1.8, fuse: 0.55, fuseRange: 2.2 },
      // P0-3 Boss stub：防 kill()/_minimap 读 type='boss' 崩；score 置 0（奖励走 onBossDefeated）
      boss:    { name: 'Boss', hp: 1, speed: 0, radius: 1.6, dmg: 0, fireRate: 0, projSpeed: 0, score: 0, scale: 1.5, color: 0xff2233, floatY: 2.2, stopDist: 0 },
    },

    /* P0-5 难度曲线（DESIGN §5.4 / LEVEL_DESIGN §1.1） */
    DIFFICULTY: {
      hpBase: 0.10, hpQuad: 0.006,      // hpScale = 1 + 0.10(L-1) + 0.006(L-1)²
      dmgBase: 0.045,                   // dmgScale = 1 + 0.045(L-1)
      countBase: 4, countPer: 2, countCap: 22,   // count = min(4+2L, 22)
      eliteBase: 0.06, elitePer: 0.02, eliteCap: 0.32, // eliteChance = min(0.06+0.02L, 0.32)
      bossEvery: 5, finalLayer: 10,
      // 类型权重 [core, stalker, mech, drone]，按层段分段（0:L1 / 1:L2-4 / 2:L5+）
      weights: [[1, 0, 0, 0], [0.6, 0.2, 0, 0.2], [0.4, 0.25, 0.15, 0.2]],
    },

    /* P0-3 Boss（DESIGN §5.1 / LEVEL_DESIGN §4.3） */
    BOSS: {
      every: 5, finalLayer: 10,
      base: { hp: 1600, dmg: 20, projSpeed: 6, score: 2500 },
      types: [
        { key: 'titan', name: '歼灭者', dmg: 20, projSpeed: 6, scale: 1.6, floatY: 2.2, radius: 1.1, color: 0xff2255,
          phaseColors: [0xff4444, 0xff0044],        // 转阶段 emissive 换色（phase2/3）
          timers: [2.0, 1.6, 1.2],                  // 攻击间隔随阶段加快
          attacks: { fan: 12, fanArc: Math.PI / 3, homing: 3, nova: 24, novaRadius: 5, summon: 0 } },
        { key: 'hive', name: '蜂巢母体', dmg: 24, projSpeed: 6, scale: 1.5, floatY: 1.9, radius: 1.1, color: 0x88ff33,
          phaseColors: [0xffaa00, 0xff5500],
          timers: [2.0, 1.6, 1.2],
          attacks: { fan: 12, fanArc: Math.PI / 3, homing: 3, nova: 24, novaRadius: 5, summon: 2, summonEvery: 8 } },
      ],
    },
  };

  /* ---------- math helpers (pure) ---------- */
  const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
  const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  const choice = (arr) => arr[(Math.random() * arr.length) | 0];
  const dist2 = (ax, az, bx, bz) => { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; };
  const dist = (ax, az, bx, bz) => Math.sqrt(dist2(ax, az, bx, bz));
  const TAU = Math.PI * 2;

  // movement basis from yaw (radians). forward = where the camera looks (pitch 0).
  // forward(x,z) = (-sin yaw, -cos yaw);  right(x,z) = (cos yaw, -sin yaw)
  function forward(yaw) { return [-Math.sin(yaw), -Math.cos(yaw)]; }
  function right(yaw) { return [Math.cos(yaw), -Math.sin(yaw)]; }
  function angleTo(ax, az, bx, bz) { return Math.atan2(bx - ax, -(bz - az)); }
  function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }

  // smooth damp toward target (frame-rate independent-ish)
  function damp(current, target, lambda, dt) {
    return lerp(current, target, 1 - Math.exp(-lambda * dt));
  }

  // tiny seeded RNG (mulberry32) for reproducible maps
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s |= 0; s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  NB.CFG = CFG;
  NB.util = { clamp, lerp, rand, randInt, choice, dist, dist2, forward, right, angleTo, angleDiff, damp, makeRng, TAU };
  NB.version = '3D-1.0';
})(window.NB = window.NB || {});
