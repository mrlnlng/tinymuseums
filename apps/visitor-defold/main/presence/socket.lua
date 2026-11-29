-- A text WebSocket for lua/presence.lua: connect(url, handlers) -> { send(text), close() }. The web build
-- has no native extensions, so there it is the browser's own WebSocket behind a small JS bridge (events
-- queued in JS and collected by poll() once a frame); elsewhere Defold's extension-websocket, which sends
-- no Origin header, so the room marks the socket native (apps/presence/src/index.ts).
local Wire = require "lua.presence_wire"

local M = {}

local BRIDGE = [[
window.TMWS = window.TMWS || (function () {
  var n = 0, sockets = {}, queue = [];
  addEventListener('pagehide', function () {
    for (var id in sockets) { try { sockets[id].send('{"t":"leave"}'); } catch (e) {} }
  });
  return {
    open: function (url) {
      var id = ++n, ws;
      try { ws = new WebSocket(url); } catch (e) { queue.push([id, 'close']); return id; }
      sockets[id] = ws;
      ws.onopen = function () { queue.push([id, 'open']); };
      ws.onmessage = function (e) { if (typeof e.data === 'string') queue.push([id, 'message', e.data]); };
      ws.onclose = function () { delete sockets[id]; queue.push([id, 'close']); };
      return id;
    },
    send: function (id, text) { var ws = sockets[id]; if (ws && ws.readyState === 1) ws.send(text); },
    close: function (id) { var ws = sockets[id]; if (ws) ws.close(1000); },
    poll: function () { var q = queue; queue = []; return q.length ? JSON.stringify(q) : ''; }
  };
})();
]]

local live = {} -- id -> handlers (web build)

local function decode(text)
  local ok, value = pcall(json.decode, text, { decode_null_as_userdata = true })
  if not ok then return nil end
  local function denull(v)
    if v == json.null then return Wire.NULL end
    if type(v) == "table" then for k, x in pairs(v) do v[k] = denull(x) end end
    return v
  end
  return denull(value)
end
M.decode = decode

local function web_connect(url, h)
  if not M.installed then html5.run(BRIDGE); M.installed = true end
  local id = html5.run("TMWS.open(" .. Wire.quote(url) .. ")")
  live[id] = h
  return {
    send = function(text) html5.run("TMWS.send(" .. id .. "," .. Wire.quote(text) .. ")") end,
    close = function() html5.run("TMWS.close(" .. id .. ")") end,
  }
end

local function native_connect(url, h)
  local closed, conn = false, nil
  local function gone()
    if closed then return end
    closed = true
    h.close()
  end
  conn = websocket.connect(url, { timeout = 5000 }, function(_, _, data)
    if data.event == websocket.EVENT_CONNECTED then h.open()
    elseif data.event == websocket.EVENT_MESSAGE then
      local m = decode(data.message)
      if m ~= nil and not closed then h.message(m) end
    else gone() end -- EVENT_DISCONNECTED or EVENT_ERROR
  end)
  return {
    send = function(text) if not closed then websocket.send(conn, text, { type = websocket.DATA_TYPE_TEXT }) end end,
    close = function()
      if closed then return end
      closed = true
      websocket.disconnect(conn)
    end,
  }
end

function M.connect(url, h)
  if html5 then return web_connect(url, h) end
  return native_connect(url, h)
end

-- Once a frame: hands the web build's queued socket events to their handlers.
function M.poll()
  if not html5 or not M.installed then return end
  local raw = html5.run("TMWS.poll()")
  if raw == "" then return end
  local events = json.decode(raw)
  for _, e in ipairs(events) do
    local id = tostring(math.floor(e[1]))
    local h = live[id]
    if h then
      if e[2] == "open" then h.open()
      elseif e[2] == "message" then
        local m = decode(e[3])
        if m ~= nil then h.message(m) end
      elseif e[2] == "close" then live[id] = nil; h.close() end
    end
  end
end

return M
