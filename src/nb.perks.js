/* ============================================================
   nb.perks.js — roguelite upgrade system.
   Stackable perks that persist across levels within a run.
   ============================================================ */
(function (NB) {
  'use strict';

  // each def: { id, name, desc, icon, apply(state), onPick?(player) }
  const DEFS = [
    { id: 'might',     name: '力量注入', desc: '武器伤害 +18%', icon: '⚔', apply: s => { s.dmgMul *= 1.18; } },
    { id: 'swift',     name: '神经加速', desc: '移动速度 +12%', icon: '⚡', apply: s => { s.speedMul *= 1.12; } },
    { id: 'rapid',     name: '过载连射', desc: '射速 +18%', icon: '🔥', apply: s => { s.fireRateMul *= 0.82; } },
    { id: 'capacity',  name: '扩容弹匣', desc: '弹匣容量 +30%', icon: '📐', apply: s => { s.magMul *= 1.30; } },
    { id: 'speedload', name: '快速装填', desc: '装弹时间 -24%', icon: '⏱', apply: s => { s.reloadMul *= 0.76; } },
    { id: 'precision', name: '精准核心', desc: '暴击率 +9% (×2 伤害)', icon: '🎯', apply: s => { s.crit += 0.09; } },
    { id: 'vitality',  name: '强化肌体', desc: '最大生命 +25 并回复', icon: '❤', apply: s => { s.maxHpBonus += 25; }, onPick: p => { p.maxHp = NB.Perks.maxHp(); p.heal(25); } },
    { id: 'bulwark',   name: '能量护盾', desc: '护盾上限 +40 并充能', icon: '🛡', apply: s => { s.shieldMaxBonus += 40; }, onPick: p => { p.addShield(40); } },
    { id: 'regen',     name: '纳米修复', desc: '每秒回复 1.3 生命', icon: '✚', apply: s => { s.regen += 1.3; } },
    { id: 'vampire',   name: '吸血协议', desc: '击杀回复 4 生命', icon: '🩸', apply: s => { s.lifesteal += 4; } },
    { id: 'reach',     name: '磁场扩展', desc: '拾取范围 +0.6', icon: '🧲', apply: s => { s.pickupRange += 0.6; } },
  ];

  const Perks = {
    defs: DEFS,
    state: null,

    initRun() {
      this.state = {
        dmgMul: 1, speedMul: 1, fireRateMul: 1, magMul: 1, reloadMul: 1,
        crit: 0, maxHpBonus: 0, shieldMaxBonus: 0, regen: 0, lifesteal: 0,
        pickupRange: 0.6, counts: {},
      };
    },
    get k() { return this.state || this._zero; },
    _zero: { dmgMul: 1, speedMul: 1, fireRateMul: 1, magMul: 1, reloadMul: 1, crit: 0, maxHpBonus: 0, shieldMaxBonus: 0, regen: 0, lifesteal: 0, pickupRange: 0.6 },

    rollChoices(n) {
      const pool = DEFS.slice();
      const out = [];
      for (let i = 0; i < n && pool.length; i++) {
        const idx = (Math.random() * pool.length) | 0;
        out.push(pool.splice(idx, 1)[0]);
      }
      return out;
    },
    apply(id, player) {
      const d = DEFS.find(x => x.id === id);
      if (!d || !this.state) return;
      d.apply(this.state);
      if (d.onPick && player) d.onPick(player);
      this.state.counts[id] = (this.state.counts[id] || 0) + 1;
    },
    list() {
      if (!this.state) return [];
      return Object.keys(this.state.counts).map(id => ({ def: DEFS.find(d => d.id === id), count: this.state.counts[id] })).filter(x => x.def);
    },
    maxHp() { return NB.CFG.PLAYER.maxHp + (this.state ? this.state.maxHpBonus : 0); },
    maxShield() { return 100 + (this.state ? this.state.shieldMaxBonus : 0); },
    effectiveMag(w) { return Math.max(1, Math.floor(w.mag * (this.state ? this.state.magMul : 1))); },
  };

  NB.Perks = Perks;
})(window.NB = window.NB || {});
