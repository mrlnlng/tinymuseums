-- The backpack and Ochre's shop are in the bootstrap: their icons come from two small atlases
-- (main/gui/room_icons.atlas, main/gui/closet_icons.atlas) so the whole personal-room and atelier
-- textures stay in the rooms pack instead of the archive every first visit downloads before Start.
-- Every animation those screens play must be in the small atlas they now use.
local B = require "lua.backpack"
local Originals = require "lua.paint_originals"

local function anims(path)
  local f = assert(io.open(path, "rb"), path)
  local src = f:read("*a")
  f:close()
  local set = {}
  for img in src:gmatch('image: "([^"]+)"') do set[img:match("([^/]+)%.png$")] = true end
  return set
end

local function gui_texture(path, name)
  local f = assert(io.open(path, "rb"), path)
  local src = f:read("*a")
  f:close()
  return src:match('name: "' .. name .. '"%s*texture: "([^"]+)"')
end

test("icon atlases: the backpack and the shop point at the small atlases", function()
  eq(gui_texture("main/gui/backpack.gui", "room"), "/main/gui/room_icons.atlas")
  eq(gui_texture("main/gui/backpack.gui", "atelier"), "/main/gui/closet_icons.atlas")
  eq(gui_texture("main/gui/paintshop.gui", "room"), "/main/gui/room_icons.atlas")
end)

test("icon atlases: every backpack outfit, bow and character picture is in the atlas its texture names", function()
  local atlas = { room = anims("main/gui/room_icons.atlas"), atelier = anims("main/gui/closet_icons.atlas") }
  for ref, art in pairs(B.COSTUME_ART) do ok(atlas.atelier[art[1]], "costume " .. ref) end
  for ref, art in pairs(B.BOW_ART) do ok(atlas.atelier[art[1]], "bow " .. ref) end
  for id, art in pairs(B.CHARACTER_ART) do ok(atlas[art[1]] and atlas[art[1]][art[2]], "character " .. id) end
end)

test("icon atlases: every framed original the art store sells is in the shop's room atlas", function()
  local room = anims("main/gui/room_icons.atlas")
  local n = 0
  for ref in pairs(Originals.props) do
    if ref:match("^original%-") then ok(room["prop-" .. ref], ref); n = n + 1 end
  end
  ok(n > 0, "the store sells originals")
end)
