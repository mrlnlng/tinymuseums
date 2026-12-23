-- packages/core/src/slots/outfit.ts in Lua: the outfit slot's parse, migrations (v1 to v4),
-- per-register merge and restamp, so the game reads and writes the same server slot as the web player.
-- JSON null is M.NULL (decode with a sentinel for null, such as Defold's
-- json.decode(s, { decode_null_as_userdata = true }) and pass json.null as null). No Defold calls.
local M = {}

M.VERSION = 4
M.MAX_BYTES = 480
M.CHARACTERS = { bunny = true, cat = true, otter = true, bruce = true, cheese = true }
-- Outerwear of its own: it takes a top off, and a top takes it off, instead of stacking.
M.CLASHES_WITH_TOP = { ["gold-cape"] = true, ["cheese-outfit"] = true }
M.NULL = setmetatable({}, { __tostring = function() return "null" end })

local function is_null(v) return v == nil or v == M.NULL end

-- Pieces worn over the dress rather than in place of it.
function M.is_top(id)
  return type(id) == "string" and (id:sub(1, 9) == "cardigan-" or id:sub(1, 8) == "sweater-" or id:sub(1, 6) == "shirt-")
end

-- Pieces for the feet, worn with anything else.
function M.is_shoes(id) return type(id) == "string" and id:sub(-6) == "-boots" end

local function is_id(v) return type(v) == "string" and #v <= 32 and v:match("^[a-z][a-z0-9-]*$") ~= nil end
local function is_stamp(v) return type(v) == "number" and v >= 0 and v == math.floor(v) and v <= 9007199254740991 end

local function count(t) local n = 0 for _ in pairs(t) do n = n + 1 end return n end

-- A register is exactly { v, at }; a null v must be M.NULL, as { "at": 1 } without v is not a register.
local function is_latest(r, valid)
  if type(r) ~= "table" or r == M.NULL or r.v == nil then return false end
  for k in pairs(r) do if k ~= "v" and k ~= "at" then return false end end
  return is_stamp(r.at) and valid(r.v)
end

local function id_or_null(v) return is_null(v) or is_id(v) end

function M.parse(doc)
  if type(doc) ~= "table" or doc == M.NULL or count(doc) ~= 5 then return nil end
  local ok = is_latest(doc.character, function(v) return M.CHARACTERS[v] == true end)
    and is_latest(doc.costume, id_or_null) and is_latest(doc.bow, id_or_null) and is_latest(doc.top, id_or_null)
    and is_latest(doc.shoes, id_or_null)
  return ok and doc or nil
end

function M.empty()
  return { character = { v = "bunny", at = 0 }, costume = { v = M.NULL, at = 0 }, bow = { v = M.NULL, at = 0 }, top = { v = M.NULL, at = 0 },
    shoes = { v = M.NULL, at = 0 } }
end

local function copy(t) local o = {} for k, v in pairs(t) do o[k] = v end return o end

local MIGRATIONS = {
  -- v1 had { character, costume }: a Kiki costume supplies the bow too.
  [1] = function(old)
    if type(old) ~= "table" or old == M.NULL or count(old) ~= 2 then return nil end
    local doc, c = copy(old), old.costume
    doc.bow = { v = (type(c) == "table" and c.v == "kiki") and "kiki" or M.NULL, at = type(c) == "table" and c.at or 0 }
    return doc
  end,
  -- v2: clothes stack, so a cardigan worn in the costume's place moves to the top layer.
  [2] = function(old)
    if type(old) ~= "table" or old == M.NULL or count(old) ~= 3 then return nil end
    local doc, c = copy(old), old.costume
    if type(c) ~= "table" or not M.is_top(c.v) then
      doc.top = { v = M.NULL, at = 0 }
    else
      doc.costume = { v = M.NULL, at = c.at }
      doc.top = { v = c.v, at = c.at }
    end
    return doc
  end,
  -- v3 had nothing on the feet.
  [3] = function(old)
    if type(old) ~= "table" or old == M.NULL or count(old) ~= 4 then return nil end
    local doc = copy(old)
    doc.shoes = { v = M.NULL, at = 0 }
    return doc
  end,
}

-- slots/index.ts upgrade: a stored doc at `version` brought to VERSION and parsed, or nil.
function M.upgrade(version, raw)
  if version > M.VERSION then return nil end
  local doc = raw
  for v = version, M.VERSION - 1 do
    local migrate = MIGRATIONS[v]
    if not migrate then return nil end
    doc = migrate(doc)
    if doc == nil then return nil end
  end
  return M.parse(doc)
end

-- merge.ts encoded(): JSON of the value. Ids are [a-z0-9-], so no escaping is needed.
local function encoded(v) return is_null(v) and "null" or ('"' .. v .. '"') end

-- merge.ts latest: the later stamp wins; equal stamps fall back to the encoded value, so every device agrees.
function M.latest(a, b)
  if a.at ~= b.at then return a.at > b.at and a or b end
  return encoded(a.v) >= encoded(b.v) and a or b
end

function M.merge(a, b)
  return { character = M.latest(a.character, b.character), costume = M.latest(a.costume, b.costume),
    bow = M.latest(a.bow, b.bow), top = M.latest(a.top, b.top),
    shoes = M.latest(a.shoes, b.shoes) }
end

-- merge.ts restamp: a new choice always stamps later than the one it replaces. now_ms: wall clock in ms.
function M.restamp(current, v, now_ms)
  return { v = v, at = math.max(math.floor(now_ms), current.at + 1) }
end

-- What the rig wears (lua/rig.lua costumes): dress, bow, top, shoes as ids or nil.
function M.worn(doc)
  local function id(r) return not is_null(r.v) and r.v or nil end
  return doc.character.v, id(doc.costume), id(doc.bow), id(doc.top), id(doc.shoes)
end

return M
