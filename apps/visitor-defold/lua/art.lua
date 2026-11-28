-- Paintings streamed at runtime (as the web hall's scene.ts beginLoad does): where to fetch one and the
-- one-frame atlas that shows it. No Defold calls, so it runs under plain LuaJIT.
local M = {}

-- base: a URL ending in "/" (the page's directory on the web, tiny.art_base on native).
function M.url(base, remote)
  if base:sub(-1) ~= "/" then base = base .. "/" end
  return base .. remote:gsub("^/", "")
end

-- resource.create_atlas data for a whole w x h image shown as one frame named `name`.
function M.atlas(name, texture_path, w, h)
  return {
    texture = texture_path,
    animations = { { id = name, width = w, height = h, frames = { 1 } } },
    geometries = { {
      id = name, width = w, height = h, pivot_x = 0.5, pivot_y = 0.5,
      vertices = { 0, 0, 0, h, w, h, w, 0 },
      uvs = { 0, 0, 0, h, w, h, w, 0 },
      indices = { 0, 1, 2, 0, 2, 3 },
    } },
  }
end

return M
