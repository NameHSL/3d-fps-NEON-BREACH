/* ============================================================
   nb.hud.js — DOM HUD + canvas crosshair/minimap + overlay menus
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  let hud, fx, fxC, dmgFlash, overlay, msgEl;
  let el = {};

  const HUD = {
    init() {
      hud = document.getElementById('hud');
      dmgFlash = document.getElementById('damageFlash');
      overlay = document.getElementById('overlay');
      msgEl = document.getElementById('msg');
      hud.innerHTML =
        '<canvas id="hudFx" style="position:absolute;inset:0;width:100%;height:100%;"></canvas>' +
        '<div id="barWrap" style="position:absolute;left:18px;top:16px;">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<span style="color:#0f6;font-size:14px;">HP</span>' +
            '<div style="width:220px;height:16px;background:rgba(0,0,0,.5);border:1px solid #0f6;">' +
              '<div id="hpBar" style="width:100%;height:100%;background:#0f6;box-shadow:0 0 10px #0f6;"></div></div>' +
            '<span id="hpTxt" style="color:#cff;font-size:13px;">100</span>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;margin-top:5px;">' +
            '<span style="color:#0af;font-size:12px;">SH</span>' +
            '<div style="width:160px;height:10px;background:rgba(0,0,0,.5);border:1px solid #0af;">' +
              '<div id="shBar" style="width:0%;height:100%;background:#0af;box-shadow:0 0 8px #0af;"></div></div>' +
            '<span id="shTxt" style="color:#9cf;font-size:12px;">0</span>' +
          '</div>' +
        '</div>' +
        '<div style="position:absolute;right:18px;top:14px;text-align:right;">' +
          '<div id="scoreTxt" style="color:#0ff;font-size:24px;font-weight:bold;text-shadow:0 0 10px #0ff;">0</div>' +
          '<div id="layerTxt" style="color:#f0f;font-size:13px;">DATA LAYER 1</div>' +
          '<div id="killTxt" style="color:#aef;font-size:12px;">幽灵 0 / 0</div>' +
        '</div>' +
        '<div style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);text-align:center;">' +
          '<div id="ammoTxt" style="color:#fff;font-size:26px;font-weight:bold;text-shadow:0 0 10px currentColor;">14</div>' +
          '<div id="wpnTxt" style="font-size:14px;margin-top:2px;">脉冲手枪</div>' +
        '</div>' +
        '<div id="slots" style="position:absolute;left:18px;bottom:14px;display:flex;gap:6px;"></div>' +
        '<div id="toast" style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:30px;color:#fff;text-shadow:0 0 16px #0ff;opacity:0;transition:opacity .3s;"></div>' +
        '<div id="dbgTxt" style="position:absolute;left:18px;top:62px;font-size:11px;color:#0fa;line-height:1.5;white-space:pre;pointer-events:none;"></div>' +
        '<div id="perksStrip" style="position:absolute;left:18px;top:96px;display:flex;gap:4px;flex-wrap:wrap;max-width:230px;"></div>';
      fx = document.getElementById('hudFx');
      fxC = fx.getContext('2d');
      el.hp = document.getElementById('hpBar'); el.hpT = document.getElementById('hpTxt');
      el.sh = document.getElementById('shBar'); el.shT = document.getElementById('shTxt');
      el.score = document.getElementById('scoreTxt'); el.layer = document.getElementById('layerTxt'); el.kill = document.getElementById('killTxt');
      el.ammo = document.getElementById('ammoTxt'); el.wpn = document.getElementById('wpnTxt');
      el.slots = document.getElementById('slots'); el.toast = document.getElementById('toast');
      el.dbg = document.getElementById('dbgTxt'); this._dbgOn = true;
      el.perks = document.getElementById('perksStrip');
      this._floats = []; this._pulse = { hp: 0, sh: 0, ammo: 0 }; this._lastUpT = 0; this._lastFxT = 0;
      // build weapon slots
      el.slots.innerHTML = CFG.WEAPONS.map((w, i) =>
        '<div data-i="' + i + '" style="width:42px;height:26px;border:2px solid #' + w.color.toString(16).padStart(6, '0') + ';color:#' + w.color.toString(16).padStart(6, '0') + ';display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:bold;background:rgba(0,0,0,.3);">' + (i + 1) + '</div>'
      ).join('');
      this.resize();
    },

    resize() {
      if (!fx) return;
      fx.width = window.innerWidth; fx.height = window.innerHeight;
    },
    toggleDebug() { this._dbgOn = !this._dbgOn; if (el.dbg) el.dbg.style.display = this._dbgOn ? 'block' : 'none'; },

    // floating gain text at a world position (pickups)
    pickupFloat(x, y, z, text, color) {
      this._floats.push({ x, y, z, text, color, t: 0, dur: 1.5 });
      if (this._floats.length > 24) this._floats.shift();
    },
    // make the matching HUD bar/text glow briefly
    pulseBar(kind) {
      if (kind === 'health') this._pulse.hp = 0.8;
      else if (kind === 'shield') this._pulse.sh = 0.8;
      else if (kind === 'ammo') this._pulse.ammo = 0.8;
    },

    toast(txt, color) {
      if (!el.toast) return;
      el.toast.textContent = txt; el.toast.style.color = color || '#fff';
      el.toast.style.opacity = '1';
      clearTimeout(this._tt); this._tt = setTimeout(() => { el.toast.style.opacity = '0'; }, 1200);
    },

    flashDamage() {
      if (!dmgFlash) return;
      dmgFlash.style.opacity = '0.9';
      clearTimeout(this._df); this._df = setTimeout(() => { dmgFlash.style.opacity = '0'; }, 120);
    },

    update() {
      const P = NB.Player; if (!P) return;
      // decay pickup pulses (bar glow)
      const _nowU = performance.now();
      const _fdt = this._lastUpT ? (_nowU - this._lastUpT) / 1000 : 0.016;
      this._lastUpT = _nowU;
      if (this._pulse.hp > 0) { this._pulse.hp -= _fdt; el.hp.style.boxShadow = '0 0 30px 8px #0f6'; }
      else el.hp.style.boxShadow = '0 0 10px #0f6';
      if (this._pulse.sh > 0) { this._pulse.sh -= _fdt; el.sh.style.boxShadow = '0 0 24px 6px #0af'; }
      else el.sh.style.boxShadow = '0 0 8px #0af';
      if (this._pulse.ammo > 0) { this._pulse.ammo -= _fdt; el.ammo.style.textShadow = '0 0 20px currentColor, 0 0 34px currentColor'; }
      else el.ammo.style.textShadow = '0 0 10px currentColor';
      el.hp.style.width = util.clamp(P.hp / CFG.PLAYER.maxHp * 100, 0, 100) + '%';
      el.hp.style.background = P.hp > 30 ? '#0f6' : '#f33';
      el.hpT.textContent = Math.ceil(P.hp);
      el.sh.style.width = util.clamp(P.shield, 0, 100) + '%';
      el.shT.textContent = Math.ceil(P.shield);
      el.score.textContent = NB.Game.score;
      el.layer.textContent = 'DATA LAYER ' + NB.Game.level;
      el.kill.textContent = '幽灵 ' + NB.Enemies.killed + ' / ' + NB.Enemies.total;
      const w = CFG.WEAPONS[P.weaponIdx], ws = P.weaponState[P.weaponIdx];
      el.wpn.textContent = w.name;
      el.wpn.style.color = '#' + w.color.toString(16).padStart(6, '0');
      el.ammo.textContent = ws.reload > 0 ? '装弹中…' : (ws.ammo + (ws.reserve === Infinity ? ' / ∞' : ' / ' + ws.reserve));
      el.ammo.style.color = '#' + w.color.toString(16).padStart(6, '0');
      // slots highlight
      Array.prototype.forEach.call(el.slots.children, (d, i) => {
        d.style.background = i === P.weaponIdx ? '#' + CFG.WEAPONS[i].color.toString(16).padStart(6, '0') : 'rgba(0,0,0,.3)';
        d.style.color = i === P.weaponIdx ? '#000' : '#' + CFG.WEAPONS[i].color.toString(16).padStart(6, '0');
      });
      // perks strip
      if (el.perks) {
        const list = NB.Perks.list();
        el.perks.innerHTML = list.map(x => '<span title="' + x.def.desc + '" style="font-size:13px;color:#0f6;border:1px solid #0f6;border-radius:6px;padding:1px 6px;background:rgba(0,40,20,.5);">' + x.def.icon + (x.count > 1 ? '×' + x.count : '') + '</span>').join('');
      }
      // diagnostic readout
      const tn = performance.now();
      if (!this._fpsT) this._fpsT = tn;
      this._fpsC = (this._fpsC || 0) + 1;
      if (tn - this._fpsT >= 500) { this._fps = Math.round(this._fpsC * 1000 / (tn - this._fpsT)); this._fpsT = tn; this._fpsC = 0; }
      if (el.dbg) {
        let s;
        try {
          s = 'FPS ' + (this._fps || 0) + '  meshes ' + (NB.World._meshes ? NB.World._meshes.length : '?') +
              '  grid ' + NB.World.gridW + 'x' + NB.World.gridH +
              '  cam ' + P.x.toFixed(1) + ',' + P.eyeY.toFixed(1) + ',' + P.z.toFixed(1) +
              '  yaw ' + ((P.yaw * 180 / Math.PI) | 0) + '°' +
              '  E ' + NB.Enemies.list.filter(e => e.alive).length + '/' + NB.Enemies.total;
        } catch (e) { s = 'dbg err: ' + e.message; }
        el.dbg.textContent = s;
      }
      this._drawFx(P);
    },

    _drawFx(P) {
      const c = fxC, W = fx.width, H = fx.height;
      c.clearRect(0, 0, W, H);
      // crosshair
      const cx = W / 2, cy = H / 2;
      const spread = 4 + P.recoil * 16;
      const col = '#' + CFG.WEAPONS[P.weaponIdx].color.toString(16).padStart(6, '0');
      c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 8;
      c.beginPath();
      c.moveTo(cx, cy - 4); c.lineTo(cx, cy - 4 - spread);
      c.moveTo(cx, cy + 4); c.lineTo(cx, cy + 4 + spread);
      c.moveTo(cx - 4, cy); c.lineTo(cx - 4 - spread, cy);
      c.moveTo(cx + 4, cy); c.lineTo(cx + 4 + spread, cy);
      c.stroke(); c.shadowBlur = 0;
      c.fillStyle = col; c.fillRect(cx - 1.5, cy - 1.5, 3, 3);
      this._enemyBars(P);
      this._pickupFloats();
      this._minimap(P);
    },

    // billboard health bars: project each enemy's head to screen
    _enemyBars(P) {
      const THREE = NB.THREE, cam = NB.Renderer && NB.Renderer.camera;
      if (!THREE || !cam) return;
      const c = fxC, W = fx.width, H = fx.height;
      if (!this._v3) this._v3 = new THREE.Vector3();
      const v = this._v3;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const e of NB.Enemies.list) {
        if (!e.alive) continue;
        const d = util.dist(e.x, e.z, P.x, P.z);
        if (d > 24 || d < 0.4) continue;
        if (!NB.World.lineOfSight(P.x, P.z, e.x, e.z)) continue;   // hide bars behind walls
        // is the enemy roughly in front? (dot of toEnemy with camera forward)
        v.set(e.x - P.x, e.y - P.eyeY, e.z - P.z);
        // project head point
        this._v3.set(e.x, e.y + (e.defScale || 0.5) * 0.95, e.z);
        this._v3.project(cam);
        if (this._v3.z > 1) continue;            // behind camera
        // front check via projected x within screen and depth positive
        const sx = (this._v3.x * 0.5 + 0.5) * W;
        const sy = (-this._v3.y * 0.5 + 0.5) * H;
        if (sx < -40 || sx > W + 40) continue;
        const bw = util.clamp(2600 / d, 22, 80);
        const bh = util.clamp(bw * 0.13, 3, 9);
        const frac = util.clamp(e.hp / e.maxHp, 0, 1);
        const top = sy - bh;
        c.globalAlpha = 0.9;
        c.fillStyle = 'rgba(0,0,0,0.6)';
        c.fillRect(sx - bw / 2, top, bw, bh);
        c.fillStyle = frac > 0.4 ? (e.elite ? '#ffe600' : '#19ff9c') : '#ff3344';
        c.fillRect(sx - bw / 2, top, bw * frac, bh);
        c.strokeStyle = e.elite ? '#ffe600' : '#0ff'; c.lineWidth = 1;
        c.strokeRect(sx - bw / 2, top, bw, bh);
        if (e.elite) { c.fillStyle = '#ffe600'; c.font = 'bold 12px Courier New'; c.fillText('★', sx, top - 7); }
        // small HP number for elites / when close
        if (e.elite || d < 8) { c.fillStyle = '#fff'; c.font = '10px Courier New'; c.fillText(Math.ceil(e.hp), sx, top - (e.elite ? 18 : 8)); }
        c.globalAlpha = 1;
      }
    },

    // floating pickup gain text: project world pos to screen, rise & fade
    _pickupFloats() {
      if (!this._floats || !this._floats.length) return;
      const THREE = NB.THREE, cam = NB.Renderer && NB.Renderer.camera;
      if (!THREE || !cam) return;
      const c = fxC, W = fx.width, H = fx.height;
      const now = performance.now();
      const dt = this._lastFxT ? (now - this._lastFxT) / 1000 : 0.016;
      this._lastFxT = now;
      if (!this._v3) this._v3 = new THREE.Vector3();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      this._floats = this._floats.filter(f => (f.t += dt) < f.dur);
      for (const f of this._floats) {
        const k = f.t / f.dur;
        this._v3.set(f.x, f.y + k * 1.1, f.z);
        this._v3.project(cam);
        if (this._v3.z > 1) continue;
        const sx = (this._v3.x * 0.5 + 0.5) * W;
        const sy = (-this._v3.y * 0.5 + 0.5) * H;
        c.globalAlpha = 1 - k;
        c.font = 'bold ' + Math.round(15 + (1 - k) * 5) + 'px Courier New';
        c.fillStyle = f.color;
        c.shadowColor = f.color; c.shadowBlur = 10;
        c.fillText(f.text, sx, sy);
        c.shadowBlur = 0;
      }
      c.globalAlpha = 1;
    },

    _minimap(P) {
      const c = fxC, W = NB.World.gridW, H = NB.World.gridH;
      const size = Math.min(window.innerWidth, window.innerHeight) * 0.2;
      const cell = size / Math.max(W, H);
      const ox = window.innerWidth - W * cell - 16, oy = 64;
      const palette = [0x00e6ff, 0xff2bd6, 0x8a5cff, 0xffae00, 0x19ff9c];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const v = NB.World.grid[y][x];
        if (v > 0) { const col = palette[(v - 1) % palette.length]; c.fillStyle = 'rgba(' + ((col >> 16) & 255) + ',' + ((col >> 8) & 255) + ',' + (col & 255) + ',0.85)'; c.fillRect(ox + x * cell, oy + y * cell, cell, cell); }
      }
      // pickups
      for (const pk of NB.Entities.Pickups.list) {
        const cc = { health: '#19ff9c', ammo: '#ffe600', shield: '#1fa6ff' }[pk.kind];
        c.fillStyle = cc; c.fillRect(ox + (pk.x / NB.World.CELL) * cell - 1, oy + (pk.z / NB.World.CELL) * cell - 1, 3, 3);
      }
      // nearby enemies
      for (const e of NB.Enemies.list) {
        if (!e.alive) continue;
        if (util.dist(e.x, e.z, P.x, P.z) < 10) {
          const def = CFG.ENEMIES[e.type];
          c.fillStyle = '#' + def.color.toString(16).padStart(6, '0');
          c.fillRect(ox + (e.x / NB.World.CELL) * cell - 1.5, oy + (e.z / NB.World.CELL) * cell - 1.5, 3, 3);
        }
      }
      // player
      const px = ox + (P.x / NB.World.CELL) * cell, py = oy + (P.z / NB.World.CELL) * cell;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px, py, 2.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(px, py); c.lineTo(px + util.forward(P.yaw)[0] * 9, py + util.forward(P.yaw)[1] * 9); c.stroke();
    },

    showOverlay(title, sub, bodyHTML, btnLabel, onBtn, intro) {
      overlay.classList.remove('hidden');
      overlay.innerHTML =
        '<div class="glow-title">' + title + '</div>' +
        '<div class="subtitle">' + sub + '</div>' +
        '<div class="panel">' + bodyHTML + '</div>' +
        '<button class="btn" id="ovBtn">' + btnLabel + '</button>' +
        '<div style="margin-top:16px;"><button id="ovSet" style="background:none;border:1px solid #0ff;color:#0ff;padding:8px 24px;border-radius:22px;cursor:pointer;font-family:inherit;font-size:14px;letter-spacing:2px;">⚙ 设置</button></div>' +
        (intro ? '<div class="hint">' + intro + '</div>' : '');
      const b = document.getElementById('ovBtn'); if (b && onBtn) b.onclick = onBtn;
      const sb = document.getElementById('ovSet'); if (sb) sb.onclick = () => NB.Settings.open();
    },
    showUpgradeChoices(level, score, cards, onPick, onSkip) {
      overlay.classList.remove('hidden');
      const cardsHTML = cards.map(c =>
        '<button class="perkCard" data-id="' + c.id + '" style="width:172px;min-height:172px;background:rgba(8,0,22,0.85);border:2px solid #0ff;border-radius:12px;color:#aef;cursor:pointer;font-family:inherit;padding:16px 12px;display:flex;flex-direction:column;align-items:center;gap:8px;">' +
          '<div style="font-size:42px;line-height:1;">' + c.icon + '</div>' +
          '<div style="color:#0ff;font-size:15px;font-weight:bold;text-shadow:0 0 8px #0ff;">' + c.name + '</div>' +
          '<div style="font-size:11px;color:#9cf;line-height:1.45;text-align:center;">' + c.desc + '</div>' +
        '</button>'
      ).join('');
      overlay.innerHTML =
        '<div class="glow-title" style="font-size:clamp(26px,5vw,52px);">LAYER ' + level + ' CLEARED</div>' +
        '<div class="subtitle">选择一项强化 · ROGUELITE</div>' +
        '<div style="color:#aef;margin:4px 0 14px;font-size:14px;">当前得分 <b style="color:#ff0;text-shadow:0 0 8px #ff0;">' + score + '</b> &nbsp;选择强化注入</div>' +
        '<div style="display:flex;gap:16px;flex-wrap:wrap;justify-content:center;">' + cardsHTML + '</div>' +
        '<button id="ovSkip" style="margin-top:20px;background:none;border:1px solid #666;color:#999;padding:8px 28px;border-radius:22px;cursor:pointer;font-family:inherit;font-size:13px;">跳过</button>' +
        '<div style="margin-top:14px;"><button id="ovSet2" style="background:none;border:1px solid #0ff;color:#0ff;padding:8px 24px;border-radius:22px;cursor:pointer;font-family:inherit;font-size:14px;">⚙ 设置</button></div>';
      overlay.querySelectorAll('.perkCard').forEach(b => {
        b.onclick = () => onPick(b.dataset.id);
        b.onmouseenter = () => { b.style.transform = 'scale(1.06)'; b.style.boxShadow = '0 0 26px #0ff'; b.style.borderColor = '#f0f'; };
        b.onmouseleave = () => { b.style.transform = ''; b.style.boxShadow = ''; b.style.borderColor = '#0ff'; };
      });
      const sk = document.getElementById('ovSkip'); if (sk) sk.onclick = onSkip;
      const sb = document.getElementById('ovSet2'); if (sb) sb.onclick = () => NB.Settings.open();
    },
    hideOverlay() { overlay.classList.add('hidden'); },
    getMsg() { return msgEl; },
  };

  NB.HUD = HUD;
})(window.NB = window.NB || {});
