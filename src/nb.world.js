/* ============================================================
   nb.world.js — procedural maze, 3D geometry, grid collision
   Walls rendered as per-region InstancedMesh with emissive trim.
   Depth themes (palette/floor/fog/accent evolve with level),
   dead-end rewards, secret rooms, Boss arena (LEVEL_DESIGN §3).
   ============================================================ */
(function (NB) {
  'use strict';
  const { CFG, util } = NB;
  const T = () => (window.THREE || NB.THREE);

  // fallback palette/themes (CFG.THEMES wins when merged in nb.core.js)
  const PALETTE_BASE = [0x00e6ff, 0xff2bd6, 0x8a5cff, 0xffae00, 0x19ff9c];
  const THEME_FALLBACK = [
    { name: '初始化层', maxLevel: 2, palette: PALETTE_BASE.slice(), floor: 0x12122c, fog: 0x0c0628, accent: 0x00e6ff },
    { name: '失稳层', maxLevel: 4, palette: [0xff3355, 0xffae00, 0xff2bd6, 0x8a5cff, 0x19ff9c], floor: 0x180a18, fog: 0x16061c, accent: 0xff2bd6 },
    { name: '崩溃层', maxLevel: 8, palette: [0x8a5cff, 0x19ff9c, 0x00e6ff, 0xffae00, 0xff2bd6], floor: 0x0d1030, fog: 0x0a0630, accent: 0x8a5cff },
    { name: '终末层', maxLevel: 99, palette: [0xff3355, 0xffffff, 0xffae00, 0xff2bd6, 0x8a5cff], floor: 0x1c0a12, fog: 0x1c0408, accent: 0xff3355 },
  ];
  // obstacle tile values (CFG.TILE wins when merged in nb.core.js)
  const TILE = CFG.TILE || { PILLAR: 6, CRATE: 7, BARRIER: 8, BUNKER: 9 };
  const bossEvery = () => ((CFG.BOSS && CFG.BOSS.every) || 5);

  const World = {
    grid: [], gridW: 0, gridH: 0, CELL: CFG.CELL, WALL_H: CFG.WALL_H,
    _meshes: [], _geoms: null, _mats: null, _texs: null,   // _geoms/_mats/_texs：本层资源清单（dispose 回收）
    _seed: 1, _chamberIdx: null,
    theme: null, palette: null,
    _arenaCell: null, _arenaCells: null,
    _secretCells: null, _secretReward: null, _secretDoor: null,
    _deadEnds: [],

    // ---- depth theme (pure selection, LEVEL_DESIGN §3.1 / §6) ----
    themeForLevel(level) {
      const themes = (CFG.THEMES && CFG.THEMES.length) ? CFG.THEMES : THEME_FALLBACK;
      for (const t of themes) if (t.maxLevel >= level) return t;
      return themes[themes.length - 1];
    },
    /* R2（P1-12 色盲模式，契约 §5.3）：按模式替换调色板。
       复制后逐色经 NB.Palette.map 映射（mode=0 恒等 → 正常模式零变化），
       不改写 theme.palette 本体（themeForLevel 返回共享引用，避免污染其他层）；
       regionColor / buildThree / HUD 小地图读 this.palette，自动跟随。 */
    setPaletteMode(mode) {
      const base = (this.theme && this.theme.palette) || PALETTE_BASE;
      const mapC = (NB.Palette && NB.Palette.map) ? NB.Palette.map : (c) => c;
      this.palette = base.map(c => mapC(c, mode || 0));
      return this.palette;
    },
    isChamberCell(cx, cz) { return !!(this._chamberIdx && this._chamberIdx.has(cz * this.gridW + cx)); },
    deadEndCells() { return this._deadEnds.slice(); },
    secretRoomCell() { return this._secretReward ? this._secretReward.slice() : null; },

    // ---- generation (pure grid logic, testable) ----
    generate(level) {
      this._seed = (level * 2654435761) >>> 0;
      const rng = util.makeRng(this._seed);
      const N = util.clamp(8 + Math.floor(level * 0.9), 8, 16);
      const w = 2 * N + 1, h = 2 * N + 1;
      this.gridW = w; this.gridH = h;
      const m = [];
      for (let y = 0; y < h; y++) m.push(new Array(w).fill(1));
      this._chamberIdx = new Set();
      this._arenaCells = new Set();
      this._secretCells = new Set();
      this._secretReward = null; this._secretDoor = null;
      this._arenaCell = null; this._deadEnds = [];
      const idx = (y, x) => y * w + x;
      const openNb = (x, y) => {   // count of open (===0) 4-neighbors
        let n = 0;
        if (y > 0 && m[y - 1][x] === 0) n++;
        if (y < h - 1 && m[y + 1][x] === 0) n++;
        if (x > 0 && m[y][x - 1] === 0) n++;
        if (x < w - 1 && m[y][x + 1] === 0) n++;
        return n;
      };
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
      const roomCells = [];
      let bestRoom = null;
      for (let r = 0; r < rooms; r++) {
        const rw = 3 + ((rng() * 3) | 0), rh = 3 + ((rng() * 3) | 0);
        const rx = 1 + ((rng() * (w - rw - 2)) | 0), ry = 1 + ((rng() * (h - rh - 2)) | 0);
        for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) { m[y][x] = 0; roomCells.push([x, y]); }
        if (!bestRoom || rw * rh > bestRoom.area) bestRoom = { rx, ry, rw, rh, area: rw * rh };
      }

      // --- Boss arena (LEVEL_DESIGN §3.6): carve a 5x5 open field at the
      //     region farthest from the spawn chamber; record center cell ---
      if (level % bossEvery() === 0) {
        let best = null, bestScore = -1;
        for (let cy = 3; cy < h - 6; cy++) for (let cx = 3; cx < w - 6; cx++) {
          let open = 0;
          for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) if (m[cy + dy][cx + dx] === 0) open++;
          if (open < 4) continue;                 // prefer mostly-open area (cheap carve)
          const d = util.dist(cx + 2, cy + 2, 1, 1);
          if (d < 7) continue;                    // keep away from spawn chamber
          const score = d * 100 + open;           // farthest wins, open cells break ties
          if (score > bestScore) { bestScore = score; best = [cx, cy]; }
        }
        if (!best) best = [Math.floor((w - 5) / 2), Math.floor((h - 5) / 2)];
        for (let dy = 0; dy < 5; dy++) for (let dx = 0; dx < 5; dx++) {
          m[best[1] + dy][best[0] + dx] = 0;
          this._arenaCells.add(idx(best[1] + dy, best[0] + dx));
        }
        this._arenaCell = [best[0] + 2, best[1] + 2];
      } else if (bestRoom) {
        // normal layer: remember largest-room centroid (arenaForBoss fallback)
        this._arenaCell = [bestRoom.rx + (bestRoom.rw >> 1), bestRoom.ry + (bestRoom.rh >> 1)];
      }

      // --- obstacles inside rooms (never in 1-wide corridors): 6 pillar / 7 crate /
      //     8 barrier / 9 bunker. Weighted by depth band (LEVEL_DESIGN §3.4) ---
      const obstacleTarget = Math.min(roomCells.length, 4 + Math.floor(N * 0.8) + Math.floor(level * 0.5));
      const weights = level >= 5
        ? [[TILE.PILLAR, 0.3], [TILE.CRATE, 0.3], [TILE.BARRIER, 0.2], [TILE.BUNKER, 0.2]]
        : level >= 3
          ? [[TILE.PILLAR, 0.4], [TILE.CRATE, 0.4], [TILE.BARRIER, 0.2]]
          : [[TILE.PILLAR, 0.5], [TILE.CRATE, 0.5]];
      const pickTile = () => { const r = rng(); let acc = 0; for (const [v, p] of weights) { acc += p; if (r < acc) return v; } return TILE.PILLAR; };
      for (let i = 0; i < obstacleTarget; i++) {
        const c = roomCells[(rng() * roomCells.length) | 0];
        const x = c[0], y = c[1];
        if (m[y][x] !== 0) continue;                 // already used / not open
        if (util.dist(x, y, 1, 1) < 3.5) continue;   // keep spawn chamber clear
        if (this._arenaCells.has(idx(y, x))) continue; // keep arena field clear
        let nb = 0;
        if (m[y + 1][x] === 0) nb++; if (m[y - 1][x] === 0) nb++;
        if (m[y][x + 1] === 0) nb++; if (m[y][x - 1] === 0) nb++;
        if (nb < 4) continue;                        // room interior only, keep maze connected
        m[y][x] = pickTile();
      }

      // --- secret room (L>=2, one per layer, LEVEL_DESIGN §3.3): pick a far dead-end,
      //     open a 2x2 room through its closed-side wall ---
      if (level >= 2) {
        const candidates = [];
        for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
          if (m[y][x] !== 0) continue;
          if (this._arenaCells.has(idx(y, x))) continue;
          if (util.dist(x, y, 1, 1) <= 6) continue;  // far from spawn chamber
          if (openNb(x, y) !== 1) continue;          // must be a dead end
          candidates.push([x, y]);
        }
        for (let t = 0; t < Math.min(8, candidates.length); t++) {
          const i = (rng() * candidates.length) | 0;
          const dead = candidates.splice(i, 1)[0];
          let op = null;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = dead[0] + dx, ny = dead[1] + dy;
            if (nx > 0 && nx < w - 1 && ny > 0 && ny < h - 1 && m[ny][nx] === 0) { op = [nx, ny]; break; }
          }
          if (!op) continue;
          const door = [dead[0] + (dead[0] - op[0]), dead[1] + (dead[1] - op[1])]; // closed-side wall
          if (door[0] < 1 || door[1] < 1 || door[0] + 1 >= w - 1 || door[1] + 1 >= h - 1) continue;
          if (m[door[1]][door[0]] !== 1) continue;   // door must be a plain wall
          const box = [[0, 0], [1, 0], [0, 1], [1, 1]].map(o => [door[0] + o[0], door[1] + o[1]]);
          let bad = false;
          for (const c of box) if (this._arenaCells.has(idx(c[1], c[0]))) { bad = true; break; }
          if (bad) continue;
          for (const c of box) { m[c[1]][c[0]] = 0; this._secretCells.add(idx(c[1], c[0])); }
          this._secretDoor = door.slice();
          this._secretReward = [door[0] + 1, door[1] + 1];   // cell diagonal to the door
          break;
        }
      }

      // --- dedicated spawn chamber at the top-left corner (enclosed, entrance faces +x) ---
      // wall off a corner block, then carve the chamber + doorway into it
      for (let y = 1; y <= 3; y++) for (let x = 1; x <= 4; x++) m[y][x] = 1;
      const ch = (x, y) => { m[y][x] = 0; this._chamberIdx.add(idx(y, x)); };
      for (let y = 1; y <= 2; y++) for (let x = 1; x <= 3; x++) ch(x, y); // room 3x2
      ch(4, 1); ch(4, 2); // 2-wide doorway on the right
      // extend the doorway right until it meets open maze cells
      let ex = 4;
      for (let k = 0; k < 16; k++) {
        const openNear = ((m[1][ex + 1] === 0 || m[2][ex + 1] === 0) || (m[3] && m[3][ex] === 0));
        if (openNear || ex + 1 >= w - 1) break;
        ch(ex + 1, 1); ch(ex + 1, 2); ex++;
      }
      // walling off the corner may have cut maze paths: reconnect any islands
      this._repairConnectivity(m, 2, 1, w, h);

      // --- dead ends (after everything is carved): open cell with a single open
      //     neighbor, outside chamber / arena / secret room (LEVEL_DESIGN §3.2) ---
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        if (m[y][x] !== 0) continue;
        const i = idx(y, x);
        if (this._chamberIdx.has(i) || this._arenaCells.has(i) || this._secretCells.has(i)) continue;
        if (openNb(x, y) === 1) this._deadEnds.push([x, y]);
      }

      // store region index in wall value: paletteIndex+1
      const palLen = (this.themeForLevel(level).palette || PALETTE_BASE).length;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (m[y][x] === 1) {
          const region = (Math.floor(x / 6) + Math.floor(y / 6)) % palLen;
          m[y][x] = region + 1; // 1..palLen
        }
      }
      this.grid = m;
      // depth theme: palette + floor/fog/accent for buildThree / HUD / renderer
      this.theme = this.themeForLevel(level);
      // R2（P1-12）：palette 经色盲模式映射（复制品，不改写 theme.palette 本体）
      this.setPaletteMode((NB.Settings && NB.Settings.values && NB.Settings.values.palette) || 0);
      return m;
    },
    // BFS reachability map from (sx, sy)
    _flood(m, sx, sy, w, h) {
      const seen = new Uint8Array(h * w);
      const q = [[sy, sx]]; seen[sy * w + sx] = 1;
      let head = 0;
      while (head < q.length) {
        const [y, x] = q[head++];
        for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ny = y + d[0], nx = x + d[1];
          if (ny < 0 || nx < 0 || ny >= h || nx >= w) continue;
          if (m[ny][nx] !== 0 || seen[ny * w + nx]) continue;
          seen[ny * w + nx] = 1; q.push([ny, nx]);
        }
      }
      return seen;
    },
    // true if every open cell is reachable from (sx, sy)
    _reachable(m, sx, sy, w, h) {
      const seen = this._flood(m, sx, sy, w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
        if (m[y][x] === 0 && !seen[y * w + x]) return false;
      return true;
    },
    // open wall gaps to reconnect any islands created by enclosing the chamber.
    // first pass protects the chamber's own walls; second pass is a last resort.
    _repairConnectivity(m, sx, sy, w, h) {
      this._repairPass(m, sx, sy, w, h, false);
      if (!this._reachable(m, sx, sy, w, h)) this._repairPass(m, sx, sy, w, h, true);
    },
    _repairPass(m, sx, sy, w, h, allowChamber) {
      for (let iter = 0; iter < 40; iter++) {
        const seen = this._flood(m, sx, sy, w, h);
        let fixed = false;
        outer:
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          if (m[y][x] !== 0 || seen[y * w + x]) continue; // unreachable open cell
          for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const wy = y + d[0], wx = x + d[1];
            if (wy <= 0 || wx <= 0 || wy >= h - 1 || wx >= w - 1 || m[wy][wx] !== 1) continue;
            if (!allowChamber) {
              let touches = false;
              for (const d2 of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const cy = wy + d2[0], cx = wx + d2[1];
                if (this._chamberIdx && this._chamberIdx.has(cy * w + cx)) { touches = true; break; }
              }
              if (touches) continue;
            }
            for (const d2 of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const ry = wy + d2[0], rx = wx + d2[1];
              if (ry < 0 || rx < 0 || ry >= h || rx >= w) continue;
              if (m[ry][rx] === 0 && seen[ry * w + rx]) { m[wy][wx] = 0; fixed = true; break outer; }
            }
          }
        }
        if (!fixed) break;
      }
    },

    isWallCell(mx, my) {
      if (mx < 0 || my < 0 || mx >= this.gridW || my >= this.gridH) return true;
      return this.grid[my][mx] > 0;
    },
    regionColor(mx, my) {
      if (this.isWallCell(mx, my)) {
        const v = this.grid[my][mx];
        const pal = this.palette || PALETTE_BASE;
        return pal[(v - 1) % pal.length];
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
      const idx = this._chamberIdx;
      for (let y = 1; y < this.gridH - 1; y++) for (let x = 1; x < this.gridW - 1; x++)
        if (this.grid[y][x] === 0 && !(idx && idx.has(y * this.gridW + x))) out.push([x, y]);
      return out;
    },
    // where the player spawns: back of the chamber, facing the entrance (+x)
    spawnPoint() {
      const [wx, wz] = this.cellToWorld(2, 1);
      return { x: wx, z: wz, yaw: -Math.PI / 2 };  // face +x (toward the doorway into the maze)
    },
    cellToWorld(cx, cz) { return [(cx + 0.5) * this.CELL, (cz + 0.5) * this.CELL]; },

    // Boss arena center -> world coords (DESIGN §5.1).
    // Returns {x,z}; also array-indexable so both doc usages (obj / array destructure) work.
    arenaForBoss() {
      const a = this._arenaCell;
      const cx = a ? a[0] : Math.floor(this.gridW / 2);
      const cz = a ? a[1] : Math.floor(this.gridH / 2);
      const [wx, wz] = this.cellToWorld(cx, cz);
      const r = [wx, wz]; r.x = wx; r.z = wz;
      return r;
    },

    // ---- 3D geometry build (needs THREE) ----
    buildThree(scene) {
      this.dispose();
      const THREE = T(); if (!THREE) return;
      this._meshes = [];
      const C = this.CELL, H = this.WALL_H;
      const fw = this.gridW * C, fh = this.gridH * C;
      const pal = this.palette || PALETTE_BASE;
      const theme = this.theme || THEME_FALLBACK[0];
      const accent = theme.accent != null ? theme.accent : 0x00e6ff;
      const accentColor = new THREE.Color(accent);

      // floor with neon grid texture (color from depth theme)
      const floorMat = new THREE.MeshStandardMaterial({
        color: theme.floor != null ? theme.floor : 0x12122c, roughness: 0.7, metalness: 0.3,
        emissive: 0xffffff, emissiveIntensity: 0.0,
      });
      const tex = this._gridTexture(THREE, accent);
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

      // group wall cells by region for per-color InstancedMesh;
      // walls touching the spawn chamber get accent-colored caps later
      const byRegion = {};
      const chamberWallSet = new Set();
      const chamberWalls = [];
      for (let y = 0; y < this.gridH; y++) for (let x = 0; x < this.gridW; x++) {
        const v = this.grid[y][x];
        if (v >= 1 && v <= pal.length) {
          (byRegion[v] = byRegion[v] || []).push([x, y]);
          if (this._touchesChamber(x, y)) {
            chamberWalls.push([x, y]);
            chamberWallSet.add(x + ',' + y);
          }
        }
      }
      const wallGeom = new THREE.BoxGeometry(C, H, C);
      const capGeom = new THREE.BoxGeometry(C * 1.02, 0.12, C * 1.02);
      for (const k in byRegion) {
        const list = byRegion[k];
        const color = pal[(k - 1) % pal.length];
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

        // glowing top cap (chamber walls skip: they get accent caps below)
        const capList = list.filter(c => !chamberWallSet.has(c[0] + ',' + c[1]));
        const capMat = new THREE.MeshBasicMaterial({ color: color });
        const cap = new THREE.InstancedMesh(capGeom, capMat, capList.length);
        cap.frustumCulled = false;
        capList.forEach((c, i) => { const [wx, wz] = this.cellToWorld(c[0], c[1]); m4.makeTranslation(wx, H, wz); cap.setMatrixAt(i, m4); });
        cap.instanceMatrix.needsUpdate = true;
        scene.add(cap); this._meshes.push(cap);
      }
      // spawn-chamber walls: accent glow caps (LEVEL_DESIGN §3.5)
      if (chamberWalls.length) {
        const capAcc = new THREE.InstancedMesh(capGeom, new THREE.MeshBasicMaterial({ color: accent }), chamberWalls.length);
        capAcc.frustumCulled = false;
        const m4 = new THREE.Matrix4();
        chamberWalls.forEach((c, i) => { const [wx, wz] = this.cellToWorld(c[0], c[1]); m4.makeTranslation(wx, H, wz); capAcc.setMatrixAt(i, m4); });
        capAcc.instanceMatrix.needsUpdate = true;
        scene.add(capAcc); this._meshes.push(capAcc);
      }

      // 障碍物：6 霓虹柱 / 7 能量箱 / 8 低矮路障 / 9 掩体。
      // R2（P1-11）静态批渲染：全部合并为 InstancedMesh（障碍 draw call ≤ 8），
      // 复用同一几何/同一材质/同一颜色，实例矩阵与原 Mesh.position/rotation 逐像素一致；
      // 随机消费顺序不变（barrier 旋转仍逐格调用一次 Math.random()，行优先扫描）。
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x14142e, emissive: 0x00e6ff, emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.3 });
      const pillarGeom = new THREE.CylinderGeometry(0.24, 0.24, H, 10);
      const ringGeom = new THREE.CylinderGeometry(0.31, 0.31, 0.16, 10);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x00e6ff });
      const crateMat = new THREE.MeshStandardMaterial({ color: 0x1a1a34, emissive: 0xffae00, emissiveIntensity: 0.22, metalness: 0.5, roughness: 0.5 });
      const crateGeom = new THREE.BoxGeometry(C * 0.78, 1.2, C * 0.78);
      const crateTopGeom = new THREE.BoxGeometry(C * 0.8, 0.1, C * 0.8);
      const crateTopMat = new THREE.MeshBasicMaterial({ color: 0xffae00 });
      const barGeom = new THREE.BoxGeometry(1.8, 1.5, 0.18);
      const barTopGeom = new THREE.BoxGeometry(1.85, 0.1, 0.22);
      const barMat = new THREE.MeshStandardMaterial({ color: 0x14142e, emissive: accent, emissiveIntensity: 0.35, metalness: 0.5, roughness: 0.5 });
      const barTopMat = new THREE.MeshBasicMaterial({ color: accent });
      const bunkerGeom = new THREE.BoxGeometry(0.72, 0.95, 0.72);
      const bunkerMat = new THREE.MeshStandardMaterial({ color: 0x1a1a34, emissive: 0xffae00, emissiveIntensity: 0.2, metalness: 0.5, roughness: 0.5 });

      // 按 tile 类型收集实例（bunker 中心柱与 pillar 同几何同材质 → 合并同一实例化网格）
      const tiles = { pillar: [], ring: [], crate: [], crateTop: [], barrier: [], barrierTop: [], bunker: [] };
      for (let y = 0; y < this.gridH; y++) for (let x = 0; x < this.gridW; x++) {
        const v = this.grid[y][x];
        if (v === TILE.PILLAR) { tiles.pillar.push([x, y]); tiles.ring.push([x, y]); }
        else if (v === TILE.CRATE) { tiles.crate.push([x, y]); tiles.crateTop.push([x, y]); }
        else if (v === TILE.BARRIER) {
          const rot = Math.random() < 0.5 ? 0 : Math.PI / 2;   // 与原实现逐格同序消费
          tiles.barrier.push([x, y, rot]); tiles.barrierTop.push([x, y, rot]);
        }
        else if (v === TILE.BUNKER) { tiles.pillar.push([x, y]); tiles.bunker.push([x, y]); }
      }
      // 实例化辅助：translation + 可选绕 Y 旋转（barrier）
      const putInst = (inst, list, yOff, rotIdx) => {
        const m4 = new THREE.Matrix4();
        list.forEach((c, i) => {
          const [wx, wz] = this.cellToWorld(c[0], c[1]);
          const rot = rotIdx == null ? 0 : (c[rotIdx] || 0);
          if (rot) { m4.makeRotationY(rot); m4.setPosition(wx, yOff, wz); }
          else m4.makeTranslation(wx, yOff, wz);
          inst.setMatrixAt(i, m4);
        });
        inst.instanceMatrix.needsUpdate = true;
      };
      const addInst = (geom, mat, list, yOff, tile, rotIdx) => {
        if (!list.length) return;                 // 无实例不建网格（省空 draw call）
        const inst = new THREE.InstancedMesh(geom, mat, list.length);
        inst.frustumCulled = false;
        inst.userData.tile = tile;                // 供测试断言（_test_perf）
        putInst(inst, list, yOff, rotIdx);
        scene.add(inst); this._meshes.push(inst);
      };
      addInst(pillarGeom, pillarMat, tiles.pillar, H / 2, 'pillar');
      addInst(ringGeom, ringMat, tiles.ring, H - 0.08, 'pillar');
      addInst(crateGeom, crateMat, tiles.crate, 0.6, 'crate');
      addInst(crateTopGeom, crateTopMat, tiles.crateTop, 1.25, 'crate');
      addInst(barGeom, barMat, tiles.barrier, 0.75, 'barrier', 2);
      addInst(barTopGeom, barTopMat, tiles.barrierTop, 1.55, 'barrier', 2);
      // bunker：每格 4 个角箱（同一实例化网格，同几何同材质）
      if (tiles.bunker.length) {
        const inst = new THREE.InstancedMesh(bunkerGeom, bunkerMat, tiles.bunker.length * 4);
        inst.frustumCulled = false;
        inst.userData.tile = 'bunker';
        const m4 = new THREE.Matrix4();
        const offs = [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]];
        let k = 0;
        for (const c of tiles.bunker) {
          const [wx, wz] = this.cellToWorld(c[0], c[1]);
          for (const [ox, oz] of offs) { m4.makeTranslation(wx + ox, 0.48, wz + oz); inst.setMatrixAt(k++, m4); }
        }
        inst.instanceMatrix.needsUpdate = true;
        scene.add(inst); this._meshes.push(inst);
      }

      // spawn chamber polish: glow ring at spawn point + doorway arch (LEVEL_DESIGN §3.5)
      const sp = this.spawnPoint();
      const ringG = new THREE.RingGeometry(0.5, 1.1, 32);
      const ringM = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(ringG, ringM);
      ring.rotation.x = -Math.PI / 2; ring.position.set(sp.x, 0.02, sp.z);
      scene.add(ring); this._meshes.push(ring);
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.42, 24), new THREE.MeshBasicMaterial({ color: accent }));
      ring2.rotation.x = -Math.PI / 2; ring2.position.set(sp.x, 0.025, sp.z);
      scene.add(ring2); this._meshes.push(ring2);
      // doorway arch at the outermost chamber column
      let maxCx = -1;
      for (const i of this._chamberIdx) { const cx = i % this.gridW; if (cx > maxCx) maxCx = cx; }
      if (maxCx > 0) {
        const rows = [];
        for (const i of this._chamberIdx) {
          const cx = i % this.gridW, cy = Math.floor(i / this.gridW);
          if (cx === maxCx) rows.push(cy);
        }
        if (rows.length) {
          const wx = (maxCx + 0.5) * C;
          const zMin = Math.min.apply(null, rows) * C, zMax = (Math.max.apply(null, rows) + 1) * C;
          const archMat = new THREE.MeshBasicMaterial({ color: accent });
          const archGeom = new THREE.CylinderGeometry(0.12, 0.12, H, 8);
          for (const ze of [zMin, zMax]) {
            const p = new THREE.Mesh(archGeom, archMat);
            p.position.set(wx, H / 2, ze); scene.add(p); this._meshes.push(p);
          }
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, zMax - zMin), archMat);
          beam.position.set(wx, H - 0.08, (zMin + zMax) / 2); scene.add(beam); this._meshes.push(beam);
        }
      }

      // secret room: accent glow floor + entrance top light bar (LEVEL_DESIGN §3.3/§3.5)
      if (this._secretCells && this._secretCells.size) {
        const xs = [], zs = [];
        for (const i of this._secretCells) { xs.push(i % this.gridW); zs.push(Math.floor(i / this.gridW)); }
        const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
        const minZ = Math.min.apply(null, zs), maxZ = Math.max.apply(null, zs);
        const glow = new THREE.Mesh(
          new THREE.PlaneGeometry((maxX - minX + 1) * C, (maxZ - minZ + 1) * C),
          new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
        );
        glow.rotation.x = -Math.PI / 2;
        glow.position.set((minX + maxX + 1) * C / 2, 0.03, (minZ + maxZ + 1) * C / 2);
        scene.add(glow); this._meshes.push(glow);
        if (this._secretDoor) {
          const [dx, dz] = this._secretDoor;
          const bar = new THREE.Mesh(new THREE.BoxGeometry(C * 0.3, 0.12, C * 0.3), new THREE.MeshBasicMaterial({ color: accent }));
          bar.position.set((dx + 0.5) * C, H - 0.06, (dz + 0.5) * C);
          scene.add(bar); this._meshes.push(bar);
        }
      }

      // R2 资源生命周期：收集本层创建的几何体/材质/纹理（共享对象去重），
      // 供 dispose() 统一回收，防止换层泄漏
      const gs = new Set(), ms = new Set(), ts = new Set();
      for (const m of this._meshes) {
        if (m.geometry) gs.add(m.geometry);
        const mat = m.material;
        if (mat) {
          const arr = Array.isArray(mat) ? mat : [mat];
          for (const mm of arr) {
            ms.add(mm);
            if (mm.map) ts.add(mm.map);               // 地板霓虹网格纹理（本层独占）
            if (mm.emissiveMap) ts.add(mm.emissiveMap);
          }
        }
      }
      this._geoms = Array.from(gs);
      this._mats = Array.from(ms);
      this._texs = Array.from(ts);
    },

    // true if the wall cell (x,y) touches any spawn-chamber cell
    _touchesChamber(x, y) {
      if (!this._chamberIdx) return false;
      const w = this.gridW;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + d[0], ny = y + d[1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= this.gridH) continue;
        if (this._chamberIdx.has(ny * w + nx)) return true;
      }
      return false;
    },

    _gridTexture(THREE, accent) {
      try {
        const cv = document.createElement('canvas'); cv.width = cv.height = 128;
        const cx = cv.getContext('2d');
        cx.fillStyle = '#0a0820'; cx.fillRect(0, 0, 128, 128);
        const acc = accent != null ? accent : 0x22e6ff;
        cx.strokeStyle = '#' + acc.toString(16).padStart(6, '0'); cx.lineWidth = 3; cx.strokeRect(1, 1, 126, 126);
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
      }
      // R2 资源生命周期：统一回收本层创建的几何体/材质/纹理（共享对象已去重，幂等）
      if (this._geoms) { for (const g of this._geoms) { if (g) g.dispose(); } this._geoms = []; }
      if (this._mats) { for (const mt of this._mats) { if (mt) mt.dispose(); } this._mats = []; }
      if (this._texs) { for (const tx of this._texs) { if (tx) tx.dispose(); } this._texs = []; }
      this._meshes = [];
    },
  };

  NB.World = World;
})(window.NB = window.NB || {});
