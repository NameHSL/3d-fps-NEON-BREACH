/* ============================================================
   nb.game.js — boot, state machine, main loop, level flow
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;

  const Game = {
    state: 'boot',   // boot | menu | play | paused | levelclear | dead
    level: 1, score: 0,
    _last: 0, _raf: null,
    _canvas: null,

    init() {
      this._canvas = document.getElementById('gameCanvas');
      if (!window.THREE) { this._fatal('THREE 未加载 (vendor/three.min.js)'); return; }
      NB.THREE = window.THREE;
      if (!NB.Renderer.init(this._canvas)) { this._fatal('WebGL 初始化失败，请使用支持 WebGL 的浏览器'); return; }
      NB.HUD.init();
      NB.Settings.init();
      NB.Input.init(this._canvas);
      NB.Entities.init();
      NB.Player.init(NB.Renderer.camera);

      const btn = document.getElementById('startBtn');
      if (btn) btn.onclick = () => this.startGame();

      this.state = 'menu';
      this._last = performance.now();
      this._loop = this._loop.bind(this);
      this._raf = requestAnimationFrame(this._loop);
      console.log('NEON BREACH 3D ready.');
    },

    _fatal(msg) {
      console.error(msg);
      const ov = document.getElementById('overlay');
      if (ov) ov.innerHTML = '<div class="glow-title" style="font-size:42px;">ERROR</div><div class="panel">' + msg + '</div>';
    },

    startGame() {
      NB.Audio.init(); NB.Audio.resume(); NB.Audio.drone(true);
      this.level = 1; this.score = 0;
      NB.Perks.initRun();
      this._loadLevel(true);
      this.state = 'play';
      NB.HUD.hideOverlay();
      NB.Input.requestLock();
      NB.HUD.toast('数据层 1', '#0ff');
    },

    _loadLevel(full) {
      NB.World.generate(this.level);
      NB.World.buildThree(NB.Renderer.scene);
      NB.Enemies.spawnForLevel(this.level);
      NB.Entities.clear();
      const cells = NB.World.openCells().filter(c => util.dist(c[0], c[1], 1, 1) > 2);
      const count = 4 + Math.floor(this.level / 2);
      for (let i = 0; i < count; i++) {
        const c = cells[(Math.random() * cells.length) | 0]; if (!c) break;
        const r = Math.random(); const kind = r < 0.4 ? 'health' : r < 0.75 ? 'ammo' : 'shield';
        NB.Entities.Pickups.spawn(kind, c[0], c[1]);
      }
      if (full) NB.Player.reset(); else NB.Player.softReset();
    },

    addScore(n) { this.score += n; },

    onAllCleared() {
      if (this.state !== 'play') return;
      this.state = 'levelclear';
      NB.Audio.sfx.levelClear(); NB.Audio.drone(false);
      NB.Input.exitLock();
      const choices = NB.Perks.rollChoices(3);
      NB.HUD.showUpgradeChoices(this.level, this.score, choices,
        (id) => { NB.Perks.apply(id, NB.Player); const d = NB.Perks.defs.find(x => x.id === id); NB.HUD.toast((d ? d.name : '强化') + ' 已注入', '#0f6'); this._continue(); },
        () => this._continue()
      );
    },
    _continue() {
      this.level++;
      this._loadLevel(false);
      this.state = 'play';
      NB.Audio.drone(true);
      NB.HUD.hideOverlay();
      NB.Input.requestLock();
      NB.HUD.toast('数据层 ' + this.level, '#f0f');
    },

    onPlayerDead() {
      if (this.state === 'dead') return;
      this.state = 'dead';
      NB.Audio.sfx.gameOver(); NB.Audio.drone(false);
      NB.Input.exitLock();
      NB.HUD.showOverlay(
        'SYSTEM FAILURE',
        '系统崩溃',
        '你的意识被网格吞噬。<br>最终得分 <b>' + this.score + '</b> · 抵达 <b>数据层 ' + this.level + '</b>',
        '重启 ▶', () => this.startGame()
      );
    },

    pause() {
      if (this.state !== 'play') return;
      this.state = 'paused';
      NB.Audio.drone(false);
      NB.HUD.showOverlay(
        'PAUSED', '已暂停',
        '鼠标已解锁。点击继续重新进入网格。',
        '继续 ▶', () => this.resume()
      );
    },
    resume() {
      this.state = 'play';
      NB.Audio.drone(true);
      NB.HUD.hideOverlay();
      NB.Input.requestLock();
      this._last = performance.now();
    },

    onPointerLockChange(locked) {
      if (!locked && this.state === 'play') this.pause();
    },

    _loop(now) {
      this._raf = requestAnimationFrame(this._loop);
      let dt = (now - this._last) / 1000; this._last = now;
      if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;

      if (this.state === 'play') {
        NB.Player.update(dt);
        NB.Enemies.update(dt);
        NB.Entities.update(dt);
      }
      if (NB.Input.pressed('Backquote')) NB.HUD.toggleDebug();
      NB.Renderer.render();
      NB.HUD.update();
      NB.Input.endFrame();
    },
  };

  NB.Game = Game;

  // boot when DOM is ready
  function boot() { try { Game.init(); } catch (e) { console.error('Boot error', e); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.NB = window.NB || {});
