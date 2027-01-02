-- What the Studio section tests share: a font measure, and reading a layout's buttons and text. A layout is a section's own
-- ({ ops, hits }) or the whole shell's ({ nav, content }).
local Studio = require "lua.studio"
local Focus = require "lua.studio_focus"
local M = {}

function M.measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local function parts(L) return L.nav and { L.nav, L.content } or { L } end

function M.find_hit(L, id, data)
  for _, part in ipairs(parts(L)) do
    for _, h in ipairs(part.hits) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

function M.texts(L)
  local list = {}
  for _, part in ipairs(parts(L)) do
    for _, op in ipairs(part.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  end
  return table.concat(list, "\n")
end

-- SA-16: each view has a complete, stable Tab order at the web's two screenshot sizes.
function M.check_tab_order(views)
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, v in ipairs(views) do
      eq(table.concat(Focus.audit(Studio.layout(v, size[1], size[2], M.measure), v.view), "; "), "", v.view .. " " .. size[1])
    end
  end
end

return M
