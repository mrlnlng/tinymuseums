-- What a screen reader is told about the hall (plan 3.5): a canvas is invisible to it, so the artworks
-- near the camera are mirrored as a list of labels the page keeps in the DOM. No Defold calls.
local M = {}

-- items: gallery items (lua/hall.lua) with title and artist; only those overlapping [x - half, x + half].
-- Returns entries { id, label } left to right.
function M.entries(items, x, half)
  local near = {}
  for _, it in ipairs(items) do
    if it.title and it.x + it.w / 2 >= x - half and it.x - it.w / 2 <= x + half then near[#near + 1] = it end
  end
  table.sort(near, function(a, b) return a.x < b.x end)
  local out = {}
  for i, it in ipairs(near) do
    out[i] = { id = it.key, label = it.artist and (it.title .. ", by " .. it.artist) or it.title }
  end
  return out
end

-- One string that changes exactly when the list does, so the page is rewritten only then.
function M.signature(entries)
  local parts = {}
  for i, e in ipairs(entries) do parts[i] = e.id .. "=" .. e.label end
  return table.concat(parts, "\n")
end

-- The controls a canvas screen draws (buttons, links) are invisible to a screen reader and out of
-- the page's Tab order. The caller passes their CSS-px boxes (x, y from the page's top-left, y down);
-- the page mirrors each as a real <button> or <a> with this name, so it has a role and an accessible
-- name without changing the picture. Entries without an id or a label are not exposed.
function M.controls(specs)
  local out = {}
  for _, s in ipairs(specs or {}) do
    if type(s) == "table" and type(s.id) == "string" and s.id ~= ""
      and type(s.label) == "string" and s.label ~= "" then
      out[#out + 1] = {
        id = s.id, label = s.label, role = s.role == "link" and "link" or "button",
        x = tonumber(s.x) or 0, y = tonumber(s.y) or 0,
        w = tonumber(s.w) or 0, h = tonumber(s.h) or 0,
        advance = s.advance == true or nil,
      }
    end
  end
  return out
end

-- A stable string over what the page paints for the controls: names, roles and boxes. The caller
-- rewrites only when this changes, not every frame.
function M.control_signature(controls)
  local parts = {}
  for i, c in ipairs(controls or {}) do
    parts[i] = ("%s=%s:%s@%.2f,%.2f,%.2f,%.2f%s"):format(
      c.id, c.role, c.label, c.x, c.y, c.w, c.h, c.advance and "!" or "")
  end
  return table.concat(parts, "\n")
end

return M
