/* ============================================================
   nb.entities.js — projectiles, particle system, pickups
   Runtime pools that sync JS state -> THREE meshes.
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);
  const scene = () => NB.Renderer && NB.Renderer.scene;

  /* ---------------- PARTICLES (Points pool) ---------------- */
  const PMAX = 900;
  const Particles = {
    _pos: null, _col: null, _vel: null, _life: null, _max: null,
    _points: null, _count: 0,
    init() {
      const THREE = T(); if (!THREE) return;
      this._pos = new Float32Array(PMAX * 3);
      this._col = new Float32Array(PMAX * 3);
      this._vel = new Float32Array(PMAX * 3);
      this._life = new Float32Array(PMAX);
      this._max = new Float32Array(PMAX);
      this._count = 0;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(this._pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(this._col, 3));
      const mat = new THREE.PointsMaterial({
        size: 0.22, sizeAttenuation: true, vertexColors: true,
        map: NB.Models.glowTex(), transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this._points = new THREE.Points(geo, mat);
      this._points.frustumCulled = false;
      const s = scene(); if (s) s.add(this._points);
    },
    spawn(x, y, z, color, count, opts) {
      opts = opts || {};
      const c = new (T().Color)(color);
      const speed = opts.speed || 3, life = opts.life || 0.5, spread = opts.spread || 1, sz = opts.up || 0;
      for (let n = 0; n < count; n++) {
        if (this._count >= PMAX) break;
        const i = this._count++;
        const a = Math.random() * Math.PI * 2;
        const ph = (Math.random() - 0.5) * Math.PI;
        const sp = (0.3 + Math.random()) * speed;
        this._pos[i * 3] = x; this._pos[i * 3 + 1] = y; this._pos[i * 3 + 2] = z;
        this._vel[i * 3] = Math.cos(a) * Math.cos(ph) * sp * spread;
        this._vel[i * 3 + 1] = Math.sin(ph) * sp + sz;
        this._vel[i * 3 + 2] = Math.sin(a) * Math.cos(ph) * sp * spread;
        this._col[i * 3] = c.r; this._col[i * 3 + 1] = c.g; this._col[i * 3 + 2] = c.b;
        const lf = life * (0.6 + Math.random() * 0.8);
        this._life[i] = lf; this._max[i] = lf;
      }
    },
    update(dt) {
      if (!this._points) return;
      let w = 0;
      for (let i = 0; i < this._count; i++) {
        this._life[i] -= dt;
        if (this._life[i] > 0) {
          this._pos[i * 3] += this._vel[i * 3] * dt;
          this._pos[i * 3 + 1] += this._vel[i * 3 + 1] * dt;
          this._pos[i * 3 + 2] += this._vel[i * 3 + 2] * dt;
          this._vel[i * 3 + 1] -= 4 * dt; // light gravity
          const f = this._life[i] / this._max[i];
          // fade color toward 0
          this._col[i * 3] *= (1 - dt * 0.5);
          // compact to front
          if (w !== i) {
            this._pos[w * 3] = this._pos[i * 3]; this._pos[w * 3 + 1] = this._pos[i * 3 + 1]; this._pos[w * 3 + 2] = this._pos[i * 3 + 2];
            this._col[w * 3] = this._col[i * 3]; this._col[w * 3 + 1] = this._col[i * 3 + 1]; this._col[w * 3 + 2] = this._col[i * 3 + 2];
            this._vel[w * 3] = this._vel[i * 3]; this._vel[w * 3 + 1] = this._vel[i * 3 + 1]; this._vel[w * 3 + 2] = this._vel[i * 3 + 2];
            this._life[w] = this._life[i]; this._max[w] = this._max[i];
          }
          w++;
        }
      }
      this._count = w;
      const attr = this._points.geometry.attributes.position;
      attr.needsUpdate = true;
      this._points.geometry.attributes.color.needsUpdate = true;
      this._points.geometry.setDrawRange(0, this._count);
    },
    clear() { this._count = 0; if (this._points) this._points.geometry.setDrawRange(0, 0); },
    dispose() { const s = scene(); if (s && this._points) s.remove(this._points); this._points = null; },
  };

  /* ---------------- PROJECTILES (enemy bolts) ---------------- */
  const Projectiles = {
    list: [],
    // opts: {homing, turnRate, life}（LEVEL_DESIGN §6 契约，向后兼容）
    spawn(x, y, z, vx, vy, vz, color, dmg, opts) {
      const m = NB.Models.projectile(color); if (!m) return;
      m.position.set(x, y, z); const s = scene(); if (s) s.add(m);
      opts = opts || {};
      this.list.push({ x, y, z, vx, vy, vz, color, dmg, life: opts.life || 4, mesh: m, homing: !!opts.homing, turnRate: opts.turnRate || 2.2 });
    },
    update(dt) {
      const P = NB.Player;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const p = this.list[i];
        // homing: 速度向量轻微转向玩家（追踪弹）
        if (p.homing && P && P.alive) {
          const dx = P.x - p.x, dy = P.eyeY - p.y, dz = P.z - p.z;
          const dd = Math.hypot(dx, dy, dz) || 1;
          const sp = Math.hypot(p.vx, p.vy, p.vz) || 1;
          const k = Math.min(1, p.turnRate * dt);
          const nx = p.vx / sp + (dx / dd - p.vx / sp) * k;
          const ny = p.vy / sp + (dy / dd - p.vy / sp) * k;
          const nz = p.vz / sp + (dz / dd - p.vz / sp) * k;
          const nl = Math.hypot(nx, ny, nz) || 1;
          p.vx = nx / nl * sp; p.vy = ny / nl * sp; p.vz = nz / nl * sp;
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.life -= dt;
        let dead = p.life <= 0;
        if (NB.World.worldBlocked(p.x, p.z)) { dead = true; Particles.spawn(p.x, p.y, p.z, p.color, 6, { speed: 2, life: 0.25 }); }
        else if (P && P.alive) {
          const dx = p.x - P.x, dy = p.y - P.eyeY, dz = p.z - P.z;
          if (dx * dx + dy * dy + dz * dz < 0.16) {
            dead = true; P.hurt(p.dmg);
            Particles.spawn(p.x, p.y, p.z, p.color, 10, { speed: 3, life: 0.35 });
          }
        }
        if (p.mesh) p.mesh.position.set(p.x, p.y, p.z);
        if (dead) { const s = scene(); if (s && p.mesh) s.remove(p.mesh); this.list.splice(i, 1); }
      }
    },
    clear() { const s = scene(); for (const p of this.list) if (s && p.mesh) s.remove(p.mesh); this.list = []; },
  };

  /* ---------------- PICKUPS ---------------- */
  const Pickups = {
    list: [],
    spawn(kind, cx, cz) {
      const [wx, wz] = NB.World.cellToWorld(cx, cz);
      this.spawnAtWorld(kind, wx, wz);
    },
    spawnAtWorld(kind, wx, wz) {
      const m = NB.Models.pickup(kind); if (!m) return;
      const y = 0.6;
      m.position.set(wx, y, wz); const s = scene(); if (s) s.add(m);
      this.list.push({ x: wx, z: wz, y, kind, mesh: m, phase: Math.random() * 6.28, taken: false });
    },
    update(dt) {
      const P = NB.Player;
      for (let i = this.list.length - 1; i >= 0; i--) {
        const pk = this.list[i];
        pk.phase += dt * 2.5;
        if (pk.mesh) { pk.mesh.rotation.y += dt * 1.6; pk.mesh.position.y = pk.y + Math.sin(pk.phase) * 0.12; }
        const range = NB.Perks ? NB.Perks.k.pickupRange : 0.6;
        const d2p = util.dist(pk.x, pk.z, P.x, P.z);
        // magnet: pull toward player when within pickup range
        if (P && P.alive && d2p < range && d2p > 0.3) {
          const ux = (P.x - pk.x) / (d2p || 1), uz = (P.z - pk.z) / (d2p || 1);
          pk.x += ux * 3 * dt; pk.z += uz * 3 * dt;
        }
        if (P && P.alive && d2p < 0.4) {
          pk.taken = true;
          this._apply(pk.kind, pk.x, pk.y, pk.z);
          Particles.spawn(pk.x, pk.y, pk.z, pk.mesh.userData.color || 0xffffff, 16, { speed: 3, life: 0.45 });
          const s = scene(); if (s && pk.mesh) s.remove(pk.mesh);
          this.list.splice(i, 1);
        }
      }
    },
    _apply(kind, x, y, z) {
      if (NB.Game && NB.Game.tutStep) NB.Game.tutStep(2);   // 首次拾取 → 拾取引导（契约 DESIGN §5.7）
      NB.Audio.sfx.pickup();
      let label = '', color = '#ffffff';
      if (kind === 'health') { NB.Player.heal(30); label = '+30 HP'; color = '#19ff9c'; }
      else if (kind === 'shield') { NB.Player.addShield(40); label = '+40 护盾'; color = '#1fa6ff'; }
      else if (kind === 'ammo') {
        NB.Player.addAmmo(0, 0); NB.Player.addAmmo(1, 14); NB.Player.addAmmo(2, 70);
        label = '弹药 +14/+70';
        if (CFG.WEAPONS[3]) { NB.Player.addAmmo(3, 16); label += '/+16'; }   // 第 4 把（电弧枪）弹药槽
        color = '#ffe600';
      }
      if (NB.HUD && x != null) { NB.HUD.pickupFloat(x, y, z, label, color); NB.HUD.pulseBar(kind); }
    },
    clear() { const s = scene(); for (const p of this.list) if (s && p.mesh) s.remove(p.mesh); this.list = []; },
  };

  NB.Entities = {
    Particles, Projectiles, Pickups,
    init() { Particles.init(); },
    update(dt) { Particles.update(dt); Projectiles.update(dt); Pickups.update(dt); },
    clear() { Particles.clear(); Projectiles.clear(); Pickups.clear(); },
  };
})(window.NB = window.NB || {});
