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
      { name: '脉冲手枪', key: 'pistol', dmg: 26, fireRate: 0.26, spread: 0.012, pellets: 1, mag: 14, reserve: Infinity, auto: false, range: 22, color: 0x00ffff },
      { name: '散射霰枪', key: 'shotgun', dmg: 15, fireRate: 0.78, spread: 0.17, pellets: 8, mag: 6, reserve: 36, auto: false, range: 13, color: 0xffaa00 },
      { name: '等离子速射', key: 'smg', dmg: 12, fireRate: 0.072, spread: 0.05, pellets: 1, mag: 40, reserve: 240, auto: true, range: 18, color: 0xff00cc },
    ],
    ENEMIES: {
      core:    { name: '漂浮核心', hp: 28,  speed: 1.3, radius: 0.34, dmg: 8,  fireRate: 1.7, projSpeed: 7,  score: 100, scale: 0.5,  color: 0x00ffff, floatY: 1.1, stopDist: 1.6 },
      stalker: { name: '潜行蛛机', hp: 18,  speed: 2.5, radius: 0.30, dmg: 6,  fireRate: 0.95, projSpeed: 8, score: 150, scale: 0.42, color: 0x00ff66, floatY: 0.7, stopDist: 1.1 },
      mech:    { name: '重装机甲', hp: 85,  speed: 0.85, radius: 0.46, dmg: 16, fireRate: 1.9, projSpeed: 6,  score: 320, scale: 0.72, color: 0xff0066, floatY: 1.25, stopDist: 1.9 },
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
