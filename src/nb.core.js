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
      jumpBuffer: 0.12,   // P1-10 跳跃缓冲窗口（落地前 0.12s 内按跳仍起跳）
      sprintCd: 0.25,     // P1-10 冲刺冷却（松开 Shift 后起算，冷却期内按住不加速）
    },
    FOV: 76,
    FAR: 120,
    FOG_NEAR: 6,
    FOG_FAR: 26,
    FOG_COLOR: 0x0c0628,
    WEAPONS: [
      { name: '脉冲手枪', key: 'pistol', dmg: 28, fireRate: 0.26, spread: 0.012, pellets: 1, mag: 14, reserve: Infinity, auto: false, range: 22, color: 0x00ffff },
      { name: '散射霰枪', key: 'shotgun', dmg: 16, fireRate: 0.72, spread: 0.14, pellets: 8, mag: 6, reserve: 36, auto: false, range: 13, color: 0xffaa00 },
      { name: '等离子速射', key: 'smg', dmg: 13, fireRate: 0.07, spread: 0.05, pellets: 1, mag: 40, reserve: 240, auto: true, range: 18, color: 0xff00cc, unlockLevel: 3 },
      { name: '电弧枪', key: 'arc', dmg: 38, fireRate: 0.5, spread: 0.02, pellets: 1, mag: 8, reserve: 48, auto: false, range: 22, color: 0x66ff33, pierce: 2, unlockLevel: 5 },
    ],
    ENEMIES: {
      core:    { name: '漂浮核心', hp: 28,  speed: 1.3, radius: 0.34, dmg: 8,  fireRate: 1.7, projSpeed: 7,  score: 100, scale: 0.5,  color: 0x00ffff, floatY: 1.1, stopDist: 1.6 },
      stalker: { name: '潜行蛛机', hp: 18,  speed: 2.5, radius: 0.30, dmg: 6,  fireRate: 0.95, projSpeed: 8, score: 150, scale: 0.42, color: 0x00ff66, floatY: 0.7, stopDist: 1.1 },
      mech:    { name: '重装机甲', hp: 85,  speed: 0.85, radius: 0.46, dmg: 16, fireRate: 1.9, projSpeed: 6,  score: 320, scale: 0.72, color: 0xff0066, floatY: 1.25, stopDist: 1.9 },
      // P0-6 自爆蜂群：fireRate/projSpeed 置 0 → 不走射击分支，近身自爆
      drone:   { name: '自爆蜂群', hp: 14,  speed: 3.4, radius: 0.32, dmg: 26, fireRate: 0, projSpeed: 0, score: 120, scale: 0.35, color: 0xff3355, floatY: 0.85, stopDist: 0.1, blastRadius: 1.8, fuse: 0.55, fuseRange: 2.2 },
      // P0-3 Boss stub：防 kill()/_minimap 读 type='boss' 崩；score 置 0（奖励走 onBossDefeated）
      boss:    { name: 'Boss', hp: 1, speed: 0, radius: 1.6, dmg: 0, fireRate: 0, projSpeed: 0, score: 0, scale: 1.5, color: 0xff2233, floatY: 2.2, stopDist: 0, subtype: 'titan' },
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

    /* P1-11 渲染质量分档（R2_SPEC §4.3）：低配自动降级；std 数值 == R1 现状（标准档零变化） */
    RENDER_QUALITY: {
      low: { particles: 450, dust: 300, sky: 250, projectiles: 40 },
      std: { particles: 900, dust: 600, sky: 500, projectiles: 60 },
      detect(env) {   // 纯函数：dpr<1.5 或 宽<1024 或 核数<=4 → 低配
        const e = env || {};
        const dpr = e.dpr != null ? e.dpr : (e.devicePixelRatio || 1);
        return dpr < 1.5 || (e.width || 1280) < 1024 || (e.cores || 4) <= 4 ? 'low' : 'std';
      },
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

  /* ============================================================
     P1-12 色盲模式色板（R2_SPEC §5.3，纯函数无 THREE/DOM 依赖）
     map(hex, mode)：RGB→HSL，仅改色相与饱和度下限，亮度不变。
     mode 0 正常 / 1 红绿 / 2 蓝黄；apply(mode) 改写 CFG 与世界色板。
     ============================================================ */
  function _rgb2hsl(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
    return { h: h * 360, s, l };
  }
  function _hsl2rgb(h, s, l) {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hh = h / 360;
    return [
      Math.round(hue2rgb(p, q, hh + 1 / 3) * 255),
      Math.round(hue2rgb(p, q, hh) * 255),
      Math.round(hue2rgb(p, q, hh - 1 / 3) * 255),
    ];
  }
  function _shiftHue(deg, mode) {
    if (mode === 1) {
      if (deg <= 30 || deg >= 330) return 25;        // 红橙 → 琥珀
      if (deg >= 80 && deg <= 160) return 195;       // 绿 → 青蓝
    } else if (mode === 2) {
      if (deg >= 180 && deg <= 270) return 285;      // 青蓝 → 紫
      if (deg >= 45 && deg <= 75) return 15;         // 黄 → 橙
    }
    return deg;
  }

  const Palette = {
    MODES: { NORMAL: 0, RG: 1, BY: 2 },
    map(hex, mode) {
      mode = mode || 0;
      if (mode === 0) return hex;
      const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
      const hsl = _rgb2hsl(r, g, b);
      const deg = _shiftHue(hsl.h, mode);
      const s = Math.max(hsl.s, 0.55);
      const [nr, ng, nb] = _hsl2rgb(deg, s, hsl.l);
      return (nr << 16) | (ng << 8) | nb;
    },
    css(hex, mode) { return '#' + this.map(hex, mode).toString(16).padStart(6, '0'); },
    apply(mode) {
      mode = mode || 0;
      // ① 首次调用深拷贝 CFG 颜色快照（此后始终从快照映射，保证幂等可还原）
      if (!this._orig) {
        const o = { enemies: {}, weapons: [], boss: {} };
        const E = CFG.ENEMIES;
        for (const k in E) if (E[k] && E[k].color != null) o.enemies[k] = E[k].color;
        o.weapons = CFG.WEAPONS.map(w => (w ? w.color : 0));
        const bt = CFG.BOSS && CFG.BOSS.types;
        if (bt) for (const t of bt) if (t && t.color != null) o.boss[t.key] = t.color;
        this._orig = o;
      }
      const o = this._orig;
      const cf = (c) => (mode === 0 ? c : this.map(c, mode));
      // ② 按 mode 改写 CFG 颜色（mode 0 还原快照，幂等）
      for (const k in o.enemies) if (CFG.ENEMIES[k]) CFG.ENEMIES[k].color = cf(o.enemies[k]);
      CFG.WEAPONS.forEach((w, i) => { if (w) w.color = cf(o.weapons[i]); });
      const bt2 = CFG.BOSS && CFG.BOSS.types;
      if (bt2) for (const t of bt2) if (t && o.boss[t.key] != null) t.color = cf(o.boss[t.key]);
      // ③ 世界色板（不改写 theme.palette 本体，避免污染共享主题；World.generate 已映射时结果一致）
      if (NB.World && NB.World.theme && NB.World.theme.palette) {
        NB.World.palette = NB.World.theme.palette.map(c => cf(c));
      }
      // ④ 场景已建且世界已生成 → 重跑 buildThree 重烘焙静态网格（设置面板仅在暂停/菜单态打开，安全）
      if (NB.Renderer && NB.Renderer.scene && NB.World && NB.World.buildThree &&
          NB.World.gridW > 0 && NB.World.gridH > 0 && NB.World._chamberIdx) {
        try { NB.World.buildThree(NB.Renderer.scene); } catch (err) { /* 场景未就绪时静默 */ }
      }
      return mode;
    },
  };

  NB.Palette = Palette;
})(window.NB = window.NB || {});
