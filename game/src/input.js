// Wattle Dash — keyboard, mouse and touch input. Actions are queued as
// named events ('left', 'right', 'jump', 'slide', 'confirm', 'pause',
// 'restart', 'mute') and the game drains the queue once per frame.
'use strict';

const Input = (() => {
  const queue = [];
  let touchStart = null;

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
    ArrowDown: 'slide', KeyS: 'slide',
    Enter: 'confirm',
    KeyP: 'pause', Escape: 'pause',
    KeyR: 'restart',
    KeyM: 'mute',
  };

  function push(action) {
    queue.push(action);
  }

  window.addEventListener('keydown', (ev) => {
    const action = KEYMAP[ev.code];
    if (!action) return;
    ev.preventDefault();
    if (!ev.repeat) push(action);
  });

  // A click anywhere confirms / starts; buttons stop it bubbling twice.
  window.addEventListener('pointerdown', (ev) => {
    if (ev.target && ev.target.tagName === 'BUTTON') return;
    touchStart = { x: ev.clientX, y: ev.clientY };
    push('confirm');
  });

  // Swipes steer on touchscreens and with a dragged mouse alike.
  window.addEventListener('pointerup', (ev) => {
    if (!touchStart) return;
    const dx = ev.clientX - touchStart.x;
    const dy = ev.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) push(dx > 0 ? 'right' : 'left');
    else push(dy > 0 ? 'slide' : 'jump');
  });

  return {
    // Returns every action queued since the last call, in order.
    drain() {
      if (queue.length === 0) return queue;
      return queue.splice(0, queue.length);
    },
    push,
  };
})();
