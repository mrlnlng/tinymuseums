-- lua/npc_portrait.lua + the faces tools/export-npcs.mjs bakes into main/npcs/faces.atlas: every cast
-- member has the one talk face its card kind draws, the guide ids that appear in repo data have a guide
-- face, the crop boxes the tool wrote agree with the Lua rules, and the face texture (not the hall's
-- sprite atlas) lists every image. The pixel check against the old runtime crop lives in
-- `node apps/visitor-defold/tools/export-npcs.mjs --check`.
local Talk = require "lua.npc_talk"
local Cast = require "lua.npc_cast"
local P = require "lua.npc_portrait"
local Faces = require "lua.npc_portraits"

local GUIDE_IDS = {} -- no shipped door has a guide; see tools/export-npcs.mjs

local function read(path)
  local f = assert(io.open(path, "rb"))
  local s = f:read("*a")
  f:close()
  return s
end

test("npc portrait: every cast member has the talk face its card kind draws", function()
  local names = {}
  local staff = 0
  for _, c in ipairs(Cast.CAST) do
    local e = Faces[c.id]
    ok(e, "no baked face for " .. c.id)
    local kind = Talk.card(c.id)
    if kind == "staff" then staff = staff + 1 end
    ok(type(e.talk) == "string" and #e.talk > 0, c.id .. " has no talk face")
    ok(not names[e.talk], "duplicate face " .. e.talk)
    names[e.talk] = true
    eq(e.size[1], Cast.FRAME.width * 4); eq(e.size[2], Cast.FRAME.height)
    eq(e.kind, kind, c.id .. " baked kind")
    -- One face per character: the kind it is never drawn as has no image.
    eq(P.talk_image(c.id, kind), e.talk, c.id .. " talk image")
    local other = kind == "staff" and "visitor" or "staff"
    eq(P.talk_image(c.id, other), nil, c.id .. " must not bake the " .. other .. " card")
  end
  eq(staff, 11, "the museum's eleven staff")
  eq(P.talk_image("moss", "staff"), "portrait-moss", "Wade's staff face is baked")
  local count = 0
  for _ in pairs(Faces) do count = count + 1 end
  eq(count, #Cast.CAST, "one entry per cast member")
end)

test("npc portrait: no guide face is baked while no shipped door has a guide", function()
  for _, c in ipairs(Cast.CAST) do
    local e = Faces[c.id]
    if GUIDE_IDS[c.id] then
      ok(type(e.guide) == "string" and #e.guide > 0, c.id .. " has no guide face")
      eq(P.guide_image(c.id), e.guide, c.id .. " guide image")
    else
      eq(e.guide, nil, c.id .. " should not bake a never-shown guide face")
      eq(P.guide_image(c.id), nil, c.id .. " has no guide face, so the card keeps its placeholder")
    end
  end
  eq(P.guide_image("nobody"), nil)
  eq(P.talk_image("nobody", "staff"), nil)
end)

test("npc portrait: the crop boxes the tool baked equal lua/npc_portrait.lua's rules", function()
  for _, c in ipairs(Cast.CAST) do
    local e = Faces[c.id]
    local w, h = e.size[1], e.size[2]
    for _, kind in ipairs({ "staff", "visitor", "guide" }) do
      local want = e.crop[kind]
      local x0, y0, tw, th = P.crop(w, h, e.bounds[1], e.bounds[2], kind)
      eq(x0, want[1], c.id .. " " .. kind .. " x0")
      eq(y0, want[2], c.id .. " " .. kind .. " y0")
      eq(tw, want[3], c.id .. " " .. kind .. " width")
      eq(th, want[4], c.id .. " " .. kind .. " height")
    end
    eq(e.crop.visitor[3], 176); eq(e.crop.visitor[4], 176); eq(e.crop.visitor[2], 0)
    eq(e.crop.staff[3], 144); eq(e.crop.staff[4], 120); eq(e.crop.staff[2], 4)
    eq(e.crop.guide[1], 0); eq(e.crop.guide[3], 256); eq(e.crop.guide[4], 224)
  end
end)

test("npc portrait: faces are baked at the drawn size, never bigger", function()
  -- The phone maxima measured with the TM_FACE size probe (tools/export-npcs.mjs's DRAW).
  local MAX = { staff = { 144, 120 }, visitor = { 128, 128 } }
  for _, c in ipairs(Cast.CAST) do
    local e = Faces[c.id]
    local cap = MAX[e.kind]
    ok(e.talk_size[1] <= cap[1] and e.talk_size[2] <= cap[2], c.id .. " talk face bigger than drawn")
    ok(e.talk_size[1] <= e.crop[e.kind][3] and e.talk_size[2] <= e.crop[e.kind][4], c.id .. " talk face bigger than its crop")
    if e.guide then
      ok(e.guide_size[1] <= 249 and e.guide_size[2] <= 218, c.id .. " guide face bigger than drawn")
    end
  end
end)

test("npc portrait: the visitor mask is opaque at the centre and gone at the rim", function()
  local tw = 176
  near(P.cover((tw - 1) / 2, (tw - 1) / 2, tw), 1)
  eq(P.cover(0, 0, tw), 0)
  eq(P.cover(tw - 1, tw - 1, tw), 0)
  local c = (tw - 1) / 2
  local inside = P.cover(1, c, tw) -- one pixel in from the left rim (distance c - 1)
  ok(inside > 0 and inside < 1, "one pixel inside the rim is a partial cover")
  eq(P.cover(0, c, tw), 0)
  ok(P.cover(1, c, tw) > P.cover(0, c, tw), "the mask fades outward")
end)

test("npc portrait: faces.atlas lists every face and the hall atlas stays sprite-only", function()
  local faces = read("main/npcs/faces.atlas")
  local npcs = read("main/npcs/npcs.atlas")
  for _, c in ipairs(Cast.CAST) do
    local e = Faces[c.id]
    local names = { e.talk }
    if e.guide then names[#names + 1] = e.guide end
    for _, name in ipairs(names) do
      ok(faces:find('image: "/assets/npcs/faces/' .. name .. '.png"', 1, true), "faces atlas is missing " .. name)
      ok(not npcs:find(name, 1, true), "the hall's npcs.atlas must not carry " .. name)
      local f = io.open("assets/npcs/faces/" .. name .. ".png", "rb")
      ok(f, "missing assets/npcs/faces/" .. name .. ".png")
      f:close()
    end
  end
  -- The GUI scripts play image ids directly; keep both atlases plain image lists.
  ok(not faces:find("animations", 1, true), "faces.atlas should stay an image list")
  ok(not npcs:find("animations", 1, true), "npcs.atlas should stay an image list")
end)
