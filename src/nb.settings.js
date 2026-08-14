/* ============================================================
   nb.settings.js — user settings (mouse/FOV/volume) with
   persistence + a neon settings overlay reachable from menus.
   ============================================================ */
(function (NB) {
  'use strict';
  const DEFAULTS = { mouseSens: 0.0022, invertX: false, invertY: false, fov: 76, volume: 0.45 };

  const Settings = {
    values: Object.assign({}, DEFAULTS),
    _root: null, _open: false, _els: {},

    init() {
      this.load();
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
          '<button id="setClose" style="margin-top:20px;padding:12px 40px;font-family:inherit;font-size:17px;font-weight:bold;letter-spacing:2px;color:#05010f;background:linear-gradient(135deg,#0ff,#f0f);border:none;border-radius:30px;cursor:pointer;box-shadow:0 0 20px #0ff;">关闭</button>' +
        '</div>';
      document.body.appendChild(root);
      this._root = root;
      const $ = (id) => document.getElementById(id);
      this._els = { sens: $('setSens'), lblS: $('lblSens'), invX: $('setInvX'), invY: $('setInvY'), fov: $('setFov'), lblF: $('lblFov'), vol: $('setVol'), lblV: $('lblVol') };

      this._els.sens.oninput = () => { this.values.mouseSens = +this._els.sens.value / 1000; this._els.lblS.textContent = (+this._els.sens.value).toFixed(2); this.save(); };
      this._els.invX.onchange = () => { this.values.invertX = this._els.invX.checked; this.save(); };
      this._els.invY.onchange = () => { this.values.invertY = this._els.invY.checked; this.save(); };
      this._els.fov.oninput = () => { this.values.fov = +this._els.fov.value; this._els.lblF.textContent = this.values.fov + '°'; this.applyAll(); this.save(); };
      this._els.vol.oninput = () => { this.values.volume = +this._els.vol.value; this._els.lblV.textContent = Math.round(this.values.volume * 100) + '%'; this.applyAll(); this.save(); };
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
    },
  };

  NB.Settings = Settings;
})(window.NB = window.NB || {});
