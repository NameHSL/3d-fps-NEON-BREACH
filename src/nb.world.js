/* ============================================================
   nb.world.js — procedural maze, 3D geometry, grid collision
   Walls rendered as per-region InstancedMesh with emissive trim.
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);

  // neon palette indexed by region
  const PALETTE = [0x00e6ff, 0xff2bd6, 0x8a5cff, 0xffae00, 0x19ff9c];

  const World = {
    grid: [], gridW: 0, gridH: 0, CELL: CFG.CELL, WALL_H: CFG.WALL_H,
    _meshes: [], _seed: 1,

    // ---- generation (pure grid logic, testable) ----
    generate(level) {
      this._seed = (level * 2654435761) >>> 0;
      const rng = util.makeRng(this._seed);
      const N = util.clamp(7 + Math.floor(level * 0.8), 7, 15);
      const w = 2 * N + 1, h = 2 * N + 1;
      this.gridW = w; this.gridH = h;
      const m = [];
      for (let y = 0; y < h; y++) m.push(new Array(w).fill(1));
      const visited = [];
      for (let y = 0; y < N; y++) visited.push(new Array(N).fill(false));
      const stack = [[0, 0]]; visited[0][0] = true; m[1][1] = 0;
      const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      while (stack.length) {
        const [cx, cy] = stack[stack.length - 1];
        const opts = [];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && nx < N && ny >= 0 && ny < N && !visited[ny][nx]) opts.push([nx, ny, dx, dy]);
        }
        if (opts.length) {
          const o = opts[(rng() * opts.length) | 0];
          visited[o[1]][o[0]] = true;
          m[1 + cy * 2 + o[3]][1 + cx * 2 + o[2]] = 0;
          m[1 + o[1] * 2][1 + o[0] * 2] = 0;
          stack.push([o[0], o[1]]);
        } else stack.pop();
      }
      // extra openings (loops) + small rooms
      const extra = Math.floor(N * N * 0.12);
      for (let i = 0; i < extra; i++) {
        const x = 1 + ((rng() * (w - 2)) | 0), y = 1 + ((rng() * (h - 2)) | 0);
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1) m[y][x] = 0;
      }
      const rooms = 2 + (level % 3);
      for (let r = 0; r < rooms; r++) {
        const rw = 3 + ((rng() * 3) | 0), rh = 3 + ((rng() * 3) | 0);
        const rx = 1 + ((rng() * (w - rw - 2)) | 0), ry = 1 + ((rng() * (h - rh - 2)) | 0);
        for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) m[y][x] = 0;
      }
      // store region index in wall value: paletteIndex+1
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (m[y][x] === 1) {
          const region = (Math.floor(x / 6) + Math.floor(y / 6)) % PALETTE.length;
          m[y][x] = region + 1; // 1..PALETTE.length
        }
      }
      // ensure spawn open
      m[1][1] = 0; m[1][2] = 0; m[2][1] = 0;
      this.grid = m;
      return m;
    },

    isWallCell(mx, my) {
      if (mx < 0 || my < 0 || mx >= this.gridW || my >= this.gridH) return true;
      return this.grid[my][mx] > 0;
    },
    regionColor(mx, my) {
      if (this.isWallCell(mx, my)) {
        const v = this.grid[my][mx];
        return PALETTE[(v - 1) % PALETTE.length];
      }
      return 0x444444;
    },
    worldBlocked(wx, wz) {
      return this.isWallCell(Math.floor(wx / this.CELL), Math.floor(wz / this.CELL));
    },
    // circle-vs-grid sliding collision; returns resolved {x,z}
    collideMove(x, z, nx, nz, r) {
      let rx = nx, rz = nz;
      const sx = nx >= x ? 1 : -1, sz = nz >= z ? 1 : -1;
      // X axis
      if (this.worldBlocked(nx + sx * r, z)) rx = x;
      // Z axis (use resolved X)
      if (this.worldBlocked(rx, nz + sz * r)) rz = z;
      // safety: never end inside a wall
      if (this.worldBlocked(rx, rz)) { rx = x; rz = z; }
      return { x: rx, z: rz };
    },
    // raycast across grid (DDA) -> distance to wall (world units) or maxRange
    raycast(ox, oz, angle, maxRange) {
      const dx = Math.cos(angle), dz = Math.sin(angle);
      // (forward(yaw) = (-sin,-cos)); here angle is a world direction angle: treat dx=cos,dz=sin
      let mapX = Math.floor(ox / this.CELL), mapZ = Math.floor(oz / this.CELL);
      const ddx = Math.abs(1 / dx), ddz = Math.abs(1 / dz);
      let stepX, stepZ, sideX, sideZ;
      if (dx < 0) { stepX = -1; sideX = (ox / this.CELL - mapX) * ddx; }
      else { stepX = 1; sideX = (mapX + 1 - ox / this.CELL) * ddx; }
      if (dz < 0) { stepZ = -1; sideZ = (oz / this.CELL - mapZ) * ddz; }
      else { stepZ = 1; sideZ = (mapZ + 1 - oz / this.CELL) * ddz; }
      let guard = 0, side = 0;
      while (guard++ < 256) {
        if (sideX < sideZ) { sideX += ddx; mapX += stepX; side = 0; }
        else { sideZ += ddz; mapZ += stepZ; side = 1; }
        if (this.isWallCell(mapX, mapZ)) {
          const perp = side === 0 ? (sideX - ddx) : (sideZ - ddz);
          return Math.min(perp * this.CELL, maxRange);
        }
      }
      return maxRange;
    },

    // true if no wall between two world points (2D horizontal ray)
    lineOfSight(ax, az, bx, bz) {
      const d = Math.hypot(bx - ax, bz - az);
      if (d < 0.001) return true;
      const ang = Math.atan2(bz - az, bx - ax);
      return this.raycast(ax, az, ang, d) >= d - 0.3;
    },

    openCells() {
      const out = [];
      for (let y = 1; y < this.gridH - 1; y++) for (let x = 1; x < this.gridW - 1; x++)
        if (this.grid[y][x] === 0) out.push([x, y]);
      return out;
    },
    cellToWorld(cx, cz) { return [(cx + 0.5) * this.CELL, (cz + 0.5) * this.CELL]; },

    // ---- 3D geometry build (needs THREE) ----
    buildThree(scene) {
      this.dispose();
      const THREE = T(); if (!THREE) return;
      this._meshes = [];
      const C = this.CELL, H = this.WALL_H;
      const fw = this.gridW * C, fh = this.gridH * C;

      // floor with neon grid texture
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x12122c, roughness: 0.7, metalness: 0.3,
        emissive: 0xffffff, emissiveIntensity: 0.0,
      });
      const tex = this._gridTexture(THREE);
      if (tex) { floorMat.map = tex; floorMat.emissiveMap = tex; floorMat.emissive = 0xffffff; floorMat.emissiveIntensity = 0.9; }
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), floorMat);
      floor.rotation.x = -Math.PI / 2; floor.position.set(fw / 2 - C / 2, 0, fh / 2 - C / 2);
      floor.receiveShadow = false; floor.frustumCulled = false;
      scene.add(floor); this._meshes.push(floor);

      // ceiling
      const ceilMat = new THREE.MeshStandardMaterial({ color: 0x100828, roughness: 0.85, metalness: 0.15 });
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), ceilMat);
      ceil.rotation.x = Math.PI / 2; ceil.position.set(fw / 2 - C / 2, H, fh / 2 - C / 2);
      ceil.frustumCulled = false;
      scene.add(ceil); this._meshes.push(ceil);

      // group wall cells by region for per-color InstancedMesh
      const byRegion = {};
      for (let y = 0; y < this.gridH; y++) for (let x = 0; x < this.gridW; x++) {
        const v = this.grid[y][x];
        if (v > 0) { (byRegion[v] = byRegion[v] || []).push([x, y]); }
      }
      const wallGeom = new THREE.BoxGeometry(C, H, C);
      const capGeom = new THREE.BoxGeometry(C * 1.02, 0.12, C * 1.02);
      for (const k in byRegion) {
        const list = byRegion[k];
        const color = PALETTE[(k - 1) % PALETTE.length];
        const mat = new THREE.MeshStandardMaterial({
          color: 0x1c1a38, emissive: color, emissiveIntensity: 0.6, metalness: 0.4, roughness: 0.45,
        });
        const inst = new THREE.InstancedMesh(wallGeom, mat, list.length);
        inst.frustumCulled = false;   // instances span the whole maze; never cull by geometry origin
        inst.castShadow = false; inst.receiveShadow = false;
        const m4 = new THREE.Matrix4();
        list.forEach((c, i) => { const [wx, wz] = this.cellToWorld(c[0], c[1]); m4.makeTranslation(wx, H / 2, wz); inst.setMatrixAt(i, m4); });
        inst.instanceMatrix.needsUpdate = true;
        scene.add(inst); this._meshes.push(inst);

        // glowing top cap
        const capMat = new THREE.MeshBasicMaterial({ color: color });
        const cap = new THREE.InstancedMesh(capGeom, capMat, list.length);
        cap.frustumCulled = false;
        list.forEach((c, i) => { const [wx, wz] = this.cellToWorld(c[0], c[1]); m4.makeTranslation(wx, H, wz); cap.setMatrixAt(i, m4); });
        cap.instanceMatrix.needsUpdate = true;
        scene.add(cap); this._meshes.push(cap);
      }

      // a few decorative neon pillars in open cells
      const cells = this.openCells();
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x111122, emissive: 0x00ffff, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 });
      const pillarGeom = new THREE.CylinderGeometry(0.08, 0.08, H, 8);
      const rng = util.makeRng(this._seed ^ 0x9e3779b9);
      for (let i = 0; i < Math.floor(cells.length / 7); i++) {
        const c = cells[(rng() * cells.length) | 0];
        if (!c) break;
        if (util.dist(c[0], c[1], 1, 1) < 3) continue;
        const [wx, wz] = this.cellToWorld(c[0], c[1]);
        const p = new THREE.Mesh(pillarGeom, pillarMat);
        p.position.set(wx, H / 2, wz); scene.add(p); this._meshes.push(p);
      }
    },

    _gridTexture(THREE) {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 128;
        const cx = cv.getContext('2d');
        cx.fillStyle = '#0a0820'; cx.fillRect(0, 0, 128, 128);
        cx.strokeStyle = '#22e6ff'; cx.lineWidth = 3; cx.strokeRect(1, 1, 126, 126);
        cx.strokeStyle = 'rgba(60,210,255,0.45)'; cx.lineWidth = 1;
        cx.beginPath(); cx.moveTo(64, 0); cx.lineTo(64, 128); cx.moveTo(0, 64); cx.lineTo(128, 64); cx.stroke();
        const tex = new THREE.CanvasTexture(cv);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(this.gridW, this.gridH);
        return tex;
      } catch (e) { return null; }
    },

    dispose() {
      for (const m of this._meshes) {
        if (m.parent) m.parent.remove(m);
        if (m.geometry && !m._shared) m.geometry.dispose();
        if (m.material) { /* shared mats kept */ }
      }
      this._meshes = [];
    },
  };

  NB.World = World;
})(window.NB = window.NB || {});
