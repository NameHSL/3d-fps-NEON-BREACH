/* ============================================================
   nb.settings.js — user settings (mouse/FOV/volume) with
   persistence + a neon settings overlay reachable from menus.
   ============================================================ */
(function (NB) {
  'use strict';
  // 契约 DESIGN §5.7：shake/crosshair/dmgNumbers/difficulty 字段先行
  //   difficulty 供 nb.enemies.js _diff() 缩放 hp/dmg；dmgNumbers/crosshair 由 HUD 实时读取
  const DEFAULTS = {
    mouseSens: 0.0022, invertX: false, invertY: false, fov: 76, volume: 0.45,
    shake: 1, crosshair: 0, dmgNumbers: 1, difficulty: 1,
    palette: 0,   // P1-12 色觉模式：0 正常 / 1 红绿 / 2 蓝黄
  };

  const Settings = {
    DEFAULTS,   // 契约 DESIGN §5.7：暴露默认值表（NB.Settings.DEFAULTS 供外部/测试读取）
    values: Object.assign({}, DEFAULTS),
    _root: null, _open: false, _els: {},

    init() {
      this.load();
      // P1-11 画质自动分档（无 UI；低配自动降级，标准档数值 = R1 现状）
      this.quality = NB.CFG.RENDER_QUALITY.detect({ dpr: window.devicePixelRatio, width: window.innerWidth, cores: navigator.hardwareConcurrency || 0 });
      // P1-12 色盲：加载后按持久化 palette 应用色板（契约 R2_SPEC §5.3）
      if (NB.Palette) NB.Palette.apply(this.values.palette || 0);
      this._buildUI();
      // apply persisted FOV/volume once engine is up (deferred)
      setTimeout(() => this.applyAll(), 0);
    },

    load() {
      try { const s = JSON.parse(localStorage.getItem('nb_settings') || '{}'); this.values = Object.assign({}, DEFAULTS, s); }
      catch (e) { this.values = Object.assign({}, DEFAULTS); }
    },
    save() { try { localStorage.setItem('nb_settings', JSON.stringify(this.values)); } catch (e) {} },

    applyAll() {
      if (NB.Renderer && NB.Renderer.camera) {
        NB.Renderer.camera.fov = this.values.fov;
        NB.Renderer.camera.updateProjectionMatrix();
      }
      if (NB.Audio && NB.Audio.setVolume) NB.Audio.setVolume(this.values.volume);
      // P1-12 色盲：应用末尾同步色板（契约 R2_SPEC §5.3）
      if (NB.Palette) NB.Palette.apply(this.values.palette || 0);
    },

    open() {
      if (!this._root) return;
      this._syncInputs();
      this._root.style.display = 'flex';
      this._open = true;
    },
    close() { if (this._root) this._root.style.display = 'none'; this._open = false; },
    toggle() { this._open ? this.close() : this.open(); },

    _buildUI() {
      const root = document.createElement('div');
      root.id = 'nbSettings';
      root.style.cssText = 'position:fixed;inset:0;z-index:30;display:none;align-items:center;justify-content:center;background:rgba(2,0,10,0.93);font-family:Courier New,monospace;';
      root.innerHTML =
        '<div style="background:rgba(8,0,22,0.96);border:2px solid #0ff;border-radius:14px;padding:26px 32px;min-width:380px;max-width:92vw;box-shadow:0 0 40px rgba(0,255,255,.3);">' +
          '<div style="color:#0ff;font-size:24px;font-weight:bold;letter-spacing:3px;margin-bottom:6px;text-shadow:0 0 12px #0ff;">⚙ 设置</div>' +
          '<div style="color:#f0f;font-size:12px;letter-spacing:3px;margin-bottom:18px;">SETTINGS</div>' +
          this._row('鼠标灵敏度', '<input type="range" id="setSens" min="0.5" max="8" step="0.05" style="accent-color:#0ff;width:190px;"><span id="lblSens" style="color:#0f8;min-width:42px;text-align:right;"></span>') +
          this._check('反转水平 (鼠标右→左)', 'setInvX') +
          this._check('反转垂直 (鼠标上→下)', 'setInvY') +
          this._row('视野 FOV', '<input type="range" id="setFov" min="60" max="100" step="1" style="accent-color:#0ff;width:190px;"><span id="lblFov" style="color:#0f8;min-width:42px;text-align:right;"></span>') +
          this._row('音量', '<input type="range" id="setVol" min="0" max="1" step="0.01" style="accent-color:#0ff;width:190px;"><span id="lblVol" style="color:#0f8;min-width:42px;text-align:right;"></span>') +
          this._row('难度', '<select id="setDiff" style="background:#05010f;color:#0ff;border:1px solid #0ff;border-radius:6px;padding:4px 8px;font-family:inherit;"><option value="1">普通</option><option value="2">困难</option><option value="3">噩梦</option></select>') +
          this._row('准星样式', '<select id="setCross" style="background:#05010f;color:#0ff;border:1px solid #0ff;border-radius:6px;padding:4px 8px;font-family:inherit;"><option value="0">十字</option><option value="1">圆点</option><option value="2">无</option></select>') +
          this._check('伤害数字', 'setDmgN') +
          this._check('屏幕震动', 'setShake') +
          this._row('色觉模式', '<select id="setPalette" style="background:#05010f;color:#0ff;border:1px solid #0ff;border-radius:6px;padding:4px 8px;font-family:inherit;"><option value="0">正常</option><option value="1">红绿色盲</option><option value="2">蓝黄色盲</option></select>') +
          '<button id="setClose" style="margin-top:20px;padding:12px 40px;font-family:inherit;font-size:17px;font-weight:bold;letter-spacing:2px;color:#05010f;background:linear-gradient(135deg,#0ff,#f0f);border:none;border-radius:30px;cursor:pointer;box-shadow:0 0 20px #0ff;">关闭</button>' +
        '</div>';
      document.body.appendChild(root);
      this._root = root;
      const $ = (id) => document.getElementById(id);
      this._els = { sens: $('setSens'), lblS: $('lblSens'), invX: $('setInvX'), invY: $('setInvY'), fov: $('setFov'), lblF: $('lblFov'), vol: $('setVol'), lblV: $('lblVol'), diff: $('setDiff'), cross: $('setCross'), dmgN: $('setDmgN'), shake: $('setShake'), palette: $('setPalette') };

      this._els.sens.oninput = () => { this.values.mouseSens = +this._els.sens.value / 1000; this._els.lblS.textContent = (+this._els.sens.value).toFixed(2); this.save(); };
      this._els.invX.onchange = () => { this.values.invertX = this._els.invX.checked; this.save(); };
      this._els.invY.onchange = () => { this.values.invertY = this._els.invY.checked; this.save(); };
      this._els.fov.oninput = () => { this.values.fov = +this._els.fov.value; this._els.lblF.textContent = this.values.fov + '°'; this.applyAll(); this.save(); };
      this._els.vol.oninput = () => { this.values.volume = +this._els.vol.value; this._els.lblV.textContent = Math.round(this.values.volume * 100) + '%'; this.applyAll(); this.save(); };
      this._els.diff.onchange = () => { this.values.difficulty = +this._els.diff.value; this.save(); };       // 敌人 hp/dmg 缩放（Enemies._diff）
      this._els.cross.onchange = () => { this.values.crosshair = +this._els.cross.value; this.save(); };       // 准星 0 十字 / 1 圆点 / 2 无
      this._els.dmgN.onchange = () => { this.values.dmgNumbers = this._els.dmgN.checked ? 1 : 0; this.save(); };// 伤害数字开关
      this._els.shake.onchange = () => { this.values.shake = this._els.shake.checked ? 1 : 0; this.save(); };  // 屏幕震动开关
      this._els.palette.onchange = () => { this.values.palette = +this._els.palette.value; this.save(); if (NB.Palette) NB.Palette.apply(this.values.palette); };  // P1-12 色觉模式即时应用
      $('setClose').onclick = () => this.close();
    },
    _row(label, control) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:14px;margin:13px 0;color:#aef;font-size:13px;"><span>' + label + '</span><div style="display:flex;align-items:center;gap:8px;">' + control + '</div></div>';
    },
    _check(label, id) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;margin:11px 0;color:#aef;font-size:13px;"><span>' + label + '</span><input type="checkbox" id="' + id + '" style="width:18px;height:18px;accent-color:#0ff;"></div>';
    },
    _syncInputs() {
      const v = this.values, e = this._els;
      e.sens.value = (v.mouseSens * 1000).toFixed(2); e.lblS.textContent = (+e.sens.value).toFixed(2);
      e.invX.checked = !!v.invertX; e.invY.checked = !!v.invertY;
      e.fov.value = v.fov; e.lblF.textContent = v.fov + '°';
      e.vol.value = v.volume; e.lblV.textContent = Math.round(v.volume * 100) + '%';
      e.diff.value = v.difficulty; e.cross.value = v.crosshair;
      e.dmgN.checked = v.dmgNumbers === 1; e.shake.checked = v.shake === 1;
      e.palette.value = v.palette;
    },
  };

  NB.Settings = Settings;
})(window.NB = window.NB || {});
