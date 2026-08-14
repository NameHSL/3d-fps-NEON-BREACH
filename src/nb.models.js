/* ============================================================
   nb.models.js — procedural 3D model builders (no external assets)
   Enemies, weapons, pickups, projectiles, glow sprites.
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

  const Models = {
    glowSprite, glowTex,

    /* ---------------- ENEMIES ---------------- */
    enemy(type) {
      const THREE = T(); if (!THREE) return null;
      const def = NB.CFG.ENEMIES[type];
      const col = def.color;
      const g = new THREE.Group();
      g.userData.type = type;

      if (type === 'core') {
        // floating energy core: dark icosahedron + spinning ring + bright eye + halo
        const body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mat(0x0a0a18, { emissive: col, emissiveIntensity: 0.45, metalness: 0.7, roughness: 0.3 }));
        g.add(body);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 8, 28), new THREE.MeshBasicMaterial({ color: col }));
        ring.rotation.x = Math.PI / 2; g.add(ring); g.userData.ring = ring;
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 8, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.6 }));
        g.add(ring2); g.userData.ring2 = ring2;
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.z = 0.34; g.add(eye);
        g.userData.glow = glowSprite(col, 1.7);
      } else if (type === 'stalker') {
        // spider bot: low body + 6 legs + glowing eyes
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.62), mat(0x07070f, { emissive: col, emissiveIntensity: 0.2, metalness: 0.6, roughness: 0.5 }));
        body.position.y = 0.42; g.add(body);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.04), new THREE.MeshBasicMaterial({ color: col }));
        visor.position.set(0, 0.46, 0.3); g.add(visor);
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
      } else { // mech (heavy)
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.5), mat(0x0c0a16, { emissive: col, emissiveIntensity: 0.18, metalness: 0.7, roughness: 0.35 }));
        torso.position.y = 1.0; g.add(torso);
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshBasicMaterial({ color: col }));
        core.position.set(0, 1.05, 0.27); g.add(core); g.userData.core = core;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.34), mat(0x0a0a14, { metalness: 0.8, roughness: 0.3 }));
        head.position.set(0, 1.55, 0); g.add(head);
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.07, 0.05), new THREE.MeshBasicMaterial({ color: col }));
        visor.position.set(0, 1.58, 0.18); g.add(visor);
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
      g.scale.setScalar(def.scale);
      return g;
    },

    /* ---------------- WEAPONS (viewmodel, child of camera) ---------------- */
    weapon(key) {
      const THREE = T(); if (!THREE) return null;
      const def = NB.CFG.WEAPONS.find(w => w.key === key);
      const col = def.color;
      const g = new THREE.Group();
      const dark = mat(0x0b0b16, { metalness: 0.75, roughness: 0.32 });
      const accent = mat(0x05050c, { emissive: col, emissiveIntensity: 0.7, metalness: 0.5, roughness: 0.4 });

      if (key === 'pistol') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.34), dark); body.position.set(0, -0.02, -0.1); g.add(body);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.12), dark); grip.position.set(0, -0.16, 0.02); grip.rotation.x = 0.3; g.add(grip);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 10), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.32); g.add(barrel);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), accent); strip.position.set(0, 0.06, -0.12); g.add(strip);
      } else if (key === 'shotgun') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.4), dark); body.position.set(0, -0.02, -0.08); g.add(body);
        const stock = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.18), dark); stock.position.set(0, -0.14, 0.1); g.add(stock);
        for (let s = -1; s <= 1; s += 2) {
          const b = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 10), dark); b.rotation.x = Math.PI / 2; b.position.set(s * 0.05, 0.03, -0.34); g.add(b);
        }
        const pump = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.12), accent); pump.position.set(0, -0.06, -0.22); g.add(pump);
      } else { // smg
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.32), dark); body.position.set(0, -0.02, -0.08); g.add(body);
        const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.1), dark); mag.position.set(0, -0.18, 0.0); g.add(mag);
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.26, 8), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.03, -0.3); g.add(barrel);
        for (let i = 0; i < 3; i++) { const coil = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), accent); coil.rotation.y = Math.PI / 2; coil.position.set(0, 0.03, -0.2 - i * 0.06); g.add(coil); }
      }

      const flash = flashSprite(col, 0.5); flash.position.set(0, 0.03, -0.5); g.add(flash);
      g.userData.flash = flash;
      g.userData.color = col;
      g.userData.key = key;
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
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.02, 6, 24), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }));
      ring.rotation.x = Math.PI / 2; g.add(ring);
      const halo = glowSprite(col, 1.3); g.add(halo);
      g.userData.color = col;
      return g;
    },

    /* ---------------- PROJECTILE ---------------- */
    projectile(color) {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      g.add(core);
      const halo = glowSprite(color, 0.8); g.add(halo);
      return g;
    },

    /* ---------------- impact burst (small group for hit sparks) ---------------- */
    impactBurst(color) {
      const THREE = T(); if (!THREE) return null;
      const g = new THREE.Group();
      const halo = glowSprite(color, 0.7); g.add(halo);
      g.userData.life = 0.3; g.userData.maxLife = 0.3;
      return g;
    },
  };

  NB.Models = Models;
})(window.NB = window.NB || {});
