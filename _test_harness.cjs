/* ============================================================
   _test_harness.cjs — 共享测试脚手架
   NEON BREACH 3D · 测试代理（Test Automation）
   ------------------------------------------------------------
   在 Node VM 中加载全部 13 个 src 模块（真实 three.min.js，无 WebGL），
   提供：
     - createHarness() -> { NB, THREE, sb, doc, win, elCache, storage,
                            loadResults, gameInitError }
     - makeRunner()    -> 断言 runner（[PASS]/[FAIL] 输出 + 汇总）
     - dispatch(tg, type, ev) -> 向已注册监听对象派发事件（R2 手感测试模拟按键）
   用法：const { createHarness, makeRunner, dispatch } = require('./_test_harness.cjs');
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const THREE = require('./vendor/three.min.js');

// index.html 固定加载顺序（与 nb.game.js 等依赖一致）
const MODULES = [
  'nb.core.js', 'nb.input.js', 'nb.audio.js', 'nb.settings.js', 'nb.perks.js',
  'nb.world.js', 'nb.models.js', 'nb.entities.js', 'nb.enemies.js', 'nb.player.js',
  'nb.renderer.js', 'nb.hud.js', 'nb.game.js',
];

/* ---------- 无 WebGL / 无真实 DOM 环境桩（与原 _realtest.cjs 一致） ---------- */
function makeAny() {
  const s = Object.create(null);
  const tg = function () {};
  return new Proxy(tg, {
    get(t, p) {
      if (p === 'then') return undefined;
      if (p === Symbol.toPrimitive) return () => 0;
      if (p === 'length') return 0;
      if (p === 'far') return 0;
      if (p in s) return s[p];
      const c = makeAny(); s[p] = c; return c;
    },
    set(t, p, v) { s[p] = v; return true; },
    has() { return true; },
    construct() { return makeAny(); },
    apply() { return makeAny(); },
  });
}
const ANY = makeAny();
const grad = { addColorStop() {} };
const ctx2d = new Proxy({ canvas: {} }, {
  get(t, p) {
    if (p === 'createLinearGradient' || p === 'createRadialGradient') return () => grad;
    if (p === 'canvas') return {};
    if (p in t) return t[p];
    return () => {};
  },
  set(t, p, v) { t[p] = v; return true; },
});
function el() {
  return new Proxy({ style: {} }, {
    get(t, p) {
      if (p in t) return t[p];
      if (p === 'getContext') return () => ctx2d;
      if (p === 'addEventListener' || p === 'removeEventListener') return () => {};
      if (p === 'appendChild') return c => c;
      if (p === 'querySelectorAll') return () => [];
      if (p === 'querySelector') return () => null;
      if (p === 'classList') return { add() {}, remove() {} };
      if (p === 'children') return [];
      if (p === 'width' || p === 'height') return 300;
      return '';
    },
    set(t, p, v) { t[p] = v; return true; },
  });
}
const lm = new WeakMap();
let idc = 0;
const listeners = new Map();
function reg(tg) {
  const id = 't' + (idc++);
  lm.set(tg, id);
  return (type, cb) => {
    const m = listeners.get(id) || {};
    (m[type] = m[type] || []).push(cb);
    listeners.set(id, m);
  };
}
function dispatch(tg, type, ev) {
  const id = lm.get(tg);
  const m = listeners.get(id);
  if (!m || !m[type]) return;
  for (const cb of m[type]) cb(ev);
}

/* ---------- 记录型 localStorage（用于 nb_highscore 等断言） ---------- */
function makeStorage() {
  const storage = {
    _store: Object.create(null),
    _calls: [],
    getItem(k) { return (k in this._store) ? this._store[k] : null; },
    setItem(k, v) { this._store[k] = String(v); this._calls.push([k, String(v)]); },
    removeItem(k) { delete this._store[k]; },
  };
  return storage;
}

