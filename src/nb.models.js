/* ============================================================
   nb.models.js — procedural 3D model builders (no external assets)
   Enemies, weapons, pickups, projectiles, glow sprites, deco props.
   ============================================================ */
(function (NB) {
  'use strict';
  const T = () => (window.THREE || NB.THREE);
  let _glowTex = null;

  function mat(color, opts) {
    const THREE = T();
    return new THREE.MeshStandardMaterial(Object.assign({ color, metalness: 0.55, roughness: 0.38, side: THREE.DoubleSide }, opts || {}));
  }
  function glowTex() {
    if (_glowTex) return _glowTex;
    const THREE = T();
    try {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const c = cv.getContext('2d');
      const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.25, 'rgba(255,255,255,0.85)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.25)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.fillRect(0, 0, 128, 128);
      _glowTex = new THREE.CanvasTexture(cv);
    } catch (e) { _glowTex = null; }
    return _glowTex;
  }
  function glowSprite(color, size) {
    const THREE = T();
    const tex = glowTex();
    const m = new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 });
    const s = new THREE.Sprite(m);
    s.scale.set(size, size, 1);
    return s;
  }
  // small additive flash sprite used for muzzle flashes & impacts
  function flashSprite(color, size) {
    const s = glowSprite(color, size); s.visible = false; return s;
  }

  /* 隐形命中盒配置（局部尺寸 [宽,高,深,y]）。
     数据源优先级：CFG.ENEMIES[type].hitbox（nb.core.js 由 A 代理合入）→ 本表兜底。
     数值与 DESIGN.md §5.5 / ART_DESIGN.md §1.1 保持一致。 */
  const HITBOXES = {
    core:    [0.9, 1.5, 0.9, 0.35],
    stalker: [0.8, 1.7, 0.8, 1.45],
    mech:    [1.0, 1.8, 1.0, 1.0],
    drone:   [0.9, 1.6, 0.9, 1.5],
    titan:   [3.2, 3.4, 3.2, 1.2],
    hive:    [2.9, 3.0, 2.9, 1.1],
  };

  const Models = {
    glowSprite, glowTex,

    /* 隐形命中盒（P0-1，DESIGN §5.5）：r128 Raycaster 不检查 visible（已用真实 three 验证） */
    _hitboxFor(def, key) {
      const THREE = T(); if (!THREE) return null;
      const hb = (def && def.hitbox) || HITBOXES[key];
      if (!hb) return null;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(hb[0], hb[1], hb[2]),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 })
      );
      m.visible = false;               // 不参与渲染，仅命中判定
      m.position.y = hb[3];
      return m;
    },

    /* 精英视觉（ART §1.5）：金饰替换 + 金环 + 光晕换金 */
    _applyElite(g) {
      const THREE = T(); if (!THREE) return;
      const gold = new THREE.MeshBasicMaterial({ color: 0xffd700 });
      g.traverse(o => { if (o.isMesh && o.userData.trim) o.material = gold; });
      if (g.userData.glow) g.userData.glow.material.color.setHex(0xffd700);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 8, 24), gold);
      ring.position.y = 2.0;           // 头顶悬浮金环（各体型通用）
      g.add(ring);
    },

    /* ---------------- ENEMIES ---------------- */
    enemy(type, elite) {
      const THREE = T(); if (!THREE) return null;
      if (type === 'boss') return Models.boss((NB.CFG.ENEMIES && NB.CFG.ENEMIES.boss && NB.CFG.ENEMIES.boss.subtype) || 'titan');
      const def = NB.CFG.ENEMIES[type]; if (!def) return null;
      const col = def.color;
      const g = new THREE.Group();
      g.userData.type = type;

      if (type === 'core') {
        // floating energy core: dark icosahedron + spinning ring + bright eye + halo
        const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mat(0x0a0a18, { emissive: col, emissiveIntensity: 0.45, metalness: 0.7, roughness: 0.3 }));
        g.add(body);
        const eyeCore = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        g.add(eyeCore); g.userData.eyeCore = eyeCore;      // 内核呼吸（_animate 驱动）
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 28), new THREE.MeshBasicMaterial({ color: col }));
        ring.rotation.x = Math.PI / 2; g.add(ring); g.userData.ring = ring; ring.userData.trim = true;
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6 }));
        g.add(ring2); g.userData.ring2 = ring2; ring2.userData.trim = true;
        // 浮游晶片 ×2 环绕（ART §1.2）
        const chipMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.8 });
        const chips = [];
        for (let i = 0; i < 2; i++) {
          const ch = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), chipMat);
          const a = i * Math.PI;
          ch.position.set(Math.cos(a) * 0.52, Math.sin(a) * 0.3, 0);
          g.add(ch); chips.push(ch);
        }
        g.userData.chips = chips;
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.z = 0.34; g.add(eye);
        g.userData.glow = glowSprite(col, 1.7);
      } else if (type === 'stalker') {
        // spider bot: low body + 6 legs + glowing eyes
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.62), mat(0x07070f, { emissive: col, emissiveIntensity: 0.2, metalness: 0.6, roughness: 0.5 }));
        body.position.y = 0.42; g.add(body);
        const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.5), new THREE.MeshBasicMaterial({ color: col }));
        spine.position.y = 0.62; g.add(spine); g.userData.spine = spine; spine.userData.trim = true;  // 背脊灯条（ART §1.3）
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: col }));
        visor.position.set(0, 0.46, 0.3); g.add(visor); visor.userData.trim = true;
        const legMat = mat(0x101018, { metalness: 0.7, roughness: 0.4 });
        const legs = [];
        const legGeom = new THREE.CylinderGeometry(0.03, 0.015, 0.5, 6);
        for (let s = -1; s <= 1; s += 2) {
          for (let i = 0; i < 3; i++) {
            const leg = new THREE.Mesh(legGeom, legMat);
            const ang = (i - 1) * 0.5;
            leg.position.set(s * 0.22, 0.3, (i - 1) * 0.18);
            leg.rotation.z = s * 0.7; leg.rotation.x = ang;
            g.add(leg); legs.push(leg);
          }
        }
        g.userData.legs = legs;
        g.userData.glow = glowSprite(col, 1.1); g.userData.glow.position.y = 0.5;
      } else if (type === 'drone') {
        // 自爆蜂群（DESIGN §5.2 / ART §1.6）：菱形机身 + 独眼 + 旋转警示灯 + 尾喷口
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat(0x0c0410, { emissive: col, emissiveIntensity: 0.5 }));
        body.rotation.y = Math.PI / 4; g.add(body); g.userData.body = body;
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.z = 0.18; g.add(eye);
        const blink = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: col }));
        blink.position.y = 0.28; g.add(blink); g.userData.blink = blink; blink.userData.trim = true;  // 警示灯（引信期狂闪）
        const thrustMat = mat(0x0a0a14, { metalness: 0.7, roughness: 0.5 });
        const thrust = [];
        const cone = new THREE.ConeGeometry(0.06, 0.16, 4);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const t = new THREE.Mesh(cone, thrustMat);
          t.position.set(sx * 0.2, -0.1, sz * 0.2);
          t.rotation.x = Math.PI;      // 尖端朝下
          g.add(t); thrust.push(t);
        }
        g.userData.thrust = thrust;
        g.userData.glow = glowSprite(col, 0.9);
      } else { // mech (heavy)
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.5), mat(0x0c0a16, { emissive: col, emissiveIntensity: 0.18, metalness: 0.7, roughness: 0.35 }));
        torso.position.y = 1.0; g.add(torso);
        // 胸口散热片 ×2（ART §1.4）
        const vents = [];
        const ventMat = new THREE.MeshBasicMaterial({ color: col });
        for (let s = -1; s <= 1; s += 2) {
          const v = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.04), ventMat);
          v.position.set(s * 0.2, 1.15, 0.26); g.add(v); vents.push(v);
        }
        g.userData.vents = vents; vents[0].userData.trim = true;
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshBasicMaterial({ color: col }));
        core.position.set(0, 1.05, 0.27); g.add(core); g.userData.core = core; core.userData.trim = true;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), mat(0x0a0a14, { metalness: 0.8, roughness: 0.3 }));
        head.position.set(0, 1.55, 0); g.add(head);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), new THREE.MeshBasicMaterial({ color: col }));
        visor.position.set(0, 1.58, 0.18); g.add(visor); visor.userData.trim = true;
        // shoulders + arm cannons
        const armMat = mat(0x0a0a14, { metalness: 0.7, roughness: 0.4 });
        for (let s = -1; s <= 1; s += 2) {
          const sh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.22), armMat); sh.position.set(s * 0.46, 1.05, 0); g.add(sh);
          const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10), mat(0x05050c, { emissive: col, emissiveIntensity: 0.25 }));
          cannon.rotation.z = Math.PI / 2; cannon.position.set(s * 0.5, 1.0, 0.18); g.add(cannon);
        }
        // legs
        for (let s = -1; s <= 1; s += 2) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.6, 0.3), armMat); leg.position.set(s * 0.18, 0.3, 0); g.add(leg);
        }
        g.userData.glow = glowSprite(col, 2.0); g.userData.glow.position.y = 1.0;
      }

      if (g.userData.glow) g.add(g.userData.glow);
      if (elite) Models._applyElite(g);
      const hb = Models._hitboxFor(def, type);
      if (hb) g.add(hb);
      g.scale.setScalar(def.scale);
      return g;
    },

    /* ---------------- BOSS（DESIGN §4.1 / ART §1.7） ---------------- */
    boss(subtype) {
      const THREE = T(); if (!THREE) return null;
      const isTitan = subtype !== 'hive';
      const def = (NB.CFG.ENEMIES && NB.CFG.ENEMIES.boss) || {};
      // R2（P1-12 色盲模式，契约 §5.3）：主色常量 0xff2255（titan）/0x88ff33（hive）
      // 与各自 glowSprite 色经 NB.Palette.map 映射（mode 读 Settings.values.palette；
      // mode=0 恒等 → 正常模式零变化）。bossTint 转阶段变色为瞬态警示，不映射（文档注明）。
      const mapC = (NB.Palette && NB.Palette.map) ? NB.Palette.map : (c) => c;
      const mode = (NB.Settings && NB.Settings.values && NB.Settings.values.palette) || 0;
      const col = mapC(isTitan ? 0xff2255 : 0x88ff33, mode);
      const lightCol = mapC(isTitan ? 0xff2233 : 0x88ff33, mode);   // 本体红灯（mode=0 保持原色）
      const g = new THREE.Group();
      g.userData.type = 'boss';
      g.userData.subtype = subtype;
      const phaseMats = [];            // 转阶段变色用（bossTint）

      if (isTitan) {
        // 歼灭者：主体 + 双环 + 主眼 + 4 主炮 + 背鳍 + 裙甲
        const bodyMat = mat(0x0c0614, { emissive: col, emissiveIntensity: 0.35 });
        phaseMats.push(bodyMat);
        const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), bodyMat);
        g.add(body);
        const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.7, 0.09, 10, 40), new THREE.MeshBasicMaterial({ color: col }));
        ringA.rotation.x = Math.PI / 2; g.add(ringA); g.userData.ringA = ringA; phaseMats.push(ringA.material);
        const ringB = new THREE.Mesh(new THREE.TorusGeometry(2.05, 0.06, 10, 36), new THREE.MeshBasicMaterial({ color: 0xff44aa, transparent: true, opacity: 0.8 }));
        ringB.rotation.z = 1.1; g.add(ringB); g.userData.ringB = ringB; phaseMats.push(ringB.material);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 18), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.z = 0.9; g.add(eye); g.userData.eyeCore = eye; phaseMats.push(eye.material);
        const cannonMat = mat(0x05050c, { emissive: col, emissiveIntensity: 0.3 });
        phaseMats.push(cannonMat);
        const gunTipMat = new THREE.MeshBasicMaterial({ color: col });
        phaseMats.push(gunTipMat);
        const cannons = [], gunTips = [];
        const cpos = [[1.25, 0, 0], [-1.25, 0, 0], [0, 0, 1.25], [0, 0, -1.25]];
        for (let i = 0; i < 4; i++) {
          const cx = cpos[i][0], cz = cpos[i][2];
          const cn = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.4, 10), cannonMat);
          cn.position.set(cx, 0, cz);
          if (cx !== 0) cn.rotation.z = Math.PI / 2; else cn.rotation.x = Math.PI / 2;
          g.add(cn); cannons.push(cn);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), gunTipMat);
          tip.position.set(cx !== 0 ? cx + Math.sign(cx) * 0.7 : 0, 0, cz !== 0 ? cz + Math.sign(cz) * 0.7 : 0);
          g.add(tip); gunTips.push(tip);
        }
        g.userData.cannons = cannons; g.userData.gunTips = gunTips;
        // 背鳍 ×4（四向斜上）
        const finMat = mat(0x0a0a18, { emissive: col, emissiveIntensity: 0.15 });
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2 + Math.PI / 4;
          const fin = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 4), finMat);
          fin.position.set(Math.cos(a) * 1.1, 1.3, Math.sin(a) * 1.1);
          fin.rotation.y = -a + Math.PI;
          g.add(fin);
        }
        // 裙甲 ×4
        const skirtMat = mat(0x0a0a18, { metalness: 0.7, roughness: 0.4 });
        for (let i = 0; i < 4; i++) {
          const a = i * Math.PI / 2;
          const sk = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.3), skirtMat);
          sk.position.set(Math.cos(a) * 1.15, -0.6, Math.sin(a) * 1.15);
          g.add(sk);
        }
        g.userData.glow = glowSprite(col, 4.2);
      } else {
        // 蜂巢母体：八面主体 + 卵囊 + 产卵口 + 复眼带 + 机械腿
        const bodyMat = mat(0x07120a, { emissive: 0x66ff22, emissiveIntensity: 0.3 });
        phaseMats.push(bodyMat);
        const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.35, 1), bodyMat);
        g.add(body);
        const eggMat = new THREE.MeshBasicMaterial({ color: 0xccff44 });
        phaseMats.push(eggMat);
        const eggs = [];
        for (let i = 0; i < 5; i++) {
          const a = i / 5 * Math.PI * 2;
          const egg = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), eggMat);
          egg.position.set(Math.cos(a) * 1.0, 0.6, Math.sin(a) * 1.0);
          g.add(egg); eggs.push(egg);
        }
        g.userData.eggs = eggs;
        const maw = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.5, 6), eggMat);
        maw.position.y = -1.2; maw.rotation.x = Math.PI; g.add(maw); g.userData.maw = maw;
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.12, 0.1), eggMat);
        band.position.set(0, 0.3, 1.0); g.add(band); g.userData.band = band;
        const legMat = mat(0x0a0a18, { metalness: 0.7, roughness: 0.4 });
        const legs = [];
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * Math.PI * 2;
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 1.6, 5), legMat);
          leg.position.set(Math.cos(a) * 0.9, -0.9, Math.sin(a) * 0.9);
          leg.rotation.z = Math.cos(a) * 0.5;
          leg.rotation.x = Math.sin(a) * 0.5;
          g.add(leg); legs.push(leg);
        }
        g.userData.legs = legs;
        g.userData.glow = glowSprite(col, 3.8);
      }

      // Boss 本体红灯（ART §3.5：随 mesh 自动跟随，零每帧开销；色觉模式下随主色映射）
      const bl = new THREE.PointLight(lightCol, 1.4, 26, 1.5);
      bl.position.y = 2.5; g.add(bl);
      g.userData.phaseMats = phaseMats;
      g.userData.phaseMat = phaseMats[0] || null;   // 阶段变色主材质（供外部直读）
      if (g.userData.glow) g.add(g.userData.glow);
      const hb = Models._hitboxFor(def, isTitan ? 'titan' : 'hive');
      if (hb) g.add(hb);
      g.scale.setScalar(isTitan ? 1.6 : 1.5);
      return g;
    },

    /* Boss 转阶段变色（ART §1.7 / DESIGN §4.1）：换 emissive/颜色，不新建材质 */
    bossTint(mesh, phase) {
      const mats = mesh && mesh.userData && mesh.userData.phaseMats;
      if (!mats || !mats.length) return;
      const P2 = [0xff4444, 0xffaa00], P3 = [0xff0044, 0xff5500];
      const cols = phase >= 3 ? P3 : phase === 2 ? P2 : null;
      if (!cols) return;
      mats.forEach((m, i) => {
        if (!m) return;
        const c = cols[i % cols.length];
        if (m.emissive) m.emissive.setHex(c);
        else if (m.color) m.color.setHex(c);
      });
    },

    /* ---------------- WEAPONS (viewmodel, child of camera) ---------------- */
    weapon(key) {
      const THREE = T(); if (!THREE) return null;
      const def = NB.CFG.WEAPONS.find(w => w.key === key); if (!def) return null;
      const col = def.color;
      const g = new THREE.Group();
      const dark = mat(0x0b0b16, { metalness: 0.75, roughness: 0.32 });
      const accent = mat(0x05050c, { emissive: col, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.4 });
      let tipZ = -0.5;   // 枪口锚点（userData.tip，供 Player 取世界枪口）

      if (key === 'pistol') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.34), dark); body.position.set(0, -0.02, -0.1); g.add(body);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.12), dark); grip.position.set(0, -0.16, 0.02); grip.rotation.x = 0.3; g.add(grip);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.32); g.add(barrel);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), accent); strip.position.set(0, 0.06, -0.12); g.add(strip);
        const mz = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.015, 6, 14), new THREE.MeshBasicMaterial({ color: col }));
        mz.rotation.y = Math.PI / 2; mz.position.set(0, 0.02, -0.47); g.add(mz);   // 膛口环（ART §1.8）
        tipZ = -0.47;
      } else if (key === 'shotgun') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.4), dark); body.position.set(0, -0.02, -0.08); g.add(body);
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.18), dark); stock.position.set(0, -0.14, 0.1); g.add(stock);
        for (let s = -1; s <= 1; s += 2) {
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10), dark); b.rotation.x = Math.PI / 2; b.position.set(s * 0.05, 0.03, -0.34); g.add(b);
          const mb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshBasicMaterial({ color: col }));  // 双管枪口球（ART §1.8）
          mb.position.set(s * 0.05, 0.03, -0.58); g.add(mb);
        }
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.12), accent); pump.position.set(0, -0.06, -0.22); g.add(pump);
        tipZ = -0.58;
      } else if (key === 'arc') {
        // 电弧枪（DESIGN §4.4 / ART §1.8）：枪身 + 双喇叭管 + 电弧球 + 线圈 + 弹匣
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.15, 0.36), dark); body.position.set(0, -0.02, -0.1); g.add(body);
        for (let s = -1; s <= 1; s += 2) {
          const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.42, 10), dark);
          barrel.rotation.x = Math.PI / 2; barrel.position.set(s * 0.045, 0.03, -0.34); g.add(barrel);
          const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 6, 12), new THREE.MeshBasicMaterial({ color: col }));
          mouth.rotation.y = Math.PI / 2; mouth.position.set(s * 0.045, 0.03, -0.55); g.add(mouth);
        }
        const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 10), new THREE.MeshBasicMaterial({ color: col }));
        ball.position.z = -0.55; g.add(ball); g.userData.tipGlow = ball;   // 电弧球
        for (let i = 0; i < 3; i++) {
          const coil = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), accent);
          coil.rotation.y = Math.PI / 2; coil.position.set(0, -0.02, -0.18 - i * 0.07); g.add(coil);
        }
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.1), dark); mag.position.set(0, -0.17, 0.0); g.add(mag);
        tipZ = -0.6;
      } else { // smg
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.32), dark); body.position.set(0, -0.02, -0.08); g.add(body);
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.1), dark); mag.position.set(0, -0.18, 0.0); g.add(mag);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, -0.3); g.add(barrel);
        for (let i = 0; i < 3; i++) { const coil = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), accent); coil.rotation.y = Math.PI / 2; coil.position.set(0, 0.03, -0.2 - i * 0.06); g.add(coil); }
        const mz = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 6, 12), new THREE.MeshBasicMaterial({ color: col }));
        mz.rotation.y = Math.PI / 2; mz.position.set(0, 0.03, -0.42); g.add(mz);   // 膛口环（ART §1.8）
        tipZ = -0.42;
      }

      const flash = flashSprite(col, 0.5); flash.position.set(0, 0.03, tipZ); g.add(flash);
      g.userData.flash = flash;
      g.userData.color = col;
      g.userData.key = key;
      g.userData.tip = new THREE.Vector3(0, 0.03, tipZ);   // 枪口本地锚点（ART §3.4）
      g.visible = false;
      // default viewmodel transform (right-bottom, in front of camera)
      g.position.set(0.26, -0.22, -0.55);
      g.rotation.y = -0.05;
      return g;
    },

    /* ---------------- PICKUPS ---------------- */
    pickup(kind) {
      const THREE = T(); if (!THREE) return null;
      const colors = { health: 0x19ff9c, ammo: 0xffe600, shield: 0x1fa6ff };
      const col = colors[kind] || 0xffffff;
      const g = new THREE.Group();
      let geo;
      if (kind === 'health') geo = new THREE.IcosahedronGeometry(0.26, 0);
      else if (kind === 'ammo') geo = new THREE.OctahedronGeometry(0.26, 0);
      else geo = new THREE.TorusGeometry(0.22, 0.08, 10, 20);
      const mesh = new THREE.Mesh(geo, mat(0x05050a, { emissive: col, emissiveIntensity: 0.85, metalness: 0.3, roughness: 0.3 }));
      g.add(mesh); g.userData.spin = mesh;
      // 内嵌标识（ART §1.9）：health 十字 / ammo 环绕芯片 / shield 圆盘
      if (kind === 'health') {
        const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
        const cross = [];
        for (let i = 0; i < 2; i++) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), crossMat);
          if (i === 1) c.rotation.y = Math.PI / 2;
          g.add(c); cross.push(c);
        }
        g.userData.cross = cross;
      } else if (kind === 'ammo') {
        const chipMat = new THREE.MeshBasicMaterial({ color: col });
        const chips = [];
        for (let i = 0; i < 3; i++) {
          const ch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), chipMat);
          const a = i / 3 * Math.PI * 2;
          ch.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
          g.add(ch); chips.push(ch);
        }
        g.userData.chips = chips;
      } else {
        const disc = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
        g.add(disc); g.userData.disc = disc;
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }));
      ring.rotation.x = Math.PI / 2; g.add(ring);
      const halo = glowSprite(col, 1.3); g.add(halo);
      g.userData.color = col;
      return g;
    },

    /* ---------------- PROJECTILE ---------------- */
    projectile(color, opts) {
      const THREE = T(); if (!THREE) return null;
      opts = opts || {};
      const size = opts.size || 1;
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.12 * size, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      g.add(core);
      const halo = glowSprite(color, 0.8 * size); g.add(halo);
      // 后置拖尾光晕（ART §1.10）
      const trail = glowSprite(color, 0.55 * size);
      trail.material.opacity = 0.5; trail.position.z = -0.22 * size; g.add(trail);
      if (opts.stretch) g.userData.stretch = true;   // 沿飞行方向拉伸（entities 侧实现）
      return g;
    },

    /* ---------------- shockwave ring (drone blast / boss nova) ---------------- */
    shockwave(color) {
      const THREE = T(); if (!THREE) return null;
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(0.4, 0.035, 10, 40),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.userData.life = 0.5; m.userData.maxLife = 0.5;
      return m;
    },

    /* ---------------- impact burst (small group for hit sparks) ---------------- */
    impactBurst(color) {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const halo = glowSprite(color, 0.7); g.add(halo);
      g.userData.life = 0.3; g.userData.maxLife = 0.3;
      return g;
    },

    /* ---------------- 环境装饰道具（供 nb.world.js buildThree 调用；属 A 代理契约） ---------------- */

    /* 霓虹柱（障碍 v=6 造型，ART §2.3）：六棱柱 + 两侧竖灯带 + 基座 + 顶环 */
    decoPillar(color, H) {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, H, 6), mat(0x0a0a16, { emissive: color, emissiveIntensity: 0.15, metalness: 0.6, roughness: 0.4 }));
      col.position.y = H / 2; g.add(col);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.38, 0.1, 6), mat(0x101018, { metalness: 0.6, roughness: 0.5 }));
      base.position.y = 0.05; g.add(base);
      for (let s = -1; s <= 1; s += 2) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, H * 0.9, 0.05), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
        strip.position.set(s * 0.22, H * 0.55, 0); g.add(strip);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 6, 16), new THREE.MeshBasicMaterial({ color }));
      ring.rotation.x = Math.PI / 2; ring.position.y = H; g.add(ring);
      return g;
    },

    /* 数据终端（掩体 v=7 造型，ART §2.3）：主体 + 发光屏幕 + 四角 LED + 顶部条 */
    decoTerminal() {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.2, 0.5), mat(0x0a0a16, { metalness: 0.55, roughness: 0.45 }));
      body.position.y = 0.6; g.add(body);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.03), new THREE.MeshBasicMaterial({ color: 0xffae00 }));
      screen.position.set(0, 0.72, 0.26); g.add(screen);
      const ledMat = new THREE.MeshBasicMaterial({ color: 0xff8800 });
      for (let i = 0; i < 4; i++) {
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), ledMat);
        const a = i * Math.PI / 2;
        led.position.set(Math.cos(a) * 0.34, 0.06, Math.sin(a) * 0.18 + 0.05);
        g.add(led);
      }
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.42), new THREE.MeshBasicMaterial({ color: 0xffae00, transparent: true, opacity: 0.7 }));
      topBar.position.y = 1.25; g.add(topBar);
      return g;
    },

    /* 墙体发光带（ART §2.2）：几何体 + 材质分开返回，供 buildThree 用 InstancedMesh 批量实例化 */
    decoStripGeometry(cell) {
      const THREE = T(); if (!THREE) return null;
      return new THREE.BoxGeometry(cell * 1.02, 0.1, cell * 1.02);
    },
    decoStripMaterial(color) {
      const THREE = T(); if (!THREE) return null;
      return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55 });
    },
    /* 单条光带 Mesh（便捷版，用于非实例化场景/调试） */
    decoWallStrip(color, cell) {
      const THREE = T(); if (!THREE) return null;
      return new THREE.Mesh(Models.decoStripGeometry(cell), Models.decoStripMaterial(color));
    },

    /* 出生舱起降环（ART/LEVEL §3.5）：平铺发光环，置于 spawnPoint */
    decoChamberRing(color, radius) {
      const THREE = T(); if (!THREE) return null;
      const m = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.05, radius - 0.12), radius, 16, 24),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, side: THREE.DoubleSide })
      );
      m.rotation.x = -Math.PI / 2; m.position.y = 0.02;
      return m;
    },

    /* 出生舱拱门（LEVEL §3.5）：双柱 + 顶部发光横梁 */
    decoArch(color, H, C) {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const pm = mat(0x0a0a16, { emissive: color, emissiveIntensity: 0.25 });
      for (let s = -1; s <= 1; s += 2) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, H, 6), pm);
        p.position.set(s * (C * 0.5 + 0.12), H / 2, 0); g.add(p);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(C + 0.24, 0.14, 0.14), new THREE.MeshBasicMaterial({ color }));
      beam.position.y = H + 0.07; g.add(beam);
      return g;
    },
  };

  NB.Models = Models;
})(window.NB = window.NB || {});
