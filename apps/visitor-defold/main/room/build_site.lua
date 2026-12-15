-- The furniture stays at its final coordinates. Only the work screen, lift and Juno move.
local Cast = require "lua.npc_cast"
local Room = require "lua.room"
local M = {}

local ID = "button"
local HEIGHT = 0.68
local GROUND = -0.48
local PLATFORM_FLOOR = 0.12
local WALK_FPS = 11
local WALK_SPEED = Cast.member(ID).stride * WALK_FPS / Cast.FRAME.count
local PANELS = { "build-screen-side", "build-screen-middle", "build-screen-side" }

local function clamp(x, lo, hi)
  return math.max(lo, math.min(hi, x))
end

local function ease(value)
  local t = clamp(value, 0, 1)
  return t * t * (3 - 2 * t)
end

function M.plan(item, room_width, seconds)
  local zone = item.placement.zone
  local bottom = item.y - item.h / 2
  local ground = zone == "floor" and clamp(bottom, -0.9, -0.18) or GROUND
  local reach = zone == "ceiling" and item.y + item.h / 2 or item.y
  local raised = clamp(reach - 0.50 - PLATFORM_FLOOR, ground, Room.CEILING - HEIGHT - PLATFORM_FLOOR - 0.10)
  local lift = zone == "wall" or zone == "ceiling" or (zone == "top" and raised - ground > 0.35)
  local screen = clamp(item.w + 0.34, 0.92, 1.60)
  local edge = lift and 0.44 or screen / 2
  local site = clamp(item.x, edge, room_width - edge)
  local direction = site > room_width / 2 and -1 or 1
  local entrance = site - direction * 1.35
  entrance = clamp(entrance, 0.30, room_width - 0.30)
  if math.abs(site - entrance) < 0.70 then
    direction = -direction
    entrance = clamp(site - direction * 1.35, 0.30, room_width - 0.30)
  end
  -- Time footsteps by distance so Juno's painted stride and the floor agree.
  local walk = math.max(0.20, math.abs(site - entrance) / WALK_SPEED)
  local height = lift and math.max(0.16, raised - ground) or 0
  local setup = lift and 0.43 + height * 0.25 or 0.30
  return {
    item_x = item.x, item_y = item.y, item_top = item.y + item.h / 2,
    ground = ground, site = site, entrance = entrance, direction = direction,
    lift = lift, height = height, screen = screen, walk = walk, setup = setup,
    work_start = walk + setup, seconds = seconds, reveal = walk + setup + seconds,
    clear = setup, total = walk * 2 + setup * 2 + seconds + 0.22,
  }
end

function M.frame(plan, elapsed, still)
  local t = math.max(0, elapsed)
  local arrive = t < plan.walk
  local clear = t >= plan.reveal
  local leave = t >= plan.reveal + plan.clear + 0.22
  local up = ease((t - plan.walk) / plan.setup)
  local down = ease((t - plan.reveal) / plan.clear)
  local open = arrive and 0 or (clear and 1 - down or up)
  local x = plan.site
  if arrive then
    x = plan.entrance + (plan.site - plan.entrance) * clamp(t / plan.walk, 0, 1)
  elseif leave then
    local distance = clamp((t - plan.reveal - plan.clear - 0.22) / plan.walk, 0, 1)
    x = plan.site + (plan.entrance - plan.site) * distance
  end
  local stage = arrive and "arrive" or (clear and (leave and "leave" or "reveal")
    or (t < plan.work_start and "setup" or "work"))
  local elevation = plan.height * open
  if still then
    x, elevation = plan.site, plan.height
    open = clear and 0 or 1
  end
  local cart = plan.lift and (not still or not clear)
  local walking = (arrive or leave) and not still
  local riding = cart and not walking
  local facing = leave and -plan.direction or plan.direction
  local worker_x = x
  if cart and walking then
    local moving = arrive and (plan.walk - t) or (t - plan.reveal - plan.clear - 0.22)
    worker_x = x - facing * 0.40 * ease(moving / 0.38)
  end
  local progress = clamp((t - plan.work_start) / plan.seconds, 0, 1)
  if stage == "work" and not cart and not still then
    local look = ease((progress - 0.25) / 0.14)
    local back = ease((progress - 0.60) / 0.14)
    worker_x = x + plan.direction * 0.17 * (look - back)
    walking = (look > 0 and look < 1) or (back > 0 and back < 1)
    if back > 0 then facing = -facing end
  end
  local worker = {
    id = ID, builder = true, x = worker_x, facing = facing,
    floor_y = plan.ground + (riding and (PLATFORM_FLOOR + elevation) or 0),
    sheet = walking and "walk" or "idle", hide_shadow = riding,
    cel = still and 0 or (walking and math.floor(t * WALK_FPS) % Cast.FRAME.count or Cast.idle_cel(t * 1000)),
  }
  return {
    phase = stage, revealed = clear, done = t >= plan.total,
    progress = progress,
    remaining = math.ceil(math.max(0, plan.reveal - t - 1e-6)),
    worker = worker, cart = cart, x = x, elevation = elevation, open = open,
  }
end

-- Mesh-free site pieces, drawn above the room and around the existing NPC layer.
function M.parts(plan, frame)
  local z = Room.NPC_LAYERS.body
  local parts = {}
  local function add(image, x, y, w, h, front)
    parts[#parts + 1] = { image = image, x = x, y = y, w = w, h = h,
      z = z + (front and 0.008 or -0.004) }
  end
  if frame.cart then
    local base = plan.ground + 0.20
    if frame.elevation > 0.012 then
      local segment = frame.elevation / 3
      for i = 1, 3 do
        add("build-lift-mast", frame.x, base + segment * (i - 0.5), 0.49 - (i - 1) * 0.09, segment + 0.035, false)
      end
    end
    add("build-lift-base", frame.x, plan.ground + 0.085, 0.86, 0.20, true)
    add("build-lift-basket", frame.x, base + frame.elevation + 0.145, 0.75, 0.34, true)
  elseif not plan.lift and frame.open > 0.015 then
    local width = plan.screen * frame.open / #PANELS
    local edge = plan.site + plan.screen / 2
    for i, image in ipairs(PANELS) do
      add(image, edge - (#PANELS - i + 0.5) * width, plan.ground + 0.22, width + 0.003, 0.44, true)
    end
  end
  return parts
end

return M
