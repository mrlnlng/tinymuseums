-- The viewer's decoded paintings, kept as GUI textures so reopening a piece draws it at once instead of
-- decoding its bytes again. Pure bookkeeping: the viewer creates and deletes the textures; this module
-- says which ones it holds, which picture of a piece is best, and which texture names to delete.
-- Bounded by count and by RGBA bytes (w*h*4); the least recently used goes first, and an entry pinned by
-- a slot on screen is never evicted (the bounds are met again once it is unpinned).
local M = {}

M.MAX_COUNT = 3
M.MAX_BYTES = 24 * 1024 * 1024

function M.new(max_count, max_bytes)
  return { by_name = {}, keys = {}, count = 0, bytes = 0, tick = 0,
    max_count = max_count or M.MAX_COUNT, max_bytes = max_bytes or M.MAX_BYTES }
end

local function key_of(piece, kind, w, h) return ("%s|%s|%dx%d"):format(tostring(piece), tostring(kind), w, h) end

local function touch(c, e) c.tick = c.tick + 1; e.used = c.tick end

local function drop(c, e, out)
  c.by_name[e.name], c.keys[e.key] = nil, nil
  c.count, c.bytes = c.count - 1, c.bytes - e.bytes
  out[#out + 1] = e.name
end

-- Evict unpinned entries, least recently used first, until both bounds hold. Returns the names evicted.
function M.trim(c, out)
  out = out or {}
  while c.count > c.max_count or c.bytes > c.max_bytes do
    local victim
    for _, e in pairs(c.by_name) do
      if e.pins == 0 and (not victim or e.used < victim.used) then victim = e end
    end
    if not victim then break end
    drop(c, victim, out)
  end
  return out
end

function M.owns(c, name) return name ~= nil and c.by_name[name] ~= nil end

-- Hand texture `name` (piece `piece`, kind "art" or "framed", w x h) to the cache, pinned when it is on
-- screen. better(old, new) says whether new is a sharper picture than old: an unpinned picture of the
-- same piece that new beats is evicted at once. Returns accepted, evicted names. Not accepted (no piece,
-- the same picture already held, or larger than the whole byte cap) leaves the texture with the caller.
function M.put(c, piece, name, kind, w, h, pinned, better)
  local out = {}
  if piece == nil or not name or c.by_name[name] or not (w and h) then return false, out end
  local key = key_of(piece, kind, w, h)
  local bytes = w * h * 4
  if c.keys[key] or bytes > c.max_bytes then return false, out end
  local e = { name = name, key = key, piece = piece, kind = kind, w = w, h = h, bytes = bytes, pins = pinned and 1 or 0 }
  if better then
    for _, o in pairs(c.by_name) do
      if o.piece == piece and o.pins == 0 and better(o, e) then drop(c, o, out) end
    end
  end
  c.by_name[name], c.keys[key] = e, e
  c.count, c.bytes = c.count + 1, c.bytes + bytes
  touch(c, e)
  M.trim(c, out)
  return true, out
end

-- The best picture held for a piece (better(a, b): b is sharper than a; default the larger area), and
-- marks it used. nil when none is held.
function M.best(c, piece, better)
  if piece == nil then return nil end
  better = better or function(a, b) return b.w * b.h > a.w * a.h end
  local best
  for _, e in pairs(c.by_name) do
    if e.piece == piece and (not best or better(best, e)) then best = e end
  end
  if best then touch(c, best) end
  return best
end

-- Whether any picture of the piece is held (no use mark: a neighbour's prefetch only asks).
function M.holds(c, piece)
  for _, e in pairs(c.by_name) do if e.piece == piece then return true end end
  return false
end

function M.pin(c, name)
  local e = c.by_name[name]
  if e then e.pins = e.pins + 1; touch(c, e) end
  return e ~= nil
end

-- A slot let go of `name`: it stays cached (most recently used); returns the names now evicted.
function M.unpin(c, name)
  local e = c.by_name[name]
  if e and e.pins > 0 then e.pins = e.pins - 1; touch(c, e) end
  return M.trim(c)
end

-- Forget everything (leaving the room, the script's final): every texture name held, once each.
function M.clear(c)
  local out = {}
  for _, e in pairs(c.by_name) do out[#out + 1] = e.name end
  table.sort(out)
  c.by_name, c.keys, c.count, c.bytes = {}, {}, 0, 0
  return out
end

return M
