-- The paginated hall: GET /api/hall pages in, the hall layout (lua/layout.lua) and the sprites each slot
-- puts on the wall out, plus which of them stand near the camera. No Defold calls.
local Layout = require "lua.layout"
local C = require "lua.config"
local M = {}

local PLAQUE = { w = 0.86, aspect = 811 / 400, gap = 0.05, clearance = 0.03, z = 0.4 } -- config.ts:64; @2x plaque
local BASEBOARD_H = 0.17                                                              -- config.ts:12
-- pedestal.ts createPedestal: variant i picks the manifest's pedestals[i % 5] (public/assets/manifest.json).
local PEDESTALS = {
  { name = "pedestal-1", aspect = 862 / 1173, voice = "owl" },
  { name = "pedestal-2", aspect = 862 / 1173 },
  { name = "pedestal-3", aspect = 862 / 1173, voice = "harp" },
  { name = "pedestal-4", aspect = 821 / 1299 },
  { name = "pedestal-5", aspect = 821 / 1299 },
}
local PEDESTAL = { h = 1.55, y = 0.6, z = 0.3 } -- config.ts:68-71
-- A withdrawn slot whose work was never framed (GET /api/hall?stable=1 canvas null): the usual portrait size.
local WITHDRAWN_CANVAS = { w = 2.0525, h = 2.9 }
-- Fetch the next page once the camera is this close to the end of what is known (scene.ts loads ahead).
M.PREFETCH = 16 -- config.ts loading.prefetchAheadUnits

local function spans_of(doors)
  local spans = {}
  for _, d in ipairs(doors or {}) do
    spans[#spans + 1] = { x = d.x, width = d.width, top = d.under and (Layout.HALL_DOOR_FOOT + d.height) or nil }
  end
  return spans
end

-- doors: doors.json or GET /api/bootstrap entries { x, width, height, under }.
function M.new(doors)
  return setmetatable({ doors = spans_of(doors), slots = {}, next_index = 0, epoch = nil, loading = false }, { __index = M })
end

-- The live doors (GET /api/bootstrap) replacing the bundled ones; build() lays the hall out again.
function M:set_doors(doors)
  self.doors = spans_of(doors)
end

-- A page as the route returns it. A page from another epoch means the hall changed under the visitor:
-- returns "reset" and the caller starts again from index 0.
function M:add_page(page)
  self.loading = false
  if self.epoch and page.epochId ~= self.epoch then
    self.slots, self.next_index, self.epoch = {}, 0, nil
    return "reset"
  end
  self.epoch = page.epochId
  for _, s in ipairs(page.slots or {}) do
    -- By index: a page fetched twice adds nothing; a slot fetched again (now withdrawn) replaces itself.
    if s.display or s.withdrawn then self.slots[s.index + 1] = s end
  end
  self.next_index = page.nextIndex
  return "ok"
end

function M:complete() return self.next_index == nil end

-- Slots known so far, in order, stopping at the first gap.
function M:known()
  local out = {}
  for i = 1, #self.slots do
    if not self.slots[i] then break end
    out[i] = self.slots[i]
  end
  return out
end

-- Rebuilds the layout and every gallery sprite. Keys are stable, so the caller can diff by key.
function M:build()
  local known = self:known()
  local widths, heights = {}, {}
  for i, s in ipairs(known) do
    local canvas = s.display and s.display.canvas or s.canvas or WITHDRAWN_CANVAS
    widths[i] = canvas.w * C.piece.scale -- scene.ts wallSize: canvas (px / 400) * piece.scale
    heights[i] = canvas.h * C.piece.scale
  end
  local layout = Layout.compute(widths, self:complete(), self.doors)
  local items = {}
  local plaque_h = PLAQUE.w / PLAQUE.aspect
  local plaque_y = math.max(C.displayBottomY - PLAQUE.gap - plaque_h / 2, BASEBOARD_H + PLAQUE.clearance + plaque_h / 2) -- scene.ts:323-327
  for i, s in ipairs(known) do
    local d, w, h, x, lift = s.display, widths[i], heights[i], layout.centerX[i], layout.lift[i]
    if not d then
      -- No longer on view: its place on the wall stays, holding the empty frame, so nothing moves.
      items[#items + 1] = { key = "p" .. i, name = w > h and "frame-landscape" or "frame", x = x, y = lift + C.displayBottomY + h / 2,
        w = w, h = h, z = 0, interactive = false, withdrawn = true, slot = s.index }
    else
      local name = "piece-" .. d.pieceId:sub(1, 8)
      items[#items + 1] = { key = "p" .. i, name = name, x = x, y = lift + C.displayBottomY + h / 2, w = w, h = h, z = 0,
        interactive = true, mask = false, piece_id = d.pieceId, title = d.title, artist = d.artistName, slot = s.index,
        remote = "pieces/" .. name, placeholder = w > h and "frame-landscape" or "frame" }
      items[#items + 1] = { key = "q" .. i, name = "plaque", x = x, y = lift + plaque_y, w = PLAQUE.w, h = plaque_h, z = PLAQUE.z, interactive = false }
    end
  end
  for i, x in ipairs(layout.pedestalX) do
    local p = PEDESTALS[(i - 1) % #PEDESTALS + 1]
    items[#items + 1] = { key = "s" .. i, name = p.name, x = x, y = PEDESTAL.y, h = PEDESTAL.h, w = PEDESTAL.h * p.aspect, z = PEDESTAL.z, interactive = true, voice = p.voice }
  end
  return layout, items
end

-- True when the next page should be requested now.
function M:wants_page(camera_x, layout)
  return not self.loading and self.next_index ~= nil and camera_x + M.PREFETCH >= layout.totalLength
end

-- Items overlapping [x - half, x + half].
function M.near(items, x, half)
  local out = {}
  for _, it in ipairs(items) do
    if it.x + it.w / 2 >= x - half and it.x - it.w / 2 <= x + half then out[#out + 1] = it end
  end
  return out
end

return M
