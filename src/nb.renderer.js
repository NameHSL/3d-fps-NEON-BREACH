/* ============================================================
   nb.renderer.js — Three.js scene, camera, lighting, render
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG } = NB;
  const T = () => (window.THREE || NB.THREE);

  const Renderer = {
    renderer: null, scene: null, camera: null,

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
      const amb = new THREE.AmbientLight(0x5566aa, 1.15); this.scene.add(amb);
      const hemi = new THREE.HemisphereLight(0x6677cc, 0x180f30, 1.0); this.scene.add(hemi);
      const dir = new THREE.DirectionalLight(0xaabbff, 0.7); dir.position.set(5, 10, 3); this.scene.add(dir);

      window.addEventListener('resize', () => this.resize());
      return true;
    },

    resize() {
      if (!this.renderer || !this.camera) return;
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      if (NB.HUD) NB.HUD.resize();
    },

    render() { if (this.renderer && this.scene && this.camera) this.renderer.render(this.scene, this.camera); },

    get width() { return window.innerWidth; },
    get height() { return window.innerHeight; },
  };

  NB.Renderer = Renderer;
})(window.NB = window.NB || {});
