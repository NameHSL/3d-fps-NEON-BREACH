/* ============================================================
   nb.game.js — boot, state machine, main loop, level flow
   Boss layers (DESIGN §5.1), victory/endings (§5.3), stats (§5.3),
   pause menu completeness (§5.7), pickup budget (LEVEL_DESIGN §2).
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;

  // 主菜单 overlay 内容（toMenu 在 overlay 被结算面板替换后用于还原）
  const MENU_HTML =
    '<div class="glow-title">NEON BREACH 3D</div>' +
    '<div class="subtitle">霓 虹 突 袭 · 真 3D 重 制</div>' +
    '<div class="panel" id="introPanel">' +
      '🎮 <b>操作</b><br>' +
      '<b>W A S D</b> 移动 · <b>鼠标</b> 转向 · <b>鼠标左键</b> 射击<br>' +
      '<b>SHIFT</b> 冲刺 · <b>空格</b> 跳跃 · <b>1 / 2 / 3 / 4</b> 切换武器 · <b>R</b> 装弹 · <b>F</b> 手电<br>' +
      '<br>' +
      '💀 深入霓虹数据网格，以真 3D 视角击毁所有 <b>机械幽灵</b>，' +
      '收集能量晶核、护盾与弹药，一层层突破更深的维度。<br><br>' +
      '🔫 <b>武器：</b>① 脉冲手枪 ② 散射霰枪 ③ 等离子速射（3 层解锁）④ 电弧枪·穿透（5 层解锁）<br>' +
      '👾 <b>敌人：</b>漂浮核心 · 潜行蛛机 · 重装机甲（精英变体掉落更好）<br>' +
      '🧬 <b>肉鸽：</b>每层清除后从 3 项强化中选 1，永久叠加；点击 <b>⚙ 设置</b> 调整鼠标/视野/音量' +
    '</div>' +
    '<button class="btn" id="startBtn">▶ 进入网格</button>' +
    '<div id="msg"></div>' +
    '<div class="hint">桌面端全屏体验最佳 · 点击画面锁定鼠标</div>';

  const Game = {
    state: 'boot',   // boot | menu | play | paused | levelclear | dead | victory
    level: 1, score: 0,
    stats: null,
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
      this.stats = { layersCleared: 0, kills: 0, shotsFired: 0, timeSec: 0, score: 0 };
      NB.Perks.initRun();
      this._loadLevel(true);
      this.state = 'play';
      NB.HUD.hideOverlay();
      NB.Input.requestLock();
      NB.HUD.toast('数据层 1', '#0ff');
      // 新手引导（契约 DESIGN §5.7）：仅首局分步展示，重开/回菜单不再重复
      if (!this._tutorialShownOnce) {
        this._tutorialShownOnce = true;
        this._tutorialDone = false; this._tutShown = {};
        this.tutStep(0);
      }
    },

    _bossCfg() { return CFG.BOSS || { every: 5, finalLayer: 10, base: { score: 2500 } }; },

    _loadLevel(full) {
      NB.World.generate(this.level);
      NB.World.buildThree(NB.Renderer.scene);
      // 深度主题：渲染器契约 LEVEL_DESIGN §6 applyTheme(theme)（兼容 ART_DESIGN 的 setMood）
      if (NB.World.theme) {
        if (NB.Renderer.applyTheme) NB.Renderer.applyTheme(NB.World.theme);
        else if (NB.Renderer.setMood) NB.Renderer.setMood(this.level);
      }

      // P1-9 武器层数解锁 toast：层数跨过解锁线时提示（startGame L1 不触发；_continue 递增后触发）
      CFG.WEAPONS.forEach(w => { if (w.unlockLevel === this.level && NB.HUD && NB.HUD.toast) NB.HUD.toast('🔓 ' + w.name + ' 已解锁', '#0f8'); });

      // Boss 层流转（DESIGN §5.1）：杂兵数量 ×0.4 由 spawnForLevel(level, isBossLayer) 处理，
      // 再 spawnBoss 并放到 arenaForBoss() 竞技场中心
      const BOSS = this._bossCfg();
      const isBoss = (this.level % BOSS.every === 0);
      if (NB.Enemies.spawnForLevel) NB.Enemies.spawnForLevel(this.level, isBoss);
      if (isBoss && NB.Enemies.spawnBoss) {
        const boss = NB.Enemies.spawnBoss(this.level);
        if (boss) {
          const arena = NB.World.arenaForBoss();
          boss.x = arena.x; boss.z = arena.z;
          if (boss.mesh) {
            boss.mesh.position.set(arena.x, boss.y != null ? boss.y : 1.2, arena.z);
            boss.mesh.rotation.y = Math.atan2(NB.Player.x - arena.x, NB.Player.z - arena.z);
          }
        }
        this.tutStep(4);   // Boss 层 → 「优先集火」引导（契约 DESIGN §5.7）
      }
      NB.Entities.clear();
      this._placePickups();
      if (full) NB.Player.reset(); else NB.Player.softReset();
    },

    // 拾取预算（LEVEL_DESIGN §2）：游走拾取 + 死路奖励 + 秘密房奖励 + Boss 竞技场补给
    _placePickups() {
      const cells = NB.World.openCells().filter(c => util.dist(c[0], c[1], 1, 1) > 2);
      const used = new Set();
      const key = c => c[0] + ',' + c[1];
      const isUsed = c => used.has(key(c));
      const mark = c => used.add(key(c));
      // 避开刷怪格（契约 LEVEL_DESIGN §6：Enemies.spawnCells）
      const spawnCells = (NB.Enemies && NB.Enemies.spawnCells) || [];
      for (const c of spawnCells) if (c) mark(c);
      // 避开秘密房（奖励由专门规则放置）
      if (NB.World._secretCells) for (const i of NB.World._secretCells) {
        mark([i % NB.World.gridW, Math.floor(i / NB.World.gridW)]);
      }

      // 1) 游走拾取：4 + floor(level/2) 个（40% 生命 / 35% 弹药 / 25% 护盾）
      const count = 4 + Math.floor(this.level / 2);
      const pool = cells.filter(c => !isUsed(c));
      for (let i = 0; i < count && pool.length; i++) {
        const c = pool[(Math.random() * pool.length) | 0]; if (!c) break;
        if (isUsed(c)) continue;
        const r = Math.random(); const kind = r < 0.4 ? 'health' : r < 0.75 ? 'ammo' : 'shield';
        NB.Entities.Pickups.spawn(kind, c[0], c[1]);
        mark(c);
      }

      // 2) 死路尽头奖励（探索回报）：L>=8 放 2 个，否则 1 个；不足回退随机远格
      const deadEnds = (NB.World.deadEndCells ? NB.World.deadEndCells() : []).filter(c => !isUsed(c));
      const deadCount = this.level >= 8 ? 2 : 1;
      for (let i = 0; i < deadCount; i++) {
        const c = deadEnds.length ? deadEnds[(Math.random() * deadEnds.length) | 0] : pool[(Math.random() * pool.length) | 0];
        if (!c || isUsed(c)) continue;
        NB.Entities.Pickups.spawn('health', c[0], c[1]);
        mark(c);
      }

      // 3) 秘密房奖励（L>=2 起）：固定 血 + 盾
      if (NB.World.secretRoomCell) {
        const sc = NB.World.secretRoomCell();
        if (sc && !isUsed(sc)) {
          NB.Entities.Pickups.spawn('health', sc[0], sc[1]);
          mark(sc);
          // 盾放相邻的秘密格（secretCells 的第一格 = 门口格）
          let sec = null;
          if (NB.World._secretCells) for (const i of NB.World._secretCells) {
            const c = [i % NB.World.gridW, Math.floor(i / NB.World.gridW)];
            if (!isUsed(c) && !(c[0] === sc[0] && c[1] === sc[1])) { sec = c; break; }
          }
          if (sec) { NB.Entities.Pickups.spawn('shield', sec[0], sec[1]); mark(sec); }
        }
      }

      // 4) Boss 竞技场补给（弹 + 血，中心格与中心 +2 格）
      const BOSS = this._bossCfg();
      if (this.level % BOSS.every === 0) {
        const a = NB.World.arenaForBoss();
        const ax = Math.floor(a.x / NB.World.CELL), az = Math.floor(a.z / NB.World.CELL);
        NB.Entities.Pickups.spawn('ammo', ax, az);
        NB.Entities.Pickups.spawn('health', ax + 2, az);
      }
    },

    addScore(n) { this.score += n; },

    // 新手引导分步触发（契约 DESIGN §5.7：调用点 nb.game.js / nb.entities.js）
    // 每步只展示一次；胜利/死亡后整体关闭
    tutStep(i) {
      if (this._tutorialDone || !NB.HUD || !NB.HUD.showTutorialStep) return;
      if (this._tutShown && this._tutShown[i]) return;
      if (!this._tutShown) this._tutShown = {};
      this._tutShown[i] = true;
      NB.HUD.showTutorialStep(i);
    },

    onAllCleared() {
      if (this.state !== 'play') return;
      if (NB.Enemies && NB.Enemies.bossActive) return;   // Boss 层清层由 onBossDefeated 接管
      this._showUpgradeAndContinue();
    },
    // 层清空公共流程：perk 三选一 → _continue（普通层与 Boss 层共用，DESIGN §4.1）
    _showUpgradeAndContinue() {
      this.state = 'levelclear';
      this.tutStep(3);   // 层清空 → 「选择强化」引导（契约 DESIGN §5.7）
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

    // 契约 DESIGN §5.1：Boss 击杀 → +2500 分 / 回 50HP / 补满弹药 / 掉 3 拾取物；
    // 最终层 → win()，否则 perk 三选一后继续
    onBossDefeated(boss) {
      const BOSS = this._bossCfg();
      const base = BOSS.base || { score: 2500 };
      this.addScore(base.score || 2500);
      if (NB.Player) NB.Player.heal(50);
      // 补满所有武器弹药
      for (let i = 0; i < CFG.WEAPONS.length; i++) {
        const ws = NB.Player.weaponState[i], w = CFG.WEAPONS[i];
        if (!ws || !w) continue;
        ws.ammo = NB.Perks.effectiveMag(w);
        ws.reserve = (w.reserve === Infinity) ? Infinity : w.reserve;
      }
      // 掉落 3 拾取物（血/盾/弹 各一）
      const bx = boss ? boss.x : 0, bz = boss ? boss.z : 0;
      if (NB.Entities && NB.Entities.Pickups) {
        NB.Entities.Pickups.spawnAtWorld('health', bx, bz);
        NB.Entities.Pickups.spawnAtWorld('shield', bx + 1, bz);
        NB.Entities.Pickups.spawnAtWorld('ammo', bx, bz + 1);
      }
      NB.HUD.toast('BOSS 歼灭 · +' + (base.score || 2500) + ' 分', '#ff0');
      if (this.level >= BOSS.finalLayer) { this.win(); return; }
      this._showUpgradeAndContinue();
    },

    // 契约 DESIGN §5.3：胜利 → state='victory'、写最高分、关音效、结算面板
    win() {
      this.state = 'victory';
      this._tutorialDone = true;                                   // 引导结束
      if (NB.HUD && NB.HUD.hideTutorial) NB.HUD.hideTutorial();
      if (!this.stats) this.stats = { layersCleared: 0, kills: 0, shotsFired: 0, timeSec: 0, score: 0 };
      this.stats.layersCleared = this.level;
      this.stats.kills = NB.Enemies ? NB.Enemies.killed : 0;
      this.stats.score = this.score;
      let prev = 0, isRecord = false;
      try {
        prev = +(localStorage.getItem('nb_highscore') || 0);
        isRecord = this.score > prev;
        localStorage.setItem('nb_highscore', String(Math.max(prev, this.score)));
      } catch (e) { /* localStorage 不可用时跳过持久化 */ }
      NB.Audio.drone(false); NB.Input.exitLock();
      if (NB.HUD.showVictory) NB.HUD.showVictory(this.stats, isRecord);
      else NB.HUD.showOverlay('VICTORY · 突破成功', '网格已突破',
        '最终得分 <b>' + this.score + '</b> · 抵达 <b>数据层 ' + this.level + '</b>',
        '再来一局 ▶', () => this.startGame());
    },

    onPlayerDead() {
      if (this.state === 'dead') return;
      this.state = 'dead';
      this._tutorialDone = true;                                   // 引导结束
      if (NB.HUD && NB.HUD.hideTutorial) NB.HUD.hideTutorial();
      if (this.stats) {
        this.stats.layersCleared = this.level - 1;
        this.stats.kills = NB.Enemies ? NB.Enemies.killed : 0;
        this.stats.score = this.score;
      }
      NB.Audio.sfx.gameOver(); NB.Audio.drone(false);
      NB.Input.exitLock();
      NB.HUD.showOverlay(
        'SYSTEM FAILURE',
        '系统崩溃',
        '你的意识被网格吞噬。<br>最终得分 <b>' + this.score + '</b> · 抵达 <b>数据层 ' + this.level + '</b>',
        '重启 ▶', () => this.startGame()
      );
    },

    // P1-4 暂停菜单完整性：继续 / 设置 / 重新开始 / 回主菜单（showPauseMenu 由 HUD 代理扩展）
    pause() {
      if (this.state !== 'play') return;
      this.state = 'paused';
      NB.Audio.drone(false);
      if (NB.HUD.showPauseMenu) {
        NB.HUD.showPauseMenu({
          resume: () => this.resume(),
          restart: () => this.restartRun(),
          menu: () => this.toMenu(),
        });
      } else {
        NB.HUD.showOverlay('PAUSED', '已暂停',
          '鼠标已解锁。点击继续重新进入网格。',
          '继续 ▶', () => this.resume());
      }
    },
    resume() {
      this.state = 'play';
      NB.Audio.drone(true);
      NB.HUD.hideOverlay();
      NB.Input.requestLock();
      this._last = performance.now();
    },

    // 契约 DESIGN §5.3 / §5.7：清场回主菜单（还原开始 overlay 与开始按钮）
    toMenu() {
      if (NB.Enemies) NB.Enemies.clear();
      if (NB.Entities) NB.Entities.clear();
      NB.World.dispose();
      this.state = 'menu';
      if (NB.HUD && NB.HUD.hideTutorial) NB.HUD.hideTutorial();
      NB.Audio.drone(false);
      NB.Input.exitLock();
      const ov = document.getElementById('overlay');
      if (ov) {
        if (!document.getElementById('startBtn')) ov.innerHTML = MENU_HTML;  // 结算面板可能已替换 overlay
        ov.classList.remove('hidden');
        const btn = document.getElementById('startBtn');
        if (btn) btn.onclick = () => this.startGame();
      }
    },
    // 契约 DESIGN §5.7：重新开始本局（复用 startGame）
    restartRun() { this.startGame(); },

    onPointerLockChange(locked) {
      if (!locked && this.state === 'play') this.pause();
    },

    _loop(now) {
      this._raf = requestAnimationFrame(this._loop);
      let dt = (now - this._last) / 1000; this._last = now;
      if (dt > 0.05) dt = 0.05; if (dt < 0) dt = 0;

      if (this.state === 'play') {
        if (this.stats) this.stats.timeSec += dt;   // 契约 §5.3：用时累计
        NB.Player.update(dt);
        NB.Enemies.update(dt);
        NB.Entities.update(dt);
        if (this.stats && this.stats.shotsFired === 1) this.tutStep(1);   // 首枪 → 射击引导（契约 §5.7）
      }
      // victory / dead / paused：仅渲染 + HUD 更新（不再推进世界）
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
