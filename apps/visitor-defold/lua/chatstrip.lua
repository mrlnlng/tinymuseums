-- The room chat's state rules, now painted by the one bottom toolbar (web/engine_template.html
-- #tm-toolbar): lines, people, muting, visiting alone and the connecting notice. This module is pure
-- (no Defold calls): it turns presence state into the JSON lua/toolbar.lua nests in the bar, and parses
-- the page's one-frame chat queue. main/presence/chat.lua makes the single html5.run per frame.
local ChatRules = require "lua.presence_chat"

local M = {}

-- The self colour is the web's script berry; other names get a fixed small palette, picked by pid so a
-- visitor keeps the same colour for the whole session.
M.SELF = 0xc22252
M.PALETTE = { 0x3f7d78, 0x7a4e12, 0x5b4b8a, 0xa3562a, 0x2f6b3a, 0x8a3b6b }

local function hash(s)
  local h = 5381
  for i = 1, #s do h = (h * 33 + s:byte(i)) % 4294967296 end
  return h
end

function M.colour(pid)
  if pid == "self" then return M.SELF end
  return M.PALETTE[(hash(tostring(pid or "")) % #M.PALETTE) + 1]
end

-- Whether the strip may be shown at all: the web build, joined to a room (presence exists), no
-- full-screen cover and the existing panel closed. Connecting, muted and visiting-alone are shown with
-- a notice and a disabled input so the strip can replace the chat button in those states.
function M.visible(o)
  o = o or {}
  if o.web == false then return false end
  return o.joined == true and o.covered ~= true and o.panel_open ~= true
end

-- The strip's one non-ready state and its notice chip. Alone wins over muted, which wins over a room
-- that is still connecting or has closed; only "ready" accepts a message.
function M.state(o)
  o = o or {}
  if o.alone == true then return "alone", "Visiting alone" end
  if o.chat_muted == true then return "muted", "Chat is muted" end
  -- Guests read; the toolbar shows a sign-in button where the input would be.
  if o.guest == true then return "guest", "" end
  if o.status ~= "open" then return "connecting", "Finding the other visitors…" end
  return "ready", ""
end

-- The lines the strip lists, oldest first: the room's history after ChatRules.shown's muting, with the
-- visitor's own line always "You" in the self colour (whatever name the server stored).
function M.lines(history, chat_muted, muted)
  local out = {}
  for i, m in ipairs(ChatRules.shown(history or {}, chat_muted == true, muted or {})) do
    local me = m.pid == "self"
    out[i] = { pid = m.pid, name = me and "You" or m.name, text = m.text,
      colour = M.colour(m.pid), me = me, at = m.at, verified = m.verified == true or nil }
  end
  return out
end

local function jstr(v)
  v = tostring(v or ""):gsub('\\', '\\\\'):gsub('"', '\\"')
    :gsub('\n', '\\n'):gsub('\r', '\\r'):gsub('\t', '\\t')
  v = v:gsub('[%z\1-\31\127]', function(c) return ('\\u%04x'):format(c:byte()) end)
  return '"' .. v .. '"'
end
M.jstr = jstr

-- A stable signature over everything the page draws: same picture, same signature, no DOM rebuild.
function M.signature(st)
  local function mix(h, s)
    s = tostring(s)
    for i = 1, #s do h = (h * 33 + s:byte(i)) % 4294967296 end
    return (h * 33 + 124) % 4294967296 -- '|' between fields, so ["ab"]["c"] != ["a"]["bc"]
  end
  local h = 2166136261
  h = mix(h, st.on and "1" or "0")
  h = mix(h, st.room)
  h = mix(h, st.state or "")
  h = mix(h, st.notice or "")
  h = mix(h, st.here or 1)
  h = mix(h, st.ready and "1" or "0")
  h = mix(h, st.guest and "1" or "0")
  h = mix(h, st.chat_muted and "1" or "0")
  h = mix(h, st.alone and "1" or "0")
  h = mix(h, #(st.people or {}))
  for _, p in ipairs(st.people or {}) do
    h = mix(h, p.pid); h = mix(h, p.name or ""); h = mix(h, p.muted and "1" or "0")
    h = mix(h, p.kind or ""); h = mix(h, p.home or ""); h = mix(h, p.verified and "1" or "0")
  end
  h = mix(h, st.ack or 0)
  h = mix(h, st.refused or 0)
  h = mix(h, st.note or "")
  h = mix(h, #(st.lines or {}))
  for _, l in ipairs(st.lines or {}) do
    h = mix(h, l.pid); h = mix(h, l.at or 0)
    h = mix(h, l.name); h = mix(h, l.text); h = mix(h, l.verified and "1" or "0")
  end
  return ("%08x"):format(h)
end

function M.build(o)
  o = o or {}
  local state, notice = M.state(o)
  local muted = o.muted or {}
  local people = {}
  for i, p in ipairs(o.people or {}) do
    if type(p) == "table" and p.pid ~= nil then
      people[i] = { pid = tostring(p.pid), name = tostring(p.name or ""), muted = muted[p.pid] == true,
        kind = p.kind and tostring(p.kind) or nil, home = p.home and tostring(p.home) or nil, verified = p.verified == true or nil }
    end
  end
  local st = {
    on = M.visible(o), room = o.room or "", state = state, notice = notice,
    ready = state == "ready", guest = o.guest == true,
    here = math.max(1, math.floor(tonumber(o.here) or 1)),
    chat_muted = o.chat_muted == true, alone = o.alone == true, people = people,
    lines = M.lines(o.history, o.chat_muted, o.muted),
    ack = o.ack or 0, refused = o.refused or 0, note = o.note or "",
  }
  st.sig = M.signature(st)
  return st
end

function M.json(st)
  local lines = {}
  for i, l in ipairs(st.lines or {}) do
    lines[i] = ('{"pid":%s,"name":%s,"text":%s,"colour":%d,"me":%s,"at":%d}'):format(
      jstr(l.pid), jstr(l.name), jstr(l.text), l.colour, l.me and "true" or "false", math.floor(l.at or 0))
  end
  local people = {}
  for i, p in ipairs(st.people or {}) do
    people[i] = ('{"pid":%s,"name":%s,"muted":%s}'):format(
      jstr(p.pid), jstr(p.name), p.muted and "true" or "false")
  end
  return ('{"on":%s,"room":%s,"sig":%s,"state":%s,"ready":%s,"guest":%s,"notice":%s,"here":%d,'
    .. '"chat_muted":%s,"alone":%s,"people":[%s],'
    .. '"self":%d,"ack":%d,"refused":%d,"note":%s,"lines":[%s]}'):format(
    st.on and "true" or "false", jstr(st.room), jstr(st.sig), jstr(st.state), st.ready and "true" or "false",
    st.guest and "true" or "false", jstr(st.notice), st.here or 1,
    st.chat_muted and "true" or "false", st.alone and "true" or "false",
    table.concat(people, ","), M.SELF, st.ack or 0, st.refused or 0, jstr(st.note), table.concat(lines, ","))
end

-- The ONE html5.run of a frame: write the draw state, let the page repaint if the signature changed,
-- and return "seq|shown|id:kind:arg|...". `shown` is the page's final ownership after bar/viewer/kb
-- checks, so chat.lua can hide the in-scene chat button only when the strip is really up. Send text is
-- encodeURIComponent'd, so it never contains the '|' separator.
function M.script(st)
  return "(function(){window.__tmChatStrip=" .. M.json(st) .. ";" ..
    "try{if(window.__tmChatStripDraw)window.__tmChatStripDraw()}catch(e){}" ..
    "var q=window.__tmChatStripInput;if(!q){q={seq:0,events:[]};window.__tmChatStripInput=q}" ..
    "var e=q.events||[];window.__tmChatStripInput={seq:q.seq|0,events:[]};" ..
    "return (q.seq|0)+'|'+(window.__tmChatStripOn===true?'1':'0')+'|'+e.join('|')})()"
end

function M.unescape(s)
  return (tostring(s or ""):gsub("%%(%x%x)", function(hex) return string.char(tonumber(hex, 16)) end))
end

-- The page reply as { seq, shown, events = { { id, kind, text?, focus?, pid? }, ... } }. Kinds are
-- s/e/c/f (send, expand, collapse, focus) and the settings controls: m (mute all), a (visit alone),
-- p (mute/unmute one visitor, its pid in the argument). `o` is the old page's "open the panel" control,
-- still parsed so an older page bundle cannot break the queue.
function M.parse_reply(reply)
  local out = { seq = 0, shown = false, events = {} }
  if type(reply) ~= "string" then return out end
  local seq, shown, rest = reply:match("^(%d+)|([01])|(.*)$")
  if not seq then return out end
  out.seq = tonumber(seq) or 0
  out.shown = shown == "1"
  for part in rest:gmatch("[^|]+") do
    local id, kind, arg = part:match("^(%d+):([a-z]):?(.*)$")
    if id then
      local ev = { id = tonumber(id), kind = kind }
      if kind == "s" then ev.text = M.unescape(arg)
      elseif kind == "f" then ev.focus = arg == "1"
      elseif kind == "p" then ev.pid = M.unescape(arg) end
      out.events[#out.events + 1] = ev
    end
  end
  return out
end

return M
