-- The museum's NPCs: who they are, what each does, and which place kinds each room builds
-- (apps/web/src/features/npcs/cast.ts, jobs.ts, places.ts). No Defold calls.
local M = {}

-- Every cel is 256x224, six cels per walk loop at 8 fps, standing on the shared ground row 208.
M.FRAME = { width = 256, height = 224, count = 6, fps = 8, anchorY = 208 }

-- The idle cels share the walk registration. The holds let the NPC breathe and blink.
M.IDLE = {
  count = 4,
  timeline = {
    { cel = 0, ["until"] = 620 }, { cel = 1, ["until"] = 1020 }, { cel = 0, ["until"] = 1470 },
    { cel = 2, ["until"] = 1890 }, { cel = 0, ["until"] = 2420 }, { cel = 3, ["until"] = 2540 },
    { cel = 0, ["until"] = 3200 },
  },
}

function M.idle_cel(elapsed_ms)
  local tl = M.IDLE.timeline
  local t = elapsed_ms % tl[#tl]["until"]
  for _, e in ipairs(tl) do if t < e["until"] then return e.cel end end
  return 0
end

-- The sheet's 192 px reference figure stands 0.68 world units tall, half the hall player.
M.WORLD_PER_PX = 0.68 / 192

-- stride: world units the painted feet cover in one six-cel walk loop, measured from the sheet.
M.CAST = {
  { id = "pip", name = "Pip", role = "Stamp clerk", anchorX = 146, stride = 0.355 },
  { id = "bram", name = "Gus", role = "Head bellhop", anchorX = 146, stride = 0.355 },
  { id = "moss", name = "Wade", role = "Pond keeper", anchorX = 125, stride = 0.411 },
  { id = "percy", name = "Percy", role = "Post carrier", anchorX = 130, stride = 0.475 },
  { id = "tuck", name = "Tuck", role = "Night bellhop", anchorX = 146, stride = 0.355 },
  { id = "bun", name = "Ochre", role = "Paint seller", anchorX = 146, stride = 0.355 },
  { id = "sprig", name = "Sothebys", role = "Art buyer", anchorX = 146, stride = 0.355 },
  { id = "button", name = "Juno", role = "Bellhop crew", anchorX = 146, stride = 0.355 },
  { id = "kip", name = "Kip", role = "Doorman", anchorX = 146, stride = 0.355 },
  { id = "sorrel", name = "Sorrel", role = "Parcel courier", anchorX = 130, stride = 0.475 },
  { id = "opal", name = "Opal", role = "Telegram dove", anchorX = 130, stride = 0.475 },
}

-- The six residents follow one shared schedule; the four wanderers stay local to each device. Ochre
-- (bun) and Sothebys (sprig, scheduled but never drawn from the schedule) are neither: they keep a fixed post (lua/npc_places.lua HALL_KEEPERS).
M.RESIDENT_IDS = { "opal", "tuck", "sprig", "sorrel", "percy", "kip" }
M.WANDERER_IDS = { "pip", "bram", "moss", "button" }

-- The mean painted gait across the walk sheets.
M.NPC_WALK_SPEED = 0.55

local BY_ID = {}
for _, c in ipairs(M.CAST) do BY_ID[c.id] = c end

-- An unknown id is a data bug, so it errors rather than returning a placeholder.
function M.member(id)
  return BY_ID[id] or error("Unknown NPC: " .. tostring(id))
end

-- visits: place kinds worked at, most important first. order: "tour" walks them in floor order and
-- back, "errand" picks another at random. dwell: seconds at each stop. emote: shown on arriving and
-- just before moving on. meet: shown when meeting another NPC. stand: x offset from the place.
-- roam: chance per stop to head for a door.
local function job(visits, order, dmin, dmax, emote, meet, stand, roam)
  return { visits = visits, order = order, dwell = { dmin, dmax }, emote = emote, meet = meet, stand = stand, roam = roam }
end
M.JOBS = {
  percy = job({ "desk", "door", "board" }, "errand", 4, 6, "✉️", "📬", 0.3, 0.25),
  opal = job({ "board", "painting", "desk" }, "errand", 5, 8, "📜", "✨", -0.3, 0.2),
  tuck = job({ "door", "seat" }, "errand", 5, 8, "🔦", "🙂", 0.3, 0.2),
  sprig = job({ "desk", "rail" }, "errand", 5, 8, "📋", "✅", 0.3, 0.15),
  sorrel = job({ "desk", "door", "board" }, "errand", 4, 6, "📦", "📬", 0.3, 0.25),
  kip = job({ "door" }, "errand", 6, 10, "🎩", "👋", 0.35, 0.15),
  pip = job({ "desk", "board" }, "errand", 5, 8, "📮", "😊", -0.3, 0.15),
  bram = job({ "door", "desk", "seat" }, "errand", 4, 7, "🧳", "🎩", 0.3, 0.25),
  moss = job({ "water", "painting", "seat" }, "errand", 10, 16, "✏️", "🎨", 0.5, 0.15),
  bun = job({ "door", "desk" }, "errand", 4, 7, "🧳", "📦", -0.3, 0.25),
  button = job({ "door", "board" }, "errand", 4, 6, "👉", "😊", -0.3, 0.2),
}

-- The place kinds each room builds; a resident takes a room only when one of its job kinds is here.
M.ROOM_KINDS = {
  hall = { "painting", "plinth", "desk", "board", "door", "end", "seat" },
  atelier = { "rail", "painting", "door", "end" },
  pond = { "water", "desk", "board", "door", "end" },
}

function M.has(list, value)
  for _, v in ipairs(list) do if v == value then return true end end
  return false
end

-- Places by x, stable as Array.prototype.toSorted is.
function M.sorted_by_x(list)
  local idx = {}
  for i, p in ipairs(list) do idx[i] = { p = p, i = i } end
  table.sort(idx, function(a, b) if a.p.x ~= b.p.x then return a.p.x < b.p.x end return a.i < b.i end)
  local out = {}
  for i, e in ipairs(idx) do out[i] = e.p end
  return out
end

-- Every emote a job can show, plus the greeting wave, for the emote art.
function M.emotes()
  local seen, out = {}, {}
  local function add(e) if not seen[e] then seen[e] = true; out[#out + 1] = e end end
  for _, c in ipairs(M.CAST) do add(M.JOBS[c.id].emote); add(M.JOBS[c.id].meet) end
  add("👋")
  return out
end

return M
