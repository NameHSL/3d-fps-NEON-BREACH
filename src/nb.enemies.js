/* ============================================================
   nb.enemies.js — spawning + 3D AI (chase, face, shoot, animate)
   P0-5 难度曲线（hpScale/dmgScale/spawnForLevel）
   P0-6 自爆蜂群 drone（update 分支 + _explode）
   P0-3 Boss（spawnBoss / _updateBoss / kill 分支）
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);
  const scene = () => NB.Renderer && NB.Renderer.scene;

  const Enemies = {
    list: [], killed: 0, total: 0,
    level: 1, bossActive: false, spawnCells: [],

    reset() { this.clear(); this.killed = 0; this.total = 0; this.bossActive = false; this.spawnCells = []; },

    // 难度系数（P1-5 预留：Settings.difficulty 缩放；未实现时默认 1）
    _diff() {
      const v = NB.Settings && NB.Settings.values;
      return (v && v.difficulty) || 1;
    },
    // 纯函数（DESIGN §5.4）：HP 成长 = 1 + 0.10(L-1) + 0.006(L-1)²
    hpScale(level) { const D = CFG.DIFFICULTY, n = (level || 1) - 1; return 1 + D.hpBase * n + D.hpQuad * n * n; },
    // 纯函数：敌人伤害成长 = 1 + 0.045(L-1)
    dmgScale(level) { const D = CFG.DIFFICULTY; return 1 + D.dmgBase * ((level || 1) - 1); },

    clear() { const s = scene(); for (const e of this.list) if (s && e.mesh) s.remove(e.mesh); this.list = []; },

    spawnForLevel(level, isBossLayer) {
      this.reset();
      this.level = level;
      this.bossActive = !!isBossLayer;              // Boss 层清层流程接管标志（nb.game.js 读）
      this.spawnCells = [];                         // 本层刷怪格，拾取物避让用（nb.game.js 读）
      const D = CFG.DIFFICULTY;

      // 1) 数量（Boss 层杂兵 ×0.4，保底 3）
      let total = Math.min(D.countBase + level * D.countPer, D.countCap);
      if (isBossLayer) total = Math.max(3, Math.round(total * 0.4));
      this.total = total + (isBossLayer ? 1 : 0);   // HUD 计数含 Boss

      // 2) 候选格：远离出生舱(>4 格)；Boss 层再排除竞技场周边 3 格（保持竞技场干净）
      const cells = NB.World.openCells().filter(c => util.dist(c[0], c[1], 1, 1) > 4);
      let pool = cells;
      if (isBossLayer && NB.World.arenaForBoss) {
        const [ax, az] = NB.World.arenaForBoss();
        pool = cells.filter(c => util.dist(c[0] * CFG.CELL, c[1] * CFG.CELL, ax, az) > 3 * CFG.CELL);
      }

      // 3) 精英率
      const eliteChance = Math.min(D.eliteBase + D.elitePer * level, D.eliteCap);

      // 4) 遭遇簇：岔路口(开邻≥3)优先作锚点，每簇 2-3 只，簇数 k=ceil(total/3)
      const junctions = pool.filter(c => this._openNeighbors(c) >= 3);
      const shuf = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
      const anchors = [];
      // 首个遭遇簇优先落在出生舱门外 3-4 格（LEVEL_DESIGN §5.2 节奏）
      const near = junctions.filter(c => { const dd = util.dist(c[0], c[1], 1, 1); return dd >= 4 && dd <= 6; });
      const firstPool = near.length ? near : junctions;
      if (firstPool.length) {
        anchors.push(firstPool.slice().sort((a, b) => util.dist(a[0], a[1], 1, 1) - util.dist(b[0], b[1], 1, 1))[0]);
      }
      anchors.push(...shuf(junctions.filter(c => anchors.indexOf(c) < 0)));
      for (const c of shuf(pool.slice())) if (anchors.length < Math.ceil(total / 3)) anchors.push(c);

      let spawned = 0;
      for (const anchor of anchors) {
        if (spawned >= total) break;
        const cluster = [anchor];
        for (const n of this._openNeighborsOfCell(anchor)) {
          if (cluster.length >= 3 || spawned + cluster.length >= total) break;
          if (pool.indexOf(n) >= 0) cluster.push(n);
        }
        for (const c of cluster) {
          if (spawned >= total) break;
          const type = this._weightedType(level);
          this.spawn(type, c[0], c[1], Math.random() < eliteChance);
          this.spawnCells.push(c);
          spawned++;
        }
      }
    },

    // 统计格四邻中开格（grid===0）个数
    _openNeighbors(c) {
      const g = NB.World.grid; if (!g) return 0;
      const W = NB.World.gridW, H = NB.World.gridH, x = c[0], y = c[1];
      let n = 0;
      if (y > 0 && g[y - 1][x] === 0) n++;
      if (y < H - 1 && g[y + 1][x] === 0) n++;
      if (x > 0 && g[y][x - 1] === 0) n++;
      if (x < W - 1 && g[y][x + 1] === 0) n++;
      return n;
    },
    // 返回四邻中开格数组
    _openNeighborsOfCell(c) {
      const g = NB.World.grid; if (!g) return [];
      const W = NB.World.gridW, H = NB.World.gridH, x = c[0], y = c[1];
      const out = [];
      if (y > 0 && g[y - 1][x] === 0) out.push([x, y - 1]);
      if (y < H - 1 && g[y + 1][x] === 0) out.push([x, y + 1]);
      if (x > 0 && g[y][x - 1] === 0) out.push([x - 1, y]);
      if (x < W - 1 && g[y][x + 1] === 0) out.push([x + 1, y]);
      return out;
    },
    // 按层段权重表选类型（DESIGN §3.2 / LEVEL_DESIGN §1.1）
    _weightedType(level) {
      const W = CFG.DIFFICULTY.weights;
      const band = level >= 5 ? 2 : (level === 1 ? 0 : 1);
      const w = W[band], types = ['core', 'stalker', 'mech', 'drone'];
      const r = Math.random(); let acc = 0;
      for (let i = 0; i < 4; i++) { acc += w[i]; if (r < acc) return types[i]; }
      return 'core';
    },

    spawn(type, cx, cz, elite) {
      const def = CFG.ENEMIES[type]; if (!def) return null;
      const mesh = NB.Models.enemy(type, elite); if (!mesh) return null;
      const [wx, wz] = NB.World.cellToWorld(cx, cz);
      mesh.position.set(wx, def.floatY, wz);
      const s = scene(); if (s) s.add(mesh);
      const hp = Math.round(def.hp * (elite ? 2.2 : 1) * this.hpScale(this.level || 1) * this._diff());
      const e = {
        type, x: wx, z: wz, y: def.floatY,
        hp, maxHp: hp, radius: def.radius,
        mesh, fireCd: Math.random() * 2, phase: Math.random() * 6.28,
        hurt: 0, alive: true, hitFlash: 0, baseY: def.floatY,
        elite: !!elite, defScale: def.scale * (elite ? 1.35 : 1),
        blink: 0,                                // drone 警示灯闪烁相位
      };
      mesh.userData.enemyRef = e;
      if (elite && mesh.userData.glow) mesh.userData.glow.scale.multiplyScalar(1.7);
      this.list.push(e);
      return e;
    },

    hitMeshes() { return this.list.filter(e => e.alive && e.mesh).map(e => e.mesh); },

    update(dt) {
      const P = NB.Player; if (!P) return;
      // 快照迭代：kill() 现在会把死亡实体从 this.list 中 splice 移除（契约 §5.2/§6 #4），
      // 若直接遍历原数组，爆炸/击杀中途改数组会跳过下一个实体一帧。
      for (const e of this.list.slice()) {
        if (!e.alive) continue;
        if (e.type === 'boss') { this._updateBoss(e, dt); continue; }
        const def = CFG.ENEMIES[e.type];
        e.phase += dt * 3;
        if (e.hurt > 0) e.hurt -= dt;
        if (e.hitFlash > 0) e.hitFlash -= dt;
        const dx = P.x - e.x, dz = P.z - e.z;
        const d = Math.hypot(dx, dz) || 0.0001;

        // ---- drone 自爆蜂群：无视 stopDist 冲刺；进 fuseRange 引信闪烁减速，贴脸/引信尽自爆 ----
        if (e.type === 'drone') {
          if (e.fuseT == null) e.fuseT = -1;
          if (d < def.fuseRange) {
            if (e.fuseT < 0) {
              e.fuseT = def.fuse * (e.elite ? 0.7 : 1);   // 精英引信更快
              if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.fuse) NB.Audio.sfx.fuse();
            }
            e.fuseT -= dt;
            // 引信耗尽 → 自爆（修复 P0-6：原 `fuseT>=0 && fuseT<=0` ≡ ===0 几乎不触发，
            // 且穿 0 后下一帧又被 `fuseT<0` 重新武装；现改为 armed 期内 fuseT<=0 即爆）
            if (e.fuseT <= 0) { this._explode(e); continue; }
          } else e.fuseT = -1;                             // 拉开距离 → 引信重置
          e.blink = e.fuseT > 0 ? 1 - (e.fuseT % 0.12) : 0;
          if (d < def.blastRadius) { this._explode(e); continue; }   // 贴脸自爆（blastRadius=1.8 ⊂ fuseRange=2.2）
          // 冲刺（引信期减速 30%）
          const ux = dx / d, uz = dz / d;
          const step = def.speed * (e.fuseT > 0 ? 0.7 : 1) * dt;
          const res = NB.World.collideMove(e.x, e.z, e.x + ux * step, e.z + uz * step, e.radius);
          e.x = res.x; e.z = res.z;
          e.y = e.baseY + Math.sin(e.phase) * 0.12;
          if (e.mesh) {
            e.mesh.rotation.y = Math.atan2(dx, dz);
            e.mesh.position.set(e.x, e.y, e.z);
            const punch = e.hitFlash > 0 ? 1 + e.hitFlash * 0.6 : 1;
            e.mesh.scale.setScalar(e.defScale * punch);
            this._animate(e, dt);
          }
          continue;                                        // 不走通用追击/开火
        }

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
      const dmg = Math.round(def.dmg * this.dmgScale(this.level || 1) * this._diff());
      NB.Entities.Projectiles.spawn(e.x, e.y, e.z, (dx / d) * def.projSpeed, (dy / d) * def.projSpeed, (dz / d) * def.projSpeed, def.color, dmg);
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
      } else if (e.type === 'drone') {
        // 菱形机身自转 + 警示灯：平时缓闪，引信期红灯狂闪（白↔红）
        if (u.body) u.body.rotation.y += dt * 3;
        const b = u.blink;
        if (b) {
          if (e.fuseT > 0) {
            b.scale.setScalar(1 + Math.sin(e.phase * 28) * 0.8);
            if (b.material) b.material.color.setHex(e.blink > 0.5 ? 0xffffff : 0xff3355);
          } else {
            b.scale.setScalar(1 + Math.sin(e.phase * 10) * 0.5);
            if (b.material) b.material.color.setHex(0xff3355);
          }
        }
      }
    },

    damage(e, dmg, point, crit) {
      if (!e || !e.alive) return;
      if (e.invulnT > 0) return;                       // Boss 转阶段短无敌
      e.hp -= dmg; e.hitFlash = 0.12;
      if (e.type === 'boss') { if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.bossHit) NB.Audio.sfx.bossHit(); }
      else NB.Audio.sfx.hit();
      if (point) NB.Entities.Particles.spawn(point.x, point.y, point.z, crit ? 0xffff00 : CFG.ENEMIES[e.type].color, crit ? 12 : 7, { speed: 3, life: 0.3 });
      if (e.hp <= 0) this.kill(e, point);
    },

    kill(e, point) {
      if (e.type === 'boss') {
        // Boss 击杀：清层流程由 onBossDefeated 接管（奖励+继续/胜利），不走 onAllCleared
        e.alive = false;
        this.bossActive = false;
        this.killed++;
        // 契约 §5.2 / §6 #4：死亡实体从 list 移除（不再靠 alive 标志残留）
        const bi = this.list.indexOf(e); if (bi >= 0) this.list.splice(bi, 1);
        const def = CFG.ENEMIES.boss || {};
        NB.Audio.sfx.kill();
        NB.Entities.Particles.spawn(e.x, e.y, e.z, def.color || 0xff2233, 40, { speed: 6, life: 0.9 });
        const s = scene(); if (s && e.mesh) s.remove(e.mesh); e.mesh = null;
        if (NB.HUD && NB.HUD.hideBossBar) NB.HUD.hideBossBar();
        if (NB.Game && NB.Game.onBossDefeated) NB.Game.onBossDefeated(e);
        return;
      }
      e.alive = false;
      this.killed++;
      // 契约 §5.2 / §6 #4：死亡实体从 list 移除（drone/普通敌人均生效）
      const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1);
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

    /* ================= P0-6 drone 自爆 ================= */
    _explode(e) {
      const def = CFG.ENEMIES[e.type];
      const P = NB.Player;
      const d = P ? util.dist(e.x, e.z, P.x, P.z) : 99;
      if (P && d < def.blastRadius) {
        // 中心满伤、随距离衰减；爆炸边缘取整可能为 0 → 保底 1 点（避免「自爆却不掉血」观感）
        P.hurt(Math.max(1, Math.round(def.dmg * (1 - d / def.blastRadius) * this.dmgScale(this.level || 1) * this._diff())));
      }
      NB.Entities.Particles.spawn(e.x, e.y, e.z, def.color, 34, { speed: 6, life: 0.5 });
      NB.Entities.Particles.spawn(e.x, e.y, e.z, 0xffffff, 14, { speed: 4, life: 0.4 });
      if (NB.Audio && NB.Audio.sfx) {
        if (NB.Audio.sfx.explosion) NB.Audio.sfx.explosion();
        else if (NB.Audio.sfx.explode) NB.Audio.sfx.explode();
      }
      this.kill(e);
    },

    /* ================= P0-3 Boss ================= */
    spawnBoss(level) {
      const bossIndex = Math.max(1, Math.floor((level || 1) / CFG.BOSS.every)); // L5→1、L10→2
      const subtype = bossIndex >= 2 ? 'hive' : 'titan';
      const t = CFG.BOSS.types.find(x => x.key === subtype) || CFG.BOSS.types[0];
      const hp = Math.round(CFG.BOSS.base.hp * Math.pow(2, bossIndex - 1));     // 1600 / 3200
      let mesh = null;
      if (NB.Models.boss) { try { mesh = NB.Models.boss(subtype); } catch (err) { mesh = null; } }
      if (!mesh) mesh = NB.Models.enemy('boss');                                // 兜底（models 并行未合入时）
      if (!mesh) return null;
      const y = t.floatY || 2.2;
      mesh.position.set(0, y, 0);
      const s = scene(); if (s) s.add(mesh);
      const e = {
        type: 'boss', subtype, name: t.name,
        hp, maxHp: hp, phase: 1, phaseHp: [0.66, 0.33],
        attackTimer: 2.0, x: 0, z: 0, y, radius: t.radius || 1.1,
        mesh, alive: true, hurt: 0, hitFlash: 0, baseY: y,
        elite: false, defScale: t.scale || 1.5,
        dmg: t.dmg, projSpeed: t.projSpeed, score: CFG.BOSS.base.score,
        invulnT: 0, animT: 0, _charge: null, _summonT: null,
      };
      mesh.userData.enemyRef = e;
      this.list.push(e);
      this.bossActive = true;
      if (NB.HUD && NB.HUD.showBossBar) NB.HUD.showBossBar(e.hp, e.maxHp, e.name);
      if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.bossIntro) NB.Audio.sfx.bossIntro();
      return e;
    },

    _updateBoss(boss, dt) {
      const P = NB.Player; if (!P) return;
      const t = CFG.BOSS.types.find(x => x.key === boss.subtype) || CFG.BOSS.types[0];
      boss.animT = (boss.animT || 0) + dt;
      if (boss.hurt > 0) boss.hurt -= dt;
      if (boss.hitFlash > 0) boss.hitFlash -= dt;
      if (boss.invulnT > 0) boss.invulnT -= dt;

      const dx = P.x - boss.x, dz = P.z - boss.z;
      const d = Math.hypot(dx, dz) || 0.0001;
      if (boss.mesh) boss.mesh.rotation.y = Math.atan2(dx, dz);

      // ---- 阶段转换（hp 过 66% / 33%：变色 + 短无敌 + 清弹 + 警告音）----
      const frac = boss.hp / boss.maxHp;
      if (boss.phase === 1 && frac <= boss.phaseHp[0]) this._bossEnterPhase(boss, t, 2);
      else if (boss.phase === 2 && frac <= boss.phaseHp[1]) this._bossEnterPhase(boss, t, 3);

      // ---- 攻击轮换（阶段越深越快）----
      boss.attackTimer -= dt;
      const timers = t.timers || [2.0, 1.6, 1.2];
      if (boss.attackTimer <= 0) {
        boss.attackTimer = timers[Math.min(boss.phase, 3) - 1];
        this._bossAttack(boss, t);
      }

      // ---- hive 专属：召唤自爆蜂群（phase 3 加速）----
      if (boss.subtype === 'hive' && t.attacks && t.attacks.summon > 0) {
        if (boss._summonT == null) boss._summonT = t.attacks.summonEvery || 8;
        boss._summonT -= dt;
        if (boss._summonT <= 0) {
          boss._summonT = (t.attacks.summonEvery || 8) * (boss.phase >= 3 ? 0.6 : 1);
          this._bossSummon(boss, t);
        }
      }

      // ---- 冲锋移动（直线冲 0.6s，接触伤害）----
      if (boss._charge) {
        boss._charge.t -= dt;
        if (boss._charge.t > 0) {
          const sp = 6 * dt;
          const res = NB.World.collideMove(boss.x, boss.z, boss.x + boss._charge.dx * sp, boss.z + boss._charge.dz * sp, boss.radius);
          boss.x = res.x; boss.z = res.z;
          if (P.alive && util.dist(boss.x, boss.z, P.x, P.z) < boss.radius + 0.4) P.hurt(boss.dmg);
        } else boss._charge = null;
      } else if (d > 8) {
        // 玩家过远时缓慢逼近（驻守竞技场中心）
        const ux = dx / d, uz = dz / d;
        const res = NB.World.collideMove(boss.x, boss.z, boss.x + ux * 1.4 * dt, boss.z + uz * 1.4 * dt, boss.radius);
        boss.x = res.x; boss.z = res.z;
      }

      // ---- 同步 mesh + 动画 + 血条刷新 ----
      if (boss.mesh) {
        boss.mesh.position.set(boss.x, boss.y + Math.sin(boss.animT * 2) * 0.15, boss.z);
        const punch = boss.hitFlash > 0 ? 1 + boss.hitFlash * 0.5 : 1;
        boss.mesh.scale.setScalar(boss.defScale * punch);
        const u = boss.mesh.userData;
        if (u.ringA) u.ringA.rotation.z += dt * 0.8;
        if (u.ringB) u.ringB.rotation.z -= dt * 0.6;
        if (u.eyeCore) u.eyeCore.scale.setScalar(1 + Math.sin(boss.animT * 4) * 0.15);
      }
      if (NB.HUD && NB.HUD.showBossBar) NB.HUD.showBossBar(boss.hp, boss.maxHp, boss.name);
    },

    _bossEnterPhase(boss, t, np) {
      boss.phase = np;
      boss.invulnT = 0.6;                               // 短无敌
      if (boss.mesh) {
        // 转阶段变色：Models.bossTint 优先（models 并行实现），缺省本地改 emissive
        if (NB.Models.bossTint) { try { NB.Models.bossTint(boss.mesh, np); } catch (err) {} }
        else {
          const cols = t.phaseColors || [0xff4444, 0xff0044];
          const col = cols[np - 2] || cols[cols.length - 1];
          boss.mesh.traverse(o => {
            if (o.isMesh && o.material) {
              const arr = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of arr) if (m.emissive) m.emissive.setHex(col);
            }
          });
        }
      }
      NB.Entities.Projectiles.clear();                  // 冲击波清弹
      if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.bossPhase) NB.Audio.sfx.bossPhase();
      if (NB.Renderer && NB.Renderer.flashLight) NB.Renderer.flashLight(0xff2244, boss.x, boss.y, boss.z, 3, 0.4);
      if (NB.HUD && NB.HUD.flashDamage) NB.HUD.flashDamage();
    },

    _bossAttack(boss, t) {
      const P = NB.Player; if (!P) return;
      const ang = Math.atan2(P.z - boss.z, P.x - boss.x);
      const atk = t.attacks || {};
      const spd = boss.projSpeed || CFG.BOSS.base.projSpeed;
      if (boss.phase === 1) {
        // 扇形弹幕
        const n = atk.fan || 12, arc = atk.fanArc || Math.PI / 3;
        for (let i = 0; i < n; i++) {
          const a = ang - arc / 2 + (i / Math.max(1, n - 1)) * arc;
          NB.Entities.Projectiles.spawn(boss.x, boss.y, boss.z, Math.cos(a) * spd, 0, Math.sin(a) * spd, t.color, boss.dmg);
        }
      } else if (boss.phase === 2) {
        // 追踪弹 + 冲锋
        const n = atk.homing || 3;
        for (let i = 0; i < n; i++) {
          const a = ang + (i - (n - 1) / 2) * 0.25;
          NB.Entities.Projectiles.spawn(boss.x, boss.y, boss.z, Math.cos(a) * spd, 0, Math.sin(a) * spd, t.color, boss.dmg, { homing: true, turnRate: 2.2 });
        }
        boss._charge = { t: 0.6, dx: Math.cos(ang), dz: Math.sin(ang) };
      } else {
        // nova：半径 5 圆形弹幕 + 地面冲击粒子
        const n = atk.nova || 24;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          NB.Entities.Projectiles.spawn(boss.x, boss.y, boss.z, Math.cos(a) * spd, 0, Math.sin(a) * spd, t.color, boss.dmg);
        }
        NB.Entities.Particles.spawn(boss.x, boss.y, boss.z, t.color, 40, { speed: 5, life: 0.6, up: 0.2 });
        if (NB.Audio && NB.Audio.sfx && NB.Audio.sfx.nova) NB.Audio.sfx.nova();
      }
    },

    // hive 召唤：竞技场边缘刷 2 只 drone（计入 total 同步 HUD 计数）
    _bossSummon(boss, t) {
      const n = (t.attacks && t.attacks.summon) || 2;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const cx = Math.round(boss.x / CFG.CELL + Math.cos(a) * 3);
        const cz = Math.round(boss.z / CFG.CELL + Math.sin(a) * 3);
        const e = this.spawn('drone', cx, cz, false);
        if (e) this.total++;
      }
    },
  };

  NB.Enemies = Enemies;
})(window.NB = window.NB || {});
