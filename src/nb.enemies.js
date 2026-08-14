/* ============================================================
   nb.enemies.js — spawning + 3D AI (chase, face, shoot, animate)
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);
  const scene = () => NB.Renderer && NB.Renderer.scene;

  const Enemies = {
    list: [], killed: 0, total: 0,

    reset() { this.clear(); this.killed = 0; this.total = 0; },
    clear() { const s = scene(); for (const e of this.list) if (s && e.mesh) s.remove(e.mesh); this.list = []; },

    spawnForLevel(level) {
      this.reset();
      this.level = level;
      const cells = NB.World.openCells();
      const total = Math.min(3 + level * 2, 18);
      this.total = total;
      const far = cells.filter(c => util.dist(c[0], c[1], 1, 1) > 4);
      const pool = far.length ? far : cells;
      const eliteChance = 0.08 + level * 0.02;
      for (let i = 0; i < total; i++) {
        const c = pool[(Math.random() * pool.length) | 0];
        if (!c) break;
        let type = 'core';
        const r = Math.random();
        if (level >= 2 && r < 0.35) type = 'stalker';
        if (level >= 3 && r > 0.82) type = 'mech';
        this.spawn(type, c[0], c[1], Math.random() < eliteChance);
      }
    },

    spawn(type, cx, cz, elite) {
      const def = CFG.ENEMIES[type];
      const mesh = NB.Models.enemy(type); if (!mesh) return null;
      const [wx, wz] = NB.World.cellToWorld(cx, cz);
      mesh.position.set(wx, def.floatY, wz);
      const s = scene(); if (s) s.add(mesh);
      const lvlScale = 1 + ((this.level || 1) - 1) * 0.04;
      const hp = Math.round(def.hp * (elite ? 2.2 : 1) * lvlScale);
      const e = {
        type, x: wx, z: wz, y: def.floatY,
        hp, maxHp: hp, radius: def.radius,
        mesh, fireCd: Math.random() * 2, phase: Math.random() * 6.28,
        hurt: 0, alive: true, hitFlash: 0, baseY: def.floatY,
        elite: !!elite, defScale: def.scale * (elite ? 1.35 : 1),
      };
      mesh.userData.enemyRef = e;
      if (elite && mesh.userData.glow) mesh.userData.glow.scale.multiplyScalar(1.7);
      this.list.push(e);
      return e;
    },

    hitMeshes() { return this.list.filter(e => e.alive && e.mesh).map(e => e.mesh); },

    update(dt) {
      const P = NB.Player; if (!P) return;
      for (const e of this.list) {
        if (!e.alive) continue;
        const def = CFG.ENEMIES[e.type];
        e.phase += dt * 3;
        if (e.hurt > 0) e.hurt -= dt;
        if (e.hitFlash > 0) e.hitFlash -= dt;
        const dx = P.x - e.x, dz = P.z - e.z;
        const d = Math.hypot(dx, dz) || 0.0001;

        // face the player
        if (e.mesh) e.mesh.rotation.y = Math.atan2(dx, dz);

        // chase within aggro range, but keep a minimum combat distance (no face-hugging)
        const stopDist = def.stopDist || 1.4;
        if (d > stopDist && d < 16) {
          const ux = dx / d, uz = dz / d;
          const step = def.speed * dt;
          const nx = e.x + ux * step, nz = e.z + uz * step;
          const res = NB.World.collideMove(e.x, e.z, nx, nz, e.radius);
          e.x = res.x; e.z = res.z;
        }

        // vertical bob / float
        e.y = e.baseY + Math.sin(e.phase) * (e.type === 'stalker' ? 0.04 : 0.12);

        // shoot if within range & roughly line of sight
        e.fireCd -= dt;
        if (d < 12 && e.fireCd <= 0) {
          // simple LoS: raycast to player; if wall closer than player, skip
          const ang = Math.atan2(dz, dx); // direction angle (cos/sin in xz)
          const wallD = NB.World.raycast(e.x, e.z, ang, d);
          if (wallD >= d - 0.4) {
            e.fireCd = def.fireRate * (0.8 + Math.random() * 0.4);
            this._fire(e, P);
          } else {
            e.fireCd = 0.3; // retry soon
          }
        }

        // sync mesh
        if (e.mesh) {
          e.mesh.position.set(e.x, e.y, e.z);
          // hit flash: scale punch
          const punch = e.hitFlash > 0 ? 1 + e.hitFlash * 0.6 : 1;
          e.mesh.scale.setScalar(e.defScale * punch);
          this._animate(e, dt);
        }
      }
      // soft separation
      for (let i = 0; i < this.list.length; i++) {
        const a = this.list[i]; if (!a.alive) continue;
        for (let j = i + 1; j < this.list.length; j++) {
          const b = this.list[j]; if (!b.alive) continue;
          const dx = b.x - a.x, dz = b.z - a.z, dd = Math.hypot(dx, dz);
          const min = CFG.ENEMIES[a.type].radius + CFG.ENEMIES[b.type].radius;
          if (dd > 0 && dd < min) {
            const push = (min - dd) * 0.5, ux = dx / dd, uz = dz / dd;
            a.x -= ux * push; a.z -= uz * push; b.x += ux * push; b.z += uz * push;
          }
        }
      }
    },

    _fire(e, P) {
      const def = CFG.ENEMIES[e.type];
      const dx = P.x - e.x, dy = P.eyeY - e.y, dz = P.z - e.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      NB.Audio.sfx.enemyShoot();
      NB.Entities.Projectiles.spawn(e.x, e.y, e.z, (dx / d) * def.projSpeed, (dy / d) * def.projSpeed, (dz / d) * def.projSpeed, def.color, def.dmg);
    },

    _animate(e, dt) {
      const m = e.mesh, u = m.userData;
      if (e.type === 'core') {
        if (u.ring) u.ring.rotation.z += dt * 2;
        if (u.ring2) { u.ring2.rotation.x += dt * 1.5; u.ring2.rotation.y += dt * 1.2; }
      } else if (e.type === 'stalker' && u.legs) {
        const sw = Math.sin(e.phase * 2) * 0.25;
        u.legs.forEach((leg, i) => { leg.rotation.x = (i % 2 ? sw : -sw); });
      } else if (e.type === 'mech' && u.core) {
        u.core.scale.setScalar(1 + Math.sin(e.phase * 3) * 0.15);
      }
    },

    damage(e, dmg, point, crit) {
      if (!e || !e.alive) return;
      e.hp -= dmg; e.hitFlash = 0.12;
      NB.Audio.sfx.hit();
      if (point) NB.Entities.Particles.spawn(point.x, point.y, point.z, crit ? 0xffff00 : CFG.ENEMIES[e.type].color, crit ? 12 : 7, { speed: 3, life: 0.3 });
      if (e.hp <= 0) this.kill(e, point);
    },

    kill(e, point) {
      e.alive = false;
      this.killed++;
      const def = CFG.ENEMIES[e.type];
      if (NB.Game) NB.Game.addScore(def.score + (e.elite ? def.score : 0));
      const ls = NB.Perks.k.lifesteal;
      if (ls > 0 && NB.Player) NB.Player.heal(ls);
      NB.Audio.sfx.kill();
      const px = point ? point.x : e.x, py = point ? point.y : e.y, pz = point ? point.z : e.z;
      NB.Entities.Particles.spawn(e.x, e.y, e.z, def.color, e.elite ? 46 : 30, { speed: 5, life: 0.8 });
      NB.Entities.Particles.spawn(px, py, pz, 0xffffff, 12, { speed: 3, life: 0.45 });
      if (e.elite && NB.Entities && NB.Entities.Pickups) NB.Entities.Pickups.spawnAtWorld(util.choice(['health', 'shield', 'ammo']), e.x, e.z);
      const s = scene(); if (s && e.mesh) s.remove(e.mesh); e.mesh = null;
      if (this.killed >= this.total && NB.Game) NB.Game.onAllCleared();
    },
  };

  NB.Enemies = Enemies;
})(window.NB = window.NB || {});
