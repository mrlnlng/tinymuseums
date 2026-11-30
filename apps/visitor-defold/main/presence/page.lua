-- The browser page's part of presence (html5 only; native is always shown and has the turn):
--   - the engine's main loop runs on requestAnimationFrame, which a hidden tab never calls, so while hidden
--     it ticks about once a second instead, as the web's heartbeat timer does (presence.ts HIDDEN_LIMIT_MS);
--   - one tab at a time (lib/tab-turn.ts, on the same channel, so web and game tabs take turns too);
--   - the polite live region that tells a screen reader another visitor is here (remote-visitors.ts).
local M = {}

local JS = [[(function () {
  if (window.__tmPage) return;
  var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  var pending = new Map(), next = -1;
  window.requestAnimationFrame = function (fn) {
    var key, run = function (t) { if (pending.delete(key)) fn(typeof t === 'number' ? t : performance.now()); };
    if (document.hidden) { key = next--; setTimeout(run, 1000); } else key = raf(run);
    pending.set(key, run);
    return key;
  };
  window.cancelAnimationFrame = function (key) { pending.delete(key); if (key > 0) caf(key); };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pending.forEach(function (run) { setTimeout(run, 1000); });
  });
  var turn = { active: true };
  if (typeof BroadcastChannel !== 'undefined') {
    var ch = new BroadcastChannel('tiny-presence-turn'), id = Math.random().toString(36).slice(2);
    var inUse = function () { return document.visibilityState === 'visible'; };
    var claim = function () { turn.active = true; ch.postMessage({ t: 'claim', id: id }); };
    turn.active = false;
    ch.onmessage = function (e) {
      var d = e.data;
      if (!d || d.id === id) return;
      if (d.t === 'claim') turn.active = false;
      else if (d.t === 'release' && !turn.active && inUse()) claim();
    };
    document.addEventListener('visibilitychange', function () { if (inUse()) claim(); });
    window.addEventListener('focus', claim);
    window.addEventListener('pagehide', function () { if (turn.active) ch.postMessage({ t: 'release', id: id }); });
    if (inUse()) claim();
  }
  var announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap';
  document.body.appendChild(announcer);
  window.__tmPage = {
    state: function () { return (document.hidden ? '0' : '1') + (turn.active ? '1' : '0'); },
    announce: function (text) { announcer.textContent = text; },
  };
})()]]

local visible, active = true, true

function M.install()
  if html5 then html5.run(JS) end
end

-- Reads the page's state; call once a frame (cheap enough at the hidden tab's one tick a second).
function M.poll()
  if not html5 then return end
  local s = html5.run("window.__tmPage ? window.__tmPage.state() : '11'")
  visible, active = s:sub(1, 1) ~= "0", s:sub(2, 2) ~= "0"
end

function M.announce(text)
  if html5 then html5.run("window.__tmPage && window.__tmPage.announce(" .. json.encode(text) .. ")") end
end

function M.visible() return visible end
function M.active() return active end

return M