/* ---------- 组装 sandbox ---------- */
function createHarness(opts) {
  opts = opts || {};
  const storage = makeStorage();
  const elCache = { gameCanvas: (() => { const c = el(); c.addEventListener = reg(c); c.requestPointerLock = () => {}; return c; })() };
  const doc = {
    readyState: 'complete',
    getElementById: i => elCache[i] || (elCache[i] = el()),
    createElement: () => el(),
    pointerLockElement: elCache.gameCanvas,
    exitPointerLock() {},
    body: el(),
    documentElement: el(),
  };
  doc.addEventListener = reg(doc);
  let raf = null, now = 1000;
  const win = {
    innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
    THREE,
    AudioContext: function () { return ANY; },
    webkitAudioContext: function () { return ANY; },
    requestPointerLock() {},
    requestAnimationFrame(cb) { raf = cb; return 1; },
    cancelAnimationFrame() {},
  };
  win.addEventListener = reg(win);
  win.removeEventListener = () => {};
  const sb = {
    window: win, document: doc, console,
    performance: { now: () => now },
    requestAnimationFrame: win.requestAnimationFrame,
    cancelAnimationFrame() {},
    setTimeout: (f, ...a) => setTimeout(f, ...a),
    clearTimeout,
    localStorage: storage,
    Math, Date, JSON,
    Float32Array, Float64Array, Int32Array, Uint8Array,
    Array, Object, Symbol,
    navigator: {}, location: { href: '' },
    isFinite, isNaN, parseInt, parseFloat,
  };
  sb.globalThis = sb;
  vm.createContext(sb);

  // 逐模块加载并记录结果（boot 期的 WebGL 噪音静音）
  const loadResults = [];
  const origErr = sb.console.error;
  sb.console.error = () => {};
  for (const f of MODULES) {
    try {
      vm.runInContext(fs.readFileSync(path.join(__dirname, 'src', f), 'utf8'), sb, { filename: f });
      loadResults.push({ file: f, ok: true });
    } catch (e) {
      loadResults.push({ file: f, ok: false, error: e });
    }
  }
  sb.console.error = origErr;

  const NB = sb.window.NB;
  let gameInitError = null;
  if (NB && NB.Renderer && NB.Game) {
    // 用真实 Three 场景替换渲染器（无 WebGL）
    NB.Renderer.init = () => {
      NB.Renderer.renderer = null;
      NB.Renderer.scene = new THREE.Scene();
      NB.Renderer.camera = new THREE.PerspectiveCamera(76, 1280 / 720, 0.05, 120);
      NB.Renderer.scene.add(NB.Renderer.camera);
      return true;
    };
    NB.Renderer.render = () => NB.Renderer.scene.updateMatrixWorld();
    try { NB.Game.init(); } catch (e) { gameInitError = e; }
  } else {
    gameInitError = new Error('NB.Game / NB.Renderer 未就绪（模块加载失败？）');
  }

  return { NB, THREE, sb, doc, win, elCache, storage, loadResults, gameInitError, MODULES };
}

/* ---------- 断言 runner ---------- */
function makeRunner() {
  const results = [];
  return {
    check(name, cond, note) {
      results.push({ name, pass: !!cond, note });
      console.log((cond ? '[PASS] ' : '[FAIL] ') + name + (note ? '  — ' + note : ''));
    },
    section(title) { console.log('\n== ' + title + ' =='); },
    summary() {
      const fails = results.filter(r => !r.pass);
      console.log('\n----------------------------------------');
      console.log('用例合计 ' + results.length + ' · 失败 ' + fails.length);
      if (fails.length) {
        console.log('失败项：');
        for (const f of fails) console.log('  - ' + f.name + (f.note ? '（' + f.note + '）' : ''));
      } else {
        console.log('ALL PASS ✔');
      }
      return fails.length === 0;
    },
  };
}

module.exports = { createHarness, makeRunner, MODULES, dispatch };
