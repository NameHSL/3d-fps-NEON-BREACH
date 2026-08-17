/* ============================================================
   nb.renderer.js — Three.js scene, camera, lighting, render
   层带氛围（setMood/setAlert）、瞬态光池（flashLight）、
   尘埃/星空远景（ART_DESIGN.md §2.4/§2.5/§2.6/§3.4/§3.5）
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG } = NB;
  const T = () => (window.THREE || NB.THREE);

  /* R2（P1-11）画质档位解析：优先 NB.Settings.quality（Settings.init 自动检测），
     缺失时按 CFG.RENDER_QUALITY.detect 同规则现场检测；均不可用回落标准档。
     标准档数值 = 现状（尘埃 600 / 星空 500）。 */
  const quality = () => {
    const q = NB.Settings && NB.Settings.quality;
    if (q === 'low' || q === 'std') return q;
    const RQ = NB.CFG && NB.CFG.RENDER_QUALITY;
    if (RQ && RQ.detect) {
      try {
        const w = window || {};
        return RQ.detect({
          devicePixelRatio: w.devicePixelRatio || 1, dpr: w.devicePixelRatio || 1,
          width: w.innerWidth || 1280,
          cores: (w.navigator && w.navigator.hardwareConcurrency) || 4,
        });
      } catch (e) { /* 检测失败回落标准档 */ }
    }
    return 'std';
  };
  const tierValue = (key, def) => {
    const RQ = NB.CFG && NB.CFG.RENDER_QUALITY;
    const q = quality();
    return (RQ && RQ[q] && RQ[q][key] != null) ? RQ[q][key] : def;
  };

  /* 层带氛围表（本地兜底；nb.core.js 合入 CFG.MOOD 后以 CFG 为准，数值一致） */
  const MOOD = {
    bands: [
      { min: 1,  fog: 0x0c0628, bg: 0x0c0628, amb: 0x5566aa, accent: 0x00e6ff },
      { min: 4,  fog: 0x1a0424, bg: 0x1a0424, amb: 0xaa4466, accent: 0xff2bd6 },
      { min: 7,  fog: 0x24060e, bg: 0x24060e, amb: 0xaa4444, accent: 0xff4455 },
      { min: 10, fog: 0x2a0410, bg: 0x2a0410, amb: 0xcc3333, accent: 0xff2233 },
    ],
    bossFogFar: 40,
    alert: { fog: 0x3a0410, bg: 0x2a0410, amb: 0xff4444 },
  };

  const Renderer = {
    renderer: null, scene: null, camera: null,
    _alert: false, _flashes: [], _dust: null, _dustVel: [], _sky: null, _lastT: 0,

    init(canvas) {
      const THREE = T(); if (!THREE) return false;
      try {
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      } catch (e) { console.error('WebGL unavailable', e); return false; }
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(window.innerWidth, window.innerHeight);

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(CFG.FOG_COLOR);
      this.scene.fog = new THREE.Fog(CFG.FOG_COLOR, CFG.FOG_NEAR, CFG.FOG_FAR);

      this.camera = new THREE.PerspectiveCamera(CFG.FOV, window.innerWidth / window.innerHeight, 0.05, CFG.FAR);
      this.scene.add(this.camera); // so camera children (weapons/flashlight) render

      // mood lighting — kept low so the flashlight reads
      this._ambBase = 1.15;
      this._amb = new THREE.AmbientLight(0x5566aa, this._ambBase); this.scene.add(this._amb);
      const hemi = new THREE.HemisphereLight(0x6677cc, 0x180f30, 1.0); this.scene.add(hemi);
      this._dir = new THREE.DirectionalLight(0xaabbff, 0.7); this._dir.position.set(5, 10, 3); this.scene.add(this._dir);
      this._ambColor = 0x5566aa;

      // 远景星空（默认隐藏；Boss 层天窗打开后由 setMood 显示）
      this._buildSky();

      // 漂浮尘埃（环绕玩家，单次 draw call）
      this._buildDust();

      window.addEventListener('resize', () => this.resize());
      return true;
    },

    /* 星空：半径 90 上半球均匀 N 点（ART §2.5；N 按画质档分档，低配 250 / 标准 500 = 现状） */
    _skyGeom() {
      const THREE = T();
      const N = tierValue('sky', 500);
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const a = Math.random() * Math.PI * 2;
        const el = Math.asin(Math.random());           // 0..π/2 仰角（上半球）
        const r = 90;
        pos[i * 3] = Math.cos(el) * Math.cos(a) * r;
        pos[i * 3 + 1] = Math.sin(el) * r;
        pos[i * 3 + 2] = Math.cos(el) * Math.sin(a) * r;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      return g;
    },

    /* 重建星空 Points（先回收旧几何/材质，防重复 init/换档泄漏；R2 资源生命周期） */
    _buildSky() {
      const THREE = T(); if (!THREE || !this.scene) return null;
      if (this._sky) {
        if (this._sky.parent) this._sky.parent.remove(this._sky);
        if (this._sky.geometry) this._sky.geometry.dispose();
        if (this._sky.material) this._sky.material.dispose();
        this._sky = null;
      }
      const sky = new THREE.Points(this._skyGeom(), new THREE.PointsMaterial({ size: 0.5, color: 0xaaccff, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
      sky.frustumCulled = false;
      sky.visible = false;
      this._sky = sky;
      this.scene.add(sky);
      return sky;
    },

    /* 尘埃粒子：N 点，32×6×32 盒内环绕玩家（ART §2.4；N 按画质档分档，低配 300 / 标准 600 = 现状） */
    _buildDust() {
      const THREE = T(); if (!THREE || !this.scene) return;
      // 重建前回收旧尘埃（防重复调用/换档泄漏）
      if (this._dust) {
        if (this._dust.parent) this._dust.parent.remove(this._dust);
        if (this._dust.geometry) this._dust.geometry.dispose();
        if (this._dust.material) this._dust.material.dispose();
        this._dust = null;
      }
      const N = tierValue('dust', 600);
      const pos = new Float32Array(N * 3);
      this._dustVel = [];
      for (let i = 0; i < N; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 32;
        pos[i * 3 + 1] = Math.random() * 6;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 32;
        this._dustVel.push((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.6);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ size: 0.06, color: 0x88ccff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
      this._dust = new THREE.Points(g, m);
      this._dust.frustumCulled = false;
      this.scene.add(this._dust);
    },

    updateDust(dt, px, pz) {
      const d = this._dust; if (!d) return;
      const pos = d.geometry.attributes.position;
      const vel = this._dustVel;
      const R = 16, H = 6;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) + vel[i * 3] * dt;
        let y = pos.getY(i) + vel[i * 3 + 1] * dt;
        let z = pos.getZ(i) + vel[i * 3 + 2] * dt;
        // 以玩家为中心环绕（稳健取模，避免负数）
        x = (((x - px + R) % (2 * R)) + 2 * R) % (2 * R) - R + px;
        z = (((z - pz + R) % (2 * R)) + 2 * R) % (2 * R) - R + pz;
        if (y < 0) y += H; else if (y > H) y -= H;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    },

    resize() {
      if (!this.renderer || !this.camera) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (NB.HUD) NB.HUD.resize();
    },

    render() {
      if (!this.renderer || !this.scene || !this.camera) return;
      const now = performance.now();
      const dt = this._lastT ? Math.min(0.05, (now - this._lastT) / 1000) : 0.016;
      this._lastT = now;
      // 瞬态光池衰减（ART §3.4）
      for (const f of this._flashes) {
        if (f.dead) continue;
        f.t += dt;
        const k = Math.max(0, 1 - f.t / f.life);
        if (k <= 0) { f.light.intensity = 0; f.dead = true; continue; }
        f.light.intensity = f.int0 * k;
      }
      // Boss 红色警报脉冲（ART §3.5）
      if (this._alert && this._amb) this._amb.intensity = this._ambBase * (1 + Math.sin(now / 180) * 0.26);
      // 尘埃环绕玩家（零新调度：并入 render 每帧驱动）
      const P = NB.Player;
      if (this._dust) this.updateDust(dt, P ? P.x : 0, P ? P.z : 0);
      this.renderer.render(this.scene, this.camera);
    },

    /* 层带氛围：雾/背景/环境光随层演变（ART §2.6 / 契约 §6.4） */
    setMood(level, isBoss) {
      const THREE = T(); if (!THREE || !this.scene) return;
      const mood = (NB.CFG && NB.CFG.MOOD) || MOOD;
      const bands = mood.bands || MOOD.bands;
      let band = bands[0];
      for (const b of bands) if (level >= (b.min || 1)) band = b;
      if (this.scene.background) this.scene.background.setHex(band.bg);
      if (this.scene.fog) {
        this.scene.fog.color.setHex(band.fog);
        this.scene.fog.far = isBoss ? (mood.bossFogFar || 40) : CFG.FOG_FAR;
      }
      this._ambColor = band.amb;
      if (this._amb) { this._amb.color.setHex(band.amb); this._amb.intensity = this._ambBase; }
      if (this._sky) this._sky.visible = !!isBoss;   // 天窗打开 → 星空可见
      if (isBoss) this.setAlert(true);
      else this._alert = false;
    },

    /* Boss 红色警报光（ART §3.5） */
    setAlert(on) {
      const mood = (NB.CFG && NB.CFG.MOOD) || MOOD;
      const al = mood.alert || MOOD.alert;
      this._alert = !!on;
      if (!this.scene) return;
      if (on) {
        if (this.scene.background) this.scene.background.setHex(al.bg);
        if (this.scene.fog) this.scene.fog.color.setHex(al.fog);
        if (this._amb) this._amb.color.setHex(al.amb);
      } else if (this._amb) {
        this._amb.color.setHex(this._ambColor || 0x5566aa);   // 由 _loadLevel 的 setMood 恢复层带
      }
    },

    /* 瞬态闪光光池（≤3 槽；drone 自爆 / Boss nova / 击杀）（ART §3.4） */
    flashLight(color, x, y, z, intensity, life) {
      const THREE = T(); if (!THREE || !this.scene) return;
      let f = this._flashes.find(fl => fl.dead);
      if (!f) {
        if (this._flashes.length >= 3) return;   // 瞬态光池上限
        const light = new THREE.PointLight(color, 0, 12, 2);
        this.scene.add(light);
        f = { light, t: 0, life: 0, int0: 0, dead: true };
        this._flashes.push(f);
      }
      f.light.color.setHex(color);
      f.light.position.set(x, y, z);
      f.int0 = intensity;
      f.light.intensity = intensity;
      f.t = 0; f.life = life || 0.3; f.dead = false;
    },

    /* 主题应用（LEVEL_DESIGN §3.1 / §6）：背景与雾随 theme 变（fog 缺失则创建） */
    applyTheme(theme) {
      const THREE = T(); if (!THREE || !this.scene || !theme) return;
      if (this.scene.background) this.scene.background.setHex(theme.fog);
      if (!this.scene.fog) this.scene.fog = new THREE.Fog(theme.fog, CFG.FOG_NEAR, CFG.FOG_FAR);
      else this.scene.fog.color.setHex(theme.fog);
    },

    get width() { return window.innerWidth; },
    get height() { return window.innerHeight; },
  };

  NB.Renderer = Renderer;
})(window.NB = window.NB || {});
