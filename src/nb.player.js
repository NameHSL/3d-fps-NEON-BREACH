/* ============================================================
   nb.player.js — first-person controller, weapons, hitscan,
   flashlight, jump, viewmodel bob/recoil.
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);

  const Player = {
    x: 0, z: 0, eyeY: CFG.EYE_H, yaw: 0, pitch: 0,
    vy: 0, onGround: true, jumpOff: 0,
    hp: 100, shield: 0, alive: true,
    weaponIdx: 0, weaponState: [],
    recoil: 0, bobPhase: 0, bob: 0, hurtT: 0, stepT: 0,
    switchT: 0, flashOn: true, _flashlight: null, _flashTarget: null,
    _muzzle: null, _weapons: [], _camera: null, _ray: null,
    _jumpBuffer: 0, _sprintCd: 0, _wasSprint: false,   // P1-10 手感：跳跃缓冲 / 冲刺冷却
    moving: false,

    init(camera) {
      this._camera = camera;
      const THREE = T(); if (!THREE) return;
      camera.rotation.order = 'YXZ';
      this._ray = new THREE.Raycaster();
      this._ray.camera = camera;   // REQUIRED: Sprite.raycast (glow sprites) needs raycaster.camera

      // weapons
      this._weapons = CFG.WEAPONS.map(w => NB.Models.weapon(w.key));
      this._weapons.forEach(g => camera.add(g));

      // flashlight (bright cone, mild falloff)
      this._flashlight = new THREE.SpotLight(0xeaf6ff, 6.0, 34, 0.62, 0.45, 1.0);
      this._flashlight.position.set(0, 0, 0.2);
      this._flashTarget = new THREE.Object3D(); this._flashTarget.position.set(0, 0, -1);
      camera.add(this._flashlight); camera.add(this._flashTarget);
      this._flashlight.target = this._flashTarget;
      this._flashlight.visible = true;

      // fill light — guarantees nearby geometry is always visible (no pitch black)
      this._fill = new THREE.PointLight(0x7788cc, 1.8, 12, 0);
      this._fill.position.set(0, 0.15, 0); camera.add(this._fill);

      // muzzle light
      this._muzzle = new THREE.PointLight(0xffffff, 0, 8, 2);
      this._muzzle.position.set(0.2, -0.1, -0.6); camera.add(this._muzzle);
    },

    resetWeapons() {
      this.weaponState = CFG.WEAPONS.map(w => ({ ammo: w.mag, reserve: w.reserve, cd: 0, reload: 0 }));
      this.weaponIdx = 0; this._showWeapon(0);
    },
    _showWeapon(i) { this._weapons.forEach((g, idx) => { if (g) g.visible = (idx === i); }); },

    reset() {
      const sp = NB.World.spawnPoint();
      this.x = sp.x; this.z = sp.z; this.eyeY = CFG.EYE_H; this.yaw = sp.yaw; this.pitch = 0;
      this.vy = 0; this.onGround = true; this.jumpOff = 0;
      this.hp = NB.Perks.maxHp(); this.shield = 0; this.alive = true;
      this.recoil = 0; this.bobPhase = 0; this.bob = 0; this.hurtT = 0;
      this._jumpBuffer = 0; this._sprintCd = 0; this._wasSprint = false;   // P1-10 清零手感状态
      this.resetWeapons();
    },
    // called on level transition (roguelite: keep HP / perks / weapons)
    softReset() {
      const sp = NB.World.spawnPoint();
      this.x = sp.x; this.z = sp.z; this.eyeY = CFG.EYE_H; this.yaw = sp.yaw; this.pitch = 0;
      this.vy = 0; this.onGround = true; this.jumpOff = 0; this.alive = true; this.hurtT = 0;
      this._jumpBuffer = 0; this._sprintCd = 0; this._wasSprint = false;   // P1-10 清零手感状态
      for (const ws of this.weaponState) { ws.cd = 0; ws.reload = 0; }
      this.heal(15);
    },

    update(dt) {
      const I = NB.Input;
      // look
      const look = I.consumeLook();
      const sv = NB.Settings.values;
      const xm = sv.invertX ? 1 : -1, ym = sv.invertY ? 1 : -1;
      this.yaw += xm * look.dx * sv.mouseSens;
      this.pitch = util.clamp(this.pitch + ym * look.dy * sv.mouseSens, -1.3, 1.3);

      // movement intent
      const f = util.forward(this.yaw), r = util.right(this.yaw);
      let ix = 0, iz = 0;
      if (I.isDown('KeyW')) { ix += f[0]; iz += f[1]; }
      if (I.isDown('KeyS')) { ix -= f[0]; iz -= f[1]; }
      if (I.isDown('KeyD')) { ix += r[0]; iz += r[1]; }
      if (I.isDown('KeyA')) { ix -= r[0]; iz -= r[1]; }
      const len = Math.hypot(ix, iz);
      this.moving = len > 0.01;
      // P1-10 冲刺冷却：松开 Shift 后 0.25s 内按住不加速（防反复开关无节奏约束）
      const sprintWant = I.isDown('ShiftLeft') || I.isDown('ShiftRight');
      if (this._sprintCd > 0) this._sprintCd -= dt;
      if (!sprintWant && this._wasSprint) this._sprintCd = CFG.PLAYER.sprintCd;
      this._wasSprint = sprintWant;
      const sprint = sprintWant && this._sprintCd <= 0;
      const speed = CFG.PLAYER.speed * NB.Perks.k.speedMul * (sprint ? CFG.PLAYER.sprintMul : 1);
      if (this.moving) {
        ix = ix / len * speed; iz = iz / len * speed;
        const nx = this.x + ix * dt, nz = this.z + iz * dt;
        const res = NB.World.collideMove(this.x, this.z, nx, nz, CFG.PLAYER.radius);
        this.x = res.x; this.z = res.z;
        this.bobPhase += speed * dt * 2.2;
        this.stepT -= dt;
        if (this.stepT <= 0 && this.onGround) { NB.Audio.sfx.step(); this.stepT = sprint ? 0.32 : 0.45; }
      } else { this.bobPhase += dt * 2; }
      this.bob = Math.sin(this.bobPhase) * (this.moving ? 0.045 : 0.012);

      // jump / gravity — P1-10 跳跃缓冲：落地前 0.12s 内按跳仍起跳（消除「按早了没反应」）
      if (I.pressed('Space')) this._jumpBuffer = CFG.PLAYER.jumpBuffer;
      else if (this._jumpBuffer > 0) this._jumpBuffer -= dt;
      if (this._jumpBuffer > 0 && this.onGround) {
        this.vy = CFG.PLAYER.jumpV; this.onGround = false; this._jumpBuffer = 0; NB.Audio.sfx.jump();
      }
      if (!this.onGround) {
        this.vy -= CFG.PLAYER.gravity * dt;
        this.jumpOff += this.vy * dt;
        if (this.jumpOff <= 0) { this.jumpOff = 0; this.vy = 0; this.onGround = true; }
      }
      this.eyeY = CFG.EYE_H + this.jumpOff + this.bob;

      // weapon controls
      if (I.pressed('Digit1')) this.switchTo(0);
      if (I.pressed('Digit2')) this.switchTo(1);
      if (I.pressed('Digit3')) this.switchTo(2);
      if (I.pressed('Digit4')) this.switchTo(3);   // P1-1 电弧枪
      if (I.pressed('KeyR')) this.reload();
      if (I.pressed('KeyF')) this.toggleFlash();
      if (I.leftDown && CFG.WEAPONS[this.weaponIdx].auto) this.tryShoot();

      // weapon timers
      for (const ws of this.weaponState) {
        if (ws.cd > 0) ws.cd -= dt;
        if (ws.reload > 0) {
          ws.reload -= dt;
          if (ws.reload <= 0) {
            const w = CFG.WEAPONS[this.weaponState.indexOf(ws)];
            const mag = NB.Perks.effectiveMag(w);
            const need = mag - ws.ammo;
            const take = Math.min(need, ws.reserve === Infinity ? need : ws.reserve);
            ws.ammo += take; if (ws.reserve !== Infinity) ws.reserve -= take;
            ws.cd = 0;   // P1-10 装弹完成瞬间重置武器冷却（避免霰枪+快速装填后仍受 cd 拖尾）
          }
        }
      }
      this.recoil = util.damp(this.recoil, 0, 9, dt);
      this.switchT = util.damp(this.switchT, 0, 10, dt);
      if (this.hurtT > 0) this.hurtT -= dt;
      const _regen = NB.Perks.k.regen;
      if (_regen > 0 && this.hp > 0) this.hp = Math.min(NB.Perks.maxHp(), this.hp + _regen * dt);
      if (this._muzzle) this._muzzle.intensity = util.damp(this._muzzle.intensity, 0, 18, dt);

      // camera sync
      if (this._camera) {
        this._camera.position.set(this.x, this.eyeY, this.z);
        this._camera.rotation.y = this.yaw;
        this._camera.rotation.x = this.pitch + this.recoil * 0.04;
      }
      // viewmodel bob + recoil
      const wg = this._weapons[this.weaponIdx];
      if (wg) {
        wg.position.x = 0.26 + Math.cos(this.bobPhase) * 0.012;
        wg.position.y = -0.22 + this.bob + this.switchT * 0.2;
        wg.position.z = -0.55 + this.recoil * 0.12;
        wg.rotation.x = this.recoil * 0.3 - this.switchT * 0.5;
        if (wg.userData.flash) wg.userData.flash.visible = this.recoil > 0.6;
      }
    },

    // P1-9 武器层数解锁判定（契约 R2_SPEC §2.4）：无 Game 或未定义 level（菜单/纯模块测试）视为已解锁
    isUnlocked(i) {
      const w = CFG.WEAPONS[i];
      if (!w || !w.unlockLevel) return true;
      if (!NB.Game || !NB.Game.level) return true;
      return NB.Game.level >= w.unlockLevel;
    },
    // P1-9：返回 boolean（成功 true / 拒绝 false，兼容旧调用者——现无调用者依赖返回值）
    switchTo(i) {
      if (i === this.weaponIdx || i < 0 || i >= CFG.WEAPONS.length) return false;
      const w = CFG.WEAPONS[i];
      if (!this.isUnlocked(i)) {
        if (NB.HUD && NB.HUD.toast) NB.HUD.toast('⚠ ' + w.name + ' 需抵达数据层 ' + w.unlockLevel + ' 解锁', '#ff0');
        if (NB.Audio && NB.Audio.sfx) NB.Audio.sfx.empty();
        return false;
      }
      this.weaponIdx = i; this._showWeapon(i); this.switchT = 1; NB.Audio.sfx.empty();
      return true;
    },
    toggleFlash() { this.flashOn = !this.flashOn; if (this._flashlight) this._flashlight.visible = this.flashOn; },
    reload() {
      const ws = this.weaponState[this.weaponIdx], w = CFG.WEAPONS[this.weaponIdx];
      if (ws.reload > 0 || ws.ammo >= NB.Perks.effectiveMag(w) || (ws.reserve !== Infinity && ws.reserve <= 0)) return;
      ws.reload = (w.key === 'shotgun' ? 0.95 : 0.7) * NB.Perks.k.reloadMul; NB.Audio.sfx.reload();
    },

    tryShoot() {
      if (!this.alive) return;   // P1-10 死亡瞬间拦截射击（契约：alive=false 后直接 return，已实现并锁定）
      const ws = this.weaponState[this.weaponIdx], w = CFG.WEAPONS[this.weaponIdx];
      if (ws.cd > 0 || ws.reload > 0) return;
      if (ws.ammo <= 0) { NB.Audio.sfx.empty(); this.reload(); return; }
      ws.ammo--; ws.cd = w.fireRate * NB.Perks.k.fireRateMul;
      if (NB.Game && NB.Game.stats) NB.Game.stats.shotsFired++;   // 结算统计（DESIGN §5.3）
      this.recoil = Math.min(1.4, this.recoil + (w.key === 'shotgun' ? 1.0 : 0.5));
      NB.Audio.sfx.shoot(w.key);
      if (this._muzzle) { this._muzzle.color.setHex(w.color); this._muzzle.intensity = 3; }
      // muzzle particles at gun tip
      const mx = this.x + util.forward(this.yaw)[0] * 0.6;
      const mz = this.z + util.forward(this.yaw)[1] * 0.6;
      NB.Entities.Particles.spawn(mx, this.eyeY - 0.1, mz, w.color, 7, { speed: 2, life: 0.16, up: 0.5 });

      // hitscan pellets — 3D cone spread (FOV-independent; fixes shotgun/smg missing)
      const THREE = T();
      if (THREE && this._camera) {
        const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
        this._camera.getWorldDirection(fwd);
        right.setFromMatrixColumn(this._camera.matrixWorld, 0);
        up.setFromMatrixColumn(this._camera.matrixWorld, 1);
        const origin = new THREE.Vector3(this.x, this.eyeY, this.z);
        const tanS = Math.tan(w.spread);
        for (let p = 0; p < w.pellets; p++) {
          const rr = tanS * Math.sqrt(Math.random());   // uniform within cone
          const a = Math.random() * Math.PI * 2;
          const dir = fwd.clone()
            .add(right.clone().multiplyScalar(Math.cos(a) * rr))
            .add(up.clone().multiplyScalar(Math.sin(a) * rr))
            .normalize();
          this._firePelletDir(origin, dir, w);
        }
      }
    },

    _firePelletDir(origin, dir, w) {
      const THREE = T(); if (!THREE || !this._camera) return;
      this._ray.set(origin, dir);
      this._ray.far = w.range;
      this._ray.camera = this._camera;
      const enemies = NB.Enemies.hitMeshes();
      if (enemies.length) {
        const hits = this._ray.intersectObjects(enemies, true);
        if (hits.length) {
          // P1-1 穿透：w.pierce>0 时沿 hits 继续命中后续敌人（伤害 ×0.7/次）；同一敌人只结算一次
          let pierce = w.pierce || 0, dmgMul = 1, applied = false;
          const seen = new Set();
          for (const hit of hits) {
            let o = hit.object;
            while (o && !o.userData.enemyRef) o = o.parent;
            const en = o && o.userData.enemyRef;
            if (!en || !en.alive || seen.has(en)) continue;
            seen.add(en);
            let d = w.dmg * NB.Perks.k.dmgMul * dmgMul; const crit = Math.random() < NB.Perks.k.crit; if (crit) d *= 2;
            NB.Enemies.damage(en, d, hit.point, crit);
            applied = true;
            if (pierce <= 0) break;
            pierce--; dmgMul *= 0.7;
          }
          if (applied) return;
        }
      }
      // wall impact along pellet horizontal direction
      const pa = Math.atan2(dir.z, dir.x);
      const wd = NB.World.raycast(this.x, this.z, pa, w.range);
      if (wd < w.range) {
        NB.Entities.Particles.spawn(this.x + Math.cos(pa) * wd, this.eyeY + dir.y * wd * 0.4, this.z + Math.sin(pa) * wd, w.color, 5, { speed: 2, life: 0.28 });
      }
    },

    hurt(dmg) {
      if (!this.alive || this.hurtT > 0.25) return;
      this.hurtT = 0.4;
      let rem = dmg;
      if (this.shield > 0) { const a = Math.min(this.shield, rem); this.shield -= a; rem -= a; }
      this.hp -= rem;
      NB.Audio.sfx.hurt();
      if (NB.HUD) NB.HUD.flashDamage();
      if (this.hp <= 0) { this.hp = 0; this.alive = false; if (NB.Game) NB.Game.onPlayerDead(); }
    },
    heal(n) { this.hp = Math.min(NB.Perks.maxHp(), this.hp + n); },
    addShield(n) { this.shield = Math.min(NB.Perks.maxShield(), this.shield + n); },
    addAmmo(slot, n) { const ws = this.weaponState[slot]; if (!ws) return; if (ws.reserve !== Infinity) ws.reserve += n; },
  };

  NB.Player = Player;
})(window.NB = window.NB || {});
