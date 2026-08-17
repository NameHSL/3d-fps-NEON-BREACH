/* ============================================================
   nb.hud.js — DOM HUD + canvas crosshair/minimap + overlay menus
   Boss 血条 / 胜利结算 / 暂停面板 / 引导 / 命中反馈 / 低血警示 / 连杀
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
      this._hitT = 0; this._hitCrit = false; this._bossFrac = null; this._lowHp = false; this._lowT = 0;
      // Boss 血条（契约 DESIGN §5.1：showBossBar/hideBossBar；隐藏态预埋）
      const bb = document.createElement('div');
      bb.id = 'bossBar';
      bb.style.cssText = 'position:absolute;top:64px;left:50%;transform:translateX(-50%);width:min(560px,60vw);display:none;z-index:8;';
      bb.innerHTML =
        '<div style="display:flex;justify-content:space-between;font-size:13px;color:#f55;text-shadow:0 0 10px #f55;">' +
          '<span id="bossName">歼灭者</span><span id="bossPct">100%</span></div>' +
        '<div style="height:10px;background:rgba(0,0,0,.55);border:1px solid #f55;position:relative;overflow:hidden;">' +
          '<div id="bossFill" style="height:100%;width:100%;background:linear-gradient(90deg,#f55,#ff0);"></div>' +
          '<div style="position:absolute;inset:0;display:flex;">' +
            '<div style="flex:1;border-right:2px solid rgba(0,0,0,.6);"></div>' +
            '<div style="flex:1;border-right:2px solid rgba(0,0,0,.6);"></div>' +
            '<div style="flex:1;"></div></div></div>' +
        '<div id="bossPhase" style="display:flex;justify-content:space-between;margin-top:2px;font-size:10px;color:#f88;">' +
          '<span>PHASE I</span><span>PHASE II</span><span>PHASE III</span></div>';
      hud.appendChild(bb);
      el.bossBar = document.getElementById('bossBar');
      el.bossName = document.getElementById('bossName');
      el.bossPct = document.getElementById('bossPct');
      el.bossFill = document.getElementById('bossFill');
      el.bossPhase = document.getElementById('bossPhase');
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

    // floating gain text at a world position (pickups / damage numbers)
    pickupFloat(x, y, z, text, color, big) {
      this._floats.push({ x, y, z, text, color, big: !!big, t: 0, dur: 1.5 });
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

    // P1-12 色盲：HUD 颜色经 NB.Palette.css 映射（mode 读 Settings.values.palette）
    _css(hex) {
      const sv = NB.Settings && NB.Settings.values;
      const mode = sv && sv.palette != null ? sv.palette : 0;
      return (NB.Palette && NB.Palette.css) ? NB.Palette.css(hex, mode) : '#' + hex.toString(16).padStart(6, '0');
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
      // P1-12 色盲：HP/SH 条与脉冲阴影色经 Palette 映射
      const hpCol = this._css(0x0f6), hpColL = this._css(0xf33), shCol = this._css(0x0af);
      if (this._pulse.hp > 0) { this._pulse.hp -= _fdt; el.hp.style.boxShadow = '0 0 30px 8px ' + hpCol; }
      else el.hp.style.boxShadow = '0 0 10px ' + hpCol;
      if (this._pulse.sh > 0) { this._pulse.sh -= _fdt; el.sh.style.boxShadow = '0 0 24px 6px ' + shCol; }
      else el.sh.style.boxShadow = '0 0 8px ' + shCol;
      if (this._pulse.ammo > 0) { this._pulse.ammo -= _fdt; el.ammo.style.textShadow = '0 0 20px currentColor, 0 0 34px currentColor'; }
      else el.ammo.style.textShadow = '0 0 10px currentColor';
      if (this._hitT > 0) this._hitT -= _fdt;
      const maxHp = (NB.Perks && NB.Perks.maxHp) ? NB.Perks.maxHp() : CFG.PLAYER.maxHp;
      el.hp.style.width = util.clamp(P.hp / maxHp * 100, 0, 100) + '%';
      el.hp.style.background = P.hp > 30 ? hpCol : hpColL;
      el.hpT.textContent = Math.ceil(P.hp);
      el.sh.style.width = util.clamp(P.shield, 0, 100) + '%';
      el.sh.style.background = shCol;
      el.shT.textContent = Math.ceil(P.shield);
      el.score.textContent = NB.Game.score;
      el.layer.textContent = 'DATA LAYER ' + NB.Game.level;
      el.kill.textContent = '幽灵 ' + NB.Enemies.killed + ' / ' + NB.Enemies.total;
      // 低血量警示（ART §4.3）：边沿红晕 + 心跳音
      const low = P.hp / maxHp <= 0.3;
      if (document.body && document.body.classList) {
        if (low && !this._lowHp) { document.body.classList.add('lowHp'); this._lowHp = true; }
        else if (!low && this._lowHp) { document.body.classList.remove('lowHp'); this._lowHp = false; }
      }
      if (low) {
        this._lowT -= _fdt;
        if (this._lowT <= 0) {
          this._lowT = 0.9;
          if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.lowHp) NB.Audio.sfx.lowHp();
        }
      } else this._lowT = 0;
      // weapon info
      const w = CFG.WEAPONS[P.weaponIdx], ws = P.weaponState[P.weaponIdx];
      if (w && ws) {
        el.wpn.textContent = w.name;
        el.wpn.style.color = '#' + w.color.toString(16).padStart(6, '0');
        el.ammo.textContent = ws.reload > 0 ? '装弹中…' : (ws.ammo + (ws.reserve === Infinity ? ' / ∞' : ' / ' + ws.reserve));
        el.ammo.style.color = '#' + w.color.toString(16).padStart(6, '0');
      }
      // slots highlight + P1-9 锁态：未解锁槽位显示 🔒（textContent 替换数字）+ 灰化边框 + title
      Array.prototype.forEach.call(el.slots.children, (d, i) => {
        const w = CFG.WEAPONS[i];
        const col = '#' + w.color.toString(16).padStart(6, '0');
        const unlocked = !NB.Player.isUnlocked || NB.Player.isUnlocked(i);
        if (!unlocked) {
          d.textContent = '🔒';
          d.title = '数据层 ' + w.unlockLevel + ' 解锁';
          d.style.borderColor = 'rgba(150,150,150,.4)';
          d.style.background = 'rgba(0,0,0,.3)';
          d.style.color = 'rgba(170,170,170,.55)';
        } else {
          if (d.textContent === '🔒') d.textContent = (i + 1);   // 解锁后恢复数字（data-i 结构不变）
          d.title = '';
          d.style.borderColor = col;
          d.style.background = i === P.weaponIdx ? col : 'rgba(0,0,0,.3)';
          d.style.color = i === P.weaponIdx ? '#000' : col;
        }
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
      const cx = W / 2, cy = H / 2;
      const sv = NB.Settings && NB.Settings.values;
      const mode = sv && sv.crosshair != null ? sv.crosshair : 0;   // 0 十字 / 1 圆点 / 2 无（ART §4.1）
      // 命中反馈：_hitT>0 时准星/刻线闪白，暴击闪金
      const hit = this._hitT > 0;
      const baseCol = '#' + CFG.WEAPONS[P.weaponIdx].color.toString(16).padStart(6, '0');
      const col = hit ? (this._hitCrit ? '#ffd700' : '#ffffff') : baseCol;
      let spread = 4 + P.recoil * 16;
      if (hit) spread += this._hitT * 40;
      if (mode !== 2) {
        c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 8;
        if (mode === 0) {
          c.beginPath();
          c.moveTo(cx, cy - 4); c.lineTo(cx, cy - 4 - spread);
          c.moveTo(cx, cy + 4); c.lineTo(cx, cy + 4 + spread);
          c.moveTo(cx - 4, cy); c.lineTo(cx - 4 - spread, cy);
          c.moveTo(cx + 4, cy); c.lineTo(cx + 4 + spread, cy);
          c.stroke();
        } else {   // 圆点准星
          c.beginPath(); c.arc(cx, cy, 3 + spread * 0.4, 0, Math.PI * 2); c.stroke();
        }
        c.shadowBlur = 0;
        c.fillStyle = col; c.fillRect(cx - 1.5, cy - 1.5, 3, 3);
      }
      // hitmarker：4 条对角短刻线，随 _hitT 收缩（ART §4.2）
      if (hit) {
        const k = this._hitT / 0.18;
        const len = 4 + k * 5;
        c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 8;
        c.beginPath();
        for (let q = 0; q < 4; q++) {
          const a = q * Math.PI / 2 + Math.PI / 4;
          const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
          c.moveTo(cx + dx * 0.4, cy + dy * 0.4);
          c.lineTo(cx + dx, cy + dy);
        }
        c.stroke(); c.shadowBlur = 0;
      }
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
      // P1-12 色盲：高/低/精英条色与边框经 Palette 映射
      const barHi = this._css(0x19ff9c), barLo = this._css(0xff3344), barEl = this._css(0xffe600), barBd = this._css(0x0ff);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (const e of NB.Enemies.list) {
        if (!e.alive || e.type === 'boss') continue;   // Boss 走顶部大血条，不画头顶小条（ART §4.4）
        const d = util.dist(e.x, e.z, P.x, P.z);
        if (d > 24 || d < 0.4) continue;
        if (!NB.World.lineOfSight(P.x, P.z, e.x, e.z)) continue;   // hide bars behind walls
        v.set(e.x - P.x, e.y - P.eyeY, e.z - P.z);
        // project head point
        this._v3.set(e.x, e.y + (e.defScale || 0.5) * 0.95, e.z);
        this._v3.project(cam);
        if (this._v3.z > 1) continue;            // behind camera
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
        c.fillStyle = frac > 0.4 ? (e.elite ? barEl : barHi) : barLo;
        c.fillRect(sx - bw / 2, top, bw * frac, bh);
        c.strokeStyle = e.elite ? barEl : barBd; c.lineWidth = 1;
        c.strokeRect(sx - bw / 2, top, bw, bh);
        if (e.elite) { c.fillStyle = barEl; c.font = 'bold 12px Courier New'; c.fillText('★', sx, top - 7); }
        if (e.elite || d < 8) { c.fillStyle = '#fff'; c.font = '10px Courier New'; c.fillText(Math.ceil(e.hp), sx, top - (e.elite ? 18 : 8)); }
        c.globalAlpha = 1;
      }
    },

    // floating pickup gain text / damage numbers: project world pos to screen, rise & fade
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
        c.font = 'bold ' + Math.round((f.big ? 19 : 15) + (1 - k) * 5) + 'px Courier New';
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
      const palette = (NB.World && NB.World.palette) || [0x00e6ff, 0xff2bd6, 0x8a5cff, 0xffae00, 0x19ff9c];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const v = NB.World.grid[y][x];
        if (v > 0) { const col = palette[(v - 1) % palette.length]; c.fillStyle = 'rgba(' + ((col >> 16) & 255) + ',' + ((col >> 8) & 255) + ',' + (col & 255) + ',0.85)'; c.fillRect(ox + x * cell, oy + y * cell, cell, cell); }
      }
      // pickups
      for (const pk of NB.Entities.Pickups.list) {
        const cc = { health: '#19ff9c', ammo: '#ffe600', shield: '#1fa6ff' }[pk.kind];
        c.fillStyle = cc; c.fillRect(ox + (pk.x / NB.World.CELL) * cell - 1, oy + (pk.z / NB.World.CELL) * cell - 1, 3, 3);
      }
      // nearby enemies (Boss 恒显示红点，无视距离 — LEVEL_DESIGN §4.4)
      for (const e of NB.Enemies.list) {
        if (!e.alive) continue;
        const boss = e.type === 'boss';
        if (!boss && util.dist(e.x, e.z, P.x, P.z) >= 10) continue;
        const def = CFG.ENEMIES[e.type];
        if (!def) continue;
        c.fillStyle = '#' + def.color.toString(16).padStart(6, '0');
        const s = boss ? 2 : 1;
        c.fillRect(ox + (e.x / NB.World.CELL) * cell - s, oy + (e.z / NB.World.CELL) * cell - s, s * 2 + 1, s * 2 + 1);
      }
      // player
      const px = ox + (P.x / NB.World.CELL) * cell, py = oy + (P.z / NB.World.CELL) * cell;
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px, py, 2.4, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath();
      c.moveTo(px, py); c.lineTo(px + util.forward(P.yaw)[0] * 9, py + util.forward(P.yaw)[1] * 9); c.stroke();
    },

    /* ---------------- Boss 血条（契约 DESIGN §5.1） ---------------- */
    showBossBar(hp, max, name) {
      if (!el.bossBar) return;
      el.bossBar.style.display = 'block';
      const frac = max > 0 ? util.clamp(hp / max, 0, 1) : 0;
      el.bossFill.style.width = (frac * 100) + '%';
      el.bossPct.textContent = Math.round(frac * 100) + '%';
      if (name) el.bossName.textContent = name;
      // 转阶段检测（66%/33%）：跨阈值 → 血条闪烁 + 阶段格高亮
      const prev = this._bossFrac;
      if (prev != null) {
        if (frac < 0.66 && prev >= 0.66) this._bossPhaseFlash();
        else if (frac < 0.33 && prev >= 0.33) this._bossPhaseFlash();
      }
      this._bossFrac = frac;
      const ph = frac > 0.66 ? 0 : frac > 0.33 ? 1 : 2;
      const spans = el.bossPhase ? el.bossPhase.children : [];
      Array.prototype.forEach.call(spans, (sp, i) => {
        sp.style.color = i === ph ? '#fff' : '';
        sp.style.textShadow = i === ph ? '0 0 8px #f55' : '';
      });
    },
    hideBossBar() {
      if (el.bossBar) { el.bossBar.style.display = 'none'; this._bossFrac = null; }
    },
    _bossPhaseFlash() {
      if (!el.bossBar) return;
      el.bossBar.classList.add('bossPhaseFlash');
      clearTimeout(this._bpf); this._bpf = setTimeout(() => { if (el.bossBar) el.bossBar.classList.remove('bossPhaseFlash'); }, 800);
    },

    /* ---------------- 命中反馈（ART §4.2） ---------------- */
    hitmark(crit) { this._hitT = 0.18; this._hitCrit = !!crit; },
    dmgNumber(x, y, z, dmg, crit) {
      const sv = NB.Settings && NB.Settings.values;
      if (sv && sv.dmgNumbers === 0) return;   // 开关：0=关
      this.pickupFloat(x, y, z, '' + Math.round(dmg), crit ? '#ffd700' : '#ffffff', crit);
    },
    killStreak(n) {
      if (n < 2) { if (this._streakTxt) this._streakTxt.style.display = 'none'; return; }
      if (!this._streakTxt) {
        const t = document.createElement('div');
        t.id = 'streakTxt';
        t.style.cssText = 'position:absolute;right:18px;top:64px;color:#ffd700;font-size:15px;text-shadow:0 0 10px #ffd700;z-index:8;';
        (document.getElementById('hud') || document.body).appendChild(t);
        this._streakTxt = t;
      }
      this._streakTxt.textContent = '×' + n;
      this._streakTxt.style.display = 'block';
      const names = { 2: '双杀', 3: '三连杀', 4: '四连杀', 5: '狂怒连杀', 7: '屠杀盛宴', 10: '灭世机器' };
      const nm = names[n];
      if (nm) {
        this.toast(nm, '#ffd700');
        if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.streak) NB.Audio.sfx.streak(n);
      }
    },

    /* ---------------- 统计行组件（P1-3 / ART §4.8，胜利/死亡共用） ---------------- */
    _statRows(s) {
      s = s || {};
      const mins = Math.floor((s.timeSec || 0) / 60);
      const secs = Math.round((s.timeSec || 0) % 60);
      const timeStr = mins + ':' + (secs < 10 ? '0' : '') + secs;
      let perkHTML = '';
      if (NB.Perks && NB.Perks.list) {
        perkHTML = NB.Perks.list().map(x => x.def.icon + ' ' + x.def.name + (x.count > 1 ? '×' + x.count : '')).join(' · ');
      }
      return '数据层 <b>' + (s.layersCleared || 0) + '</b> · 得分 <b>' + (s.score || 0) + '</b> · 击杀 <b>' + (s.kills || 0) + '</b> · 用时 <b>' + timeStr + '</b>' +
        (perkHTML ? '<div style="margin-top:8px;font-size:12px;color:#9cf;">强化：' + perkHTML + '</div>' : '');
    },
    showStats(panelEl, stats) {
      if (!panelEl) return;
      panelEl.innerHTML = this._statRows(stats || {});
    },

    /* ---------------- 胜利结算（契约 DESIGN §5.3） ---------------- */
    showVictory(stats, isRecord) {
      const s = stats || {};
      overlay.classList.remove('hidden');
      overlay.innerHTML =
        '<div class="glow-title" style="color:#ffd700;text-shadow:0 0 12px #ffd700,0 0 30px #ffd700,0 0 60px #f80,0 0 95px #f80;">网格突破</div>' +
        '<div class="subtitle" style="color:#ffd700;">VICTORY · 数据网格已净化</div>' +
        '<div class="panel" id="statsPanel">' + this._statRows(s) + '</div>' +
        (isRecord ? '<div class="record">★ 新纪录 ' + s.score + '</div>' : '') +
        '<div style="display:flex;gap:16px;margin-top:20px;">' +
          '<button class="btn" id="ovAgain">再来一局</button>' +
          '<button class="btn" id="ovMenu">回主菜单</button>' +
        '</div>' +
        '<div style="margin-top:16px;"><button id="ovSet" style="background:none;border:1px solid #0ff;color:#0ff;padding:8px 24px;border-radius:22px;cursor:pointer;font-family:inherit;font-size:14px;letter-spacing:2px;">⚙ 设置</button></div>';
      const ag = document.getElementById('ovAgain'); if (ag) ag.onclick = () => this._btnRestart();
      const mn = document.getElementById('ovMenu'); if (mn) mn.onclick = () => this._btnToMenu();
      const sb = document.getElementById('ovSet'); if (sb) sb.onclick = () => NB.Settings.open();
    },

    /* ---------------- 暂停面板（契约 DESIGN §5.7 / ART §4.7） ---------------- */
    showPauseMenu(handlers) {
      const h = handlers || {};
      overlay.classList.remove('hidden');
      overlay.innerHTML =
        '<div class="glow-title" style="font-size:clamp(30px,6vw,64px);">已暂停</div>' +
        '<div class="subtitle">PAUSED · 系统挂起</div>' +
        '<div class="pausePanel">' +
          '<button class="btn-sm" id="pResume">继续 ▶</button>' +
          '<button class="btn-sm" id="pSet">⚙ 设置</button>' +
          '<button class="btn-sm" id="pRestart">重新开始本局</button>' +
          '<button class="btn-sm" id="pMenu">返回主菜单</button>' +
        '</div>';
      const bind = (id, fn, fb) => { const b = document.getElementById(id); if (b) b.onclick = () => { const f = fn || fb; if (f) f(); }; };
      bind('pResume', h.resume);
      bind('pSet', h.settings, () => NB.Settings.open());
      bind('pRestart', h.restart, () => this._btnRestart());
      bind('pMenu', h.toMenu, () => this._btnToMenu());
    },

    /* ---------------- 新手引导（契约 DESIGN §5.7 / ART §4.9） ---------------- */
    showTutorialStep(i) {
      const steps = [
        'WASD 移动 · 鼠标转向',
        '鼠标左键 射击 · R 装弹',
        '靠近拾取 能量晶核 / 弹药 / 护盾',
        '清空本层 → 选择一项强化注入',
        '⚠ 警告：检测到 Boss 信号 · 优先集火',
      ];
      const s = steps[i] || steps[0];
      if (!this._tutEl) {
        const t = document.createElement('div');
        t.id = 'tutorialTip';
        t.style.cssText = 'position:absolute;bottom:84px;left:50%;transform:translateX(-50%);z-index:8;background:rgba(2,6,20,.85);border:1px solid #0ff;color:#cff;padding:8px 22px;border-radius:20px;font-size:14px;letter-spacing:2px;box-shadow:0 0 18px rgba(0,255,255,.35);pointer-events:none;transition:opacity .3s;';
        (document.getElementById('hud') || document.body).appendChild(t);
        this._tutEl = t;
      }
      this._tutEl.textContent = '▸ ' + s;
      this._tutEl.style.opacity = '1';
      clearTimeout(this._tutT);
      this._tutT = setTimeout(() => { if (this._tutEl) this._tutEl.style.opacity = '0'; }, 3500);
    },
    hideTutorial() { if (this._tutEl) this._tutEl.style.opacity = '0'; },

    _btnRestart() {
      const g = NB.Game;
      if (g && g.restartRun) g.restartRun();
      else if (g && g.startGame) g.startGame();
    },
    _btnToMenu() {
      const g = NB.Game;
      if (g && g.toMenu) g.toMenu();
      else if (g && g.startGame) g.startGame();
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
      overlay.querySelectorAll('.perkCard').forEach((b, i) => {
        b.onclick = () => onPick(b.dataset.id);
        // 升级卡入场动画（ART §4.6）：错峰飞入，hover 交给 CSS 类
        b.style.animation = 'cardIn .5s cubic-bezier(.2,1.4,.4,1) both';
        b.style.animationDelay = (i * 0.08) + 's';
      });
      const sk = document.getElementById('ovSkip'); if (sk) sk.onclick = onSkip;
      const sb = document.getElementById('ovSet2'); if (sb) sb.onclick = () => NB.Settings.open();
    },
    hideOverlay() { overlay.classList.add('hidden'); },
    getMsg() { return msgEl; },
  };

  NB.HUD = HUD;
})(window.NB = window.NB || {});
