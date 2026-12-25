-- The chat panel's rules (ChatButton.tsx, chat-history.ts): the notes for a message that was not sent,
-- and the short history of each room kept for this tab (the web's sessionStorage; here the Lua state,
-- mirrored to sessionStorage on the web build under the web's own key and format). No Defold calls.
local Wire = require "lua.presence_wire"

local M = {}

M.NOTES = {
  empty = "Type something first.",
  long = ("Keep it to %d characters."):format(Wire.MESSAGE_MAX),
  contact = "Messages can't include links, emails or phone numbers.",
  blocked = "That message isn't allowed.",
  ["too-soon"] = "One moment — that was quick.",
  closed = "There's nobody here to hear it right now.",
}

M.LIMIT = 20
M.WINDOW_MS = 30 * 60 * 1000
M.KEY_PREFIX = "tiny:chat-history:"

function M.key(room) return M.KEY_PREFIX .. room end

local function is_message(m)
  return type(m) == "table" and type(m.pid) == "string" and type(m.name) == "string" and type(m.text) == "string"
    and #m.text > 0 and type(m.at) == "number" and m.at == m.at and m.at ~= math.huge and m.at ~= -math.huge
end

-- parseChatHistory: the decoded stored list's messages within the window, oldest first, at most LIMIT.
function M.parse(list, now)
  if type(list) ~= "table" then return {} end
  local oldest, kept = now - M.WINDOW_MS, {}
  for _, m in ipairs(list) do
    if is_message(m) and m.at >= oldest then kept[#kept + 1] = { pid = m.pid, name = m.name, text = m.text, at = m.at, verified = m.verified == true or nil } end
  end
  local out = {}
  for i = math.max(1, #kept - M.LIMIT + 1), #kept do out[#out + 1] = kept[i] end
  return out
end

-- The list as JSON, the same text chat-history.ts writes.
function M.encode(list)
  local parts = {}
  for i, m in ipairs(list) do
    parts[i] = ('{"pid":%s,"name":%s,"text":%s,"at":%.0f%s}'):format(Wire.quote(m.pid), Wire.quote(m.name), Wire.quote(m.text), m.at,
      m.verified and ',"verified":true' or "")
  end
  return "[" .. table.concat(parts, ",") .. "]"
end

-- A store of rooms' histories: storage is optional { get(key) -> decoded list or nil, set(key, json) }.
-- The in-memory copy is freshest, so a blocked or full sessionStorage never hides a line we kept.
function M.store(storage)
  local memory = {}
  local s = {}
  local function raw(room)
    if memory[room] then return memory[room] end
    if storage then
      local ok, list = pcall(storage.get, M.key(room))
      if ok and type(list) == "table" then memory[room] = list; return list end
    end
    return nil
  end
  function s.read(room, now) return M.parse(raw(room), now) end
  function s.append(room, message, now)
    local list = M.parse(raw(room), now)
    list[#list + 1] = message
    if #list > M.LIMIT then table.remove(list, 1) end
    memory[room] = list
    if storage then pcall(storage.set, M.key(room), M.encode(list)) end
    return list
  end
  return s
end

-- What the panel lists: the user's own lines always; others' unless all chat or that visitor is muted.
function M.shown(history, chat_muted, muted)
  local out = {}
  for _, m in ipairs(history) do
    if m.pid == "self" or (not chat_muted and not muted[m.pid]) then out[#out + 1] = m end
  end
  return out
end

-- remote-visitors.ts arrivals: the screen reader hears when others arrive in an empty view, at most
-- every 30 s. a = { last = 0, at = -math.huge }; count is how many are drawn; now in seconds.
function M.arrivals(a, count, now)
  local text
  if count > 0 and a.last == 0 and now - a.at > 30 then
    text = count == 1 and "Another visitor is here." or ("%d other visitors are here."):format(count)
    a.at = now
  end
  a.last = count
  return text
end

return M
