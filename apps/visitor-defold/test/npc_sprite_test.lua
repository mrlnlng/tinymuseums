-- lua/npc_sprite.lua: a walking NPC whose walk sheet is still downloading plays the small bundled walk
-- cycle, never one still cel, and moves to the full sheet the moment it arrives.
local Sprite = require "lua.npc_sprite"
local Cast = require "lua.npc_cast"
local Layer = require "lua.npc_layer"

local function cels_over_a_stride(id)
  local stride = Cast.member(id).stride
  local view, cels = { id = id }, {}
  for i = 0, 11 do
    local _, cel = Layer.cel(view, { length = stride, done = stride * i / 12 }, 0, false, 1)
    cels[#cels + 1] = cel
  end
  return cels
end

test("npc sprite: a walking NPC without its walk sheet plays changing small walk cels", function()
  local seen, anims = {}, {}
  for _, cel in ipairs(cels_over_a_stride("pip")) do
    for _, have in ipairs({ {}, { idle = true } }) do
      local p = Sprite.pick("pip", "walk", cel, have)
      eq(p.src, "bundle", "small cels are in npcs.atlas")
      ok(p.anim:match("^pip%-walklo%-%d$"), p.anim)
      ok(p.w < 1 and p.h < 1, "smaller box than the full cel")
    end
    local anim = Sprite.pick("pip", "walk", cel, { idle = true }).anim
    if not seen[anim] then seen[anim] = true; anims[#anims + 1] = anim end
  end
  eq(#anims, Sprite.FRAMES, "every small cel shows during one stride")
end)

test("npc sprite: the small cel's box is centred on the full cel, so feet and mirror axis stay put", function()
  local b = Sprite.BOX
  near((b.x0 + b.x1) / 2, Cast.FRAME.width / 2, 1e-9)
  near((b.y0 + b.y1) / 2, Cast.FRAME.height / 2, 1e-9)
  ok(b.y1 >= Cast.FRAME.anchorY, "the feet are inside the box")
  local p = Sprite.pick("bram", "walk", 3, {})
  near(p.w * Cast.FRAME.width, b.x1 - b.x0, 1e-9)
  near(p.h * Cast.FRAME.height, b.y1 - b.y0, 1e-9)
end)

test("npc sprite: the full walk sheet takes over as soon as it is ready", function()
  for cel = 0, Cast.FRAME.count - 1 do
    local p = Sprite.pick("pip", "walk", cel, { walk = true, idle = true })
    eq(p.src, "walk"); eq(p.anim, "c" .. cel); eq(p.w, 1); eq(p.h, 1)
  end
end)

test("npc sprite: idle uses the idle sheet, else a planted walk cel, never nothing", function()
  local p = Sprite.pick("kip", "idle", 2, { idle = true })
  eq(p.src, "idle"); eq(p.anim, "c2")
  p = Sprite.pick("kip", "idle", 2, { walk = true })
  eq(p.src, "walk"); eq(p.anim, "c0"); eq(p.w, 1)
  p = Sprite.pick("kip", "idle", 2, {})
  eq(p.src, "bundle"); eq(p.anim, "kip-walklo-0")
end)

test("npc sprite: Juno plays her bundled full cels unchanged", function()
  for cel = 0, Cast.FRAME.count - 1 do
    local p = Sprite.pick("button", "walk", cel, {})
    eq(p.src, "bundle"); eq(p.anim, "juno-walk-" .. cel); eq(p.w, 1); eq(p.h, 1)
  end
  eq(Sprite.pick("button", "idle", 3, {}).anim, "juno-idle-3")
end)

test("npc sprite: every downloaded walker has its small cels in npcs.atlas", function()
  local f = assert(io.open("main/npcs/npcs.atlas", "rb"))
  local atlas = f:read("*a"); f:close()
  for _, c in ipairs(Cast.CAST) do
    if c.id ~= Sprite.BUNDLED then
      for n = 0, Sprite.FRAMES - 1 do
        local name = ("%s-walklo-%d"):format(c.id, n)
        ok(atlas:find("/assets/npcs/walklo/" .. name .. ".png", 1, true), "npcs.atlas lacks " .. name)
        local png = io.open("assets/npcs/walklo/" .. name .. ".png", "rb")
        ok(png, "missing " .. name); png:close()
      end
    end
  end
end)
