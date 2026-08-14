/* ============================================================
   nb.input.js — keyboard / mouse / pointer-lock
   ============================================================ */
(function (NB) {
  'use strict';
  const keys = {};        // held state
  let prev = {};          // previous-frame snapshot (for edges)
  let mouseDX = 0, mouseDY = 0;
  let btns = [false, false, false];
  let locked = false;
  let canvas = null;
  let lockWanted = false;

  function onKeyDown(e) {
    // prevent space/arrow scroll
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
  }
  function onKeyUp(e) { keys[e.code] = false; }
  function onMouseMove(e) {
    if (!locked) return;
    mouseDX += e.movementX || 0;
    mouseDY += e.movementY || 0;
  }
  function onMouseDown(e) { btns[e.button] = true; }
  function onMouseUp(e) { btns[e.button] = false; }
  function onLockChange() {
    locked = (document.pointerLockElement === canvas);
    if (NB.Game && NB.Game.onPointerLockChange) NB.Game.onPointerLockChange(locked);
  }
  function onContext(e) { e.preventDefault(); }

  const Input = {
    init(canvasEl) {
      canvas = canvasEl;
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      document.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mouseup', onMouseUp);
      canvas.addEventListener('contextmenu', onContext);
      document.addEventListener('pointerlockchange', onLockChange);
      canvas.addEventListener('mousedown', (e) => {
        if (!locked) { if (NB.Game && NB.Game.state === 'play') this.requestLock(); return; }
        if (e.button === 0 && NB.Game && NB.Game.state === 'play' && NB.Player) NB.Player.tryShoot();
      });
    },
    requestLock() { if (canvas && canvas.requestPointerLock) { lockWanted = true; canvas.requestPointerLock(); } },
    exitLock() { if (document.exitPointerLock) document.exitPointerLock(); lockWanted = false; },
    get isLocked() { return locked; },
    isDown(code) { return !!keys[code]; },
    anyDown(...codes) { return codes.some(c => keys[c]); },
    pressed(code) { return !!keys[code] && !prev[code]; },   // edge this frame
    get leftDown() { return btns[0]; },
    // consume accumulated mouse look delta
    consumeLook() { const d = { dx: mouseDX, dy: mouseDY }; mouseDX = 0; mouseDY = 0; return d; },
    // call at end of each game frame
    endFrame() { prev = Object.assign({}, keys); },
  };

  NB.Input = Input;
})(window.NB = window.NB || {});
