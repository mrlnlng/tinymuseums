-- The one bottom toolbar every room shares (web/engine_template.html #tm-toolbar): the stamp chip,
-- map/home, chat, backpack/camera/settings, and Percy's mail button at the top-left of the frame.
-- This module is pure (no Defold calls): it turns the room's wallet, letters and chat into the JSON
-- the page paints, and parses the page's one-frame queue. main/presence/chat.lua makes the single
-- html5.run per frame, because every room with presence already owns that beat.
local ChatStrip = require "lua.chatstrip"

local M = {}

-- The dock's fixed controls, in the owner's left-to-right order. Chat sits between home and backpack
-- in the markup; it is not a probe button: the page owns its input/expansion.
M.ICONS = { "map", "home", "backpack", "camera", "settings" }
M.PROBES = { map = true, home = true, backpack = true, camera = true, settings = true, mail = true }
M.CHAT_EVENTS = { e = true, c = true, f = true, m = true, a = true, p = true }

local function clamp_int(v, lo, hi)
  v = math.floor(tonumber(v) or 0)
  return math.max(lo, math.min(hi, v))
end

-- `hidden` is the room/page saying a panel or viewer owns the whole bottom (or the screen); the bar is
-- absent then. Native builds have no page DOM, so they get nothing.
function M.visible(o)
  o = o or {}
  if o.web == false then return false end
  if o.hidden == true then return false end
  return true
end

-- The wallet balance, or "..." until the wallet is known. A guest's zero is still a real balance:
-- the economy service never publishes a wallet for a signed-out visitor, so without this the chip
-- sat at "..." even though a guest's purse is known to be empty.
function M.stamps(o)
  o = o or {}
  if o.balance == nil then return o.guest == true and "0" or "..." end
  return tostring(clamp_int(o.balance, 0, 9999999))
end

-- Unopened letters: the badge is hidden at zero, as the owner asked.
function M.mail(o)
  o = o or {}
  local n = clamp_int(o.unopened, 0, 99)
  return { count = n, show = n > 0 }
end

-- The chat half of the bar is the retired strip's state, so sends, the room history, muting and the
-- "Finding the other visitors..." notice keep exactly the rules that shipped.
function M.chat(o)
  o = o or {}
  local st = ChatStrip.build({
    web = true, joined = o.joined, status = o.status, alone = o.alone, guest = o.guest,
    chat_muted = o.chat_muted, covered = false, panel_open = false,
    room = o.room, history = o.history, muted = o.muted, here = o.here, people = o.people,
    ack = o.ack, refused = o.refused, note = o.note,
  })
  -- The bar itself is the chat surface: it stays usable while the room is joined, even under a
  -- panel the page hides it for. `ready` still gates the input.
  st.on = o.web ~= false
  st.unread = clamp_int(o.unread, 0, 99)
  st.expanded = o.expanded == true
  st.focused = o.focused == true
  return st
end

function M.build(o)
  o = o or {}
  local chat = M.chat(o)
  local st = {
    on = M.visible(o), stamps = M.stamps(o), mail = M.mail(o), chat = chat,
    room = o.room or "", scene = o.scene or "",
    -- The page uses this to keep the settings panel off the bar on short windows.
    narrow = o.narrow == true,
  }
  st.sig = M.signature(st)
  return st
end

-- A stable signature over everything the page paints; same picture, same DOM.
function M.signature(st)
  local function mix(h, s)
    s = tostring(s)
    for i = 1, #s do h = (h * 33 + s:byte(i)) % 4294967296 end
    return (h * 33 + 124) % 4294967296
  end
  local h = 2166136261
  h = mix(h, st.on and "1" or "0")
  h = mix(h, st.stamps); h = mix(h, st.room); h = mix(h, st.scene)
  h = mix(h, st.narrow and "1" or "0")
  h = mix(h, st.mail and st.mail.count or 0)
  local c = st.chat or {}
  h = mix(h, c.sig); h = mix(h, c.unread or 0); h = mix(h, c.expanded and "1" or "0")
  h = mix(h, c.focused and "1" or "0")
  return ("%08x"):format(h)
end

local function jstr(v)
  v = tostring(v or ""):gsub('\\', '\\\\'):gsub('"', '\\"')
    :gsub('\n', '\\n'):gsub('\r', '\\r'):gsub('\t', '\\t')
  v = v:gsub('[%z\1-\31\127]', function(c) return ('\\u%04x'):format(c:byte()) end)
  return '"' .. v .. '"'
end
M.jstr = jstr

function M.json(st)
  local c = st.chat or {}
  local chat = {
    on = c.on == true, ready = c.ready == true, guest = c.guest == true,
    state = c.state or "", notice = c.notice or "",
    here = c.here or 1, unread = c.unread or 0, lines = c.lines or {}, people = c.people or {},
    chat_muted = c.chat_muted == true, alone = c.alone == true, sig = c.sig or "",
    ack = c.ack or 0, refused = c.refused or 0, note = c.note or "",
    expanded = c.expanded == true, focused = c.focused == true,
  }
  local lines = {}
  for i, l in ipairs(chat.lines) do
    lines[i] = ('{"pid":%s,"name":%s,"text":%s,"colour":%d,"me":%s,"at":%d}'):format(
      jstr(l.pid), jstr(l.name), jstr(l.text), tonumber(l.colour) or 0,
      l.me and "true" or "false", math.floor(tonumber(l.at) or 0))
  end
  local people = {}
  for i, p in ipairs(chat.people) do
    people[i] = ('{"pid":%s,"name":%s,"muted":%s}'):format(
      jstr(p.pid), jstr(p.name), p.muted and "true" or "false")
  end
  local chat_json = ('{"on":%s,"ready":%s,"guest":%s,"state":%s,"notice":%s,"here":%d,"unread":%d,'
    .. '"chat_muted":%s,"alone":%s,"sig":%s,"ack":%d,"refused":%d,"note":%s,'
    .. '"expanded":%s,"focused":%s,"people":[%s],"lines":[%s]}'):format(
    chat.on and "true" or "false", chat.ready and "true" or "false", chat.guest and "true" or "false",
    jstr(chat.state), jstr(chat.notice), chat.here, chat.unread, chat.chat_muted and "true" or "false",
    chat.alone and "true" or "false", jstr(chat.sig), chat.ack, chat.refused, jstr(chat.note),
    chat.expanded and "true" or "false", chat.focused and "true" or "false",
    table.concat(people, ","), table.concat(lines, ","))
  return ('{"on":%s,"stamps":%s,"mail":{"count":%d,"show":%s},"sig":%s,'
    .. '"room":%s,"scene":%s,"narrow":%s,"chat":%s}'):format(
    st.on and "true" or "false", jstr(st.stamps), (st.mail and st.mail.count) or 0,
    st.mail and st.mail.show and "true" or "false", jstr(st.sig), jstr(st.room), jstr(st.scene),
    st.narrow and "true" or "false", chat_json)
end

function M.unescape(s)
  return (tostring(s or ""):gsub("%%(%x%x)", function(hex) return string.char(tonumber(hex, 16)) end))
end

-- "seq|shown|id:kind:arg|..." with kinds:
--   b button (home/mail/settings/...), s send, e/c expand/collapse, f focus, m mute all,
--   a visit alone, p mute one visitor (pid in the argument).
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
      if kind == "b" or kind == "s" or kind == "p" then ev.arg = M.unescape(arg)
      elseif kind == "f" then ev.focus = arg == "1" end
      out.events[#out.events + 1] = ev
    end
  end
  return out
end

-- The ONE html5.run of a frame: write the draw state, let the page repaint if the signature changed,
-- and hand back the page's ownership plus its queued events.
function M.script(st)
  return "(function(){window.__tmToolbar=" .. M.json(st) .. ";" ..
    "try{if(window.__tmToolbarDraw)window.__tmToolbarDraw()}catch(e){}" ..
    "var q=window.__tmToolbarInput;if(!q){q={seq:0,events:[]};window.__tmToolbarInput=q}" ..
    "var e=q.events||[];window.__tmToolbarInput={seq:q.seq|0,events:[]};" ..
    "return (q.seq|0)+'|'+(window.__tmToolbarOn===true?'1':'0')+'|'+e.join('|')})()"
end

return M
