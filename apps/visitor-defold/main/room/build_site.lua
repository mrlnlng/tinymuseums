-- The furniture stays at its final coordinates. Only the work screen, lift and Juno move.
local Cast = require "lua.npc_cast"
local Room = require "lua.room"
local M = {}

local ID = "button"
local HEIGHT = 0.68
local GROUND = -0.48
local PLATFORM_FLOOR = 0.17
local BOARD_TIME, PAUSE = 0.28, 0.20
local WHEEL_RADIUS = 0.083
local STAND_ASIDE = 0.33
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

function M.opacity(progress)
  return 0.25 + 0.75 * ease(progress)
end

function M.batch_progress(batch, job)
  local active = job and job.frame and not job.revealed and job.seconds * job.frame.progress or 0
  return clamp((batch.worked + active) / math.max(batch.seconds, 0.01), 0, 1)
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
  local lift_time = lift and 0.46 + height * 0.27 or 0
  local setup = lift and BOARD_TIME + lift_time or 0.55
  local clear = lift and lift_time + BOARD_TIME or 0.58
  return {
    item_x = item.x, item_y = item.y, item_top = item.y + item.h / 2,
    ground = ground, site = site, entrance = entrance, direction = direction,
    lift = lift, height = height, screen = screen, walk = walk, setup = setup,
    work_start = walk + setup, seconds = seconds, reveal = walk + setup + seconds,
    lift_time = lift_time, clear = clear, total = walk * 2 + setup + clear + seconds + PAUSE,
  }
end

-- Rolling keeps a steady middle speed and eases in and out without a hard stop.
local function roll(t)
  local edge = 0.16
  t = clamp(t, 0, 1)
  if t < edge then return t * t / (2 * edge * (1 - edge)) end
  if t > 1 - edge then return 1 - (1 - t) ^ 2 / (2 * edge * (1 - edge)) end
  return (t - edge / 2) / (1 - edge)
end

function M.frame(plan, elapsed, still)
  local t = math.max(0, elapsed)
  local arrive = t < plan.walk
  local clear = t >= plan.reveal
  local depart = plan.reveal + plan.clear + PAUSE
  local leave = t >= depart
  local up = ease((t - plan.walk) / plan.setup)
  local down = ease((t - plan.reveal) / plan.clear)
  local open = arrive and 0 or (clear and 1 - down or up)
  local x = plan.site
  if arrive then
    x = plan.entrance + (plan.site - plan.entrance) * roll(t / plan.walk)
  elseif leave then
    local distance = roll((t - depart) / plan.walk)
    x = plan.site + (plan.entrance - plan.site) * distance
  end
  local stage = arrive and "arrive" or (clear and (leave and "leave" or "reveal")
    or (t < plan.work_start and "setup" or "work"))
  local cart = plan.lift and (not still or not clear)
  local walking = (arrive or leave) and not still
  local facing = leave and -plan.direction or plan.direction
  local worker_x, elevation, boarded = x, 0, 0
  if cart then
    if clear then
      elevation = plan.height * (1 - ease((t - plan.reveal) / plan.lift_time))
      boarded = 1 - ease((t - plan.reveal - plan.lift_time) / BOARD_TIME)
      if boarded < 1 then
        facing = -plan.direction
        walking = walking or boarded > 0
      end
    else
      boarded = ease((t - plan.walk) / BOARD_TIME)
      elevation = plan.height * ease((t - plan.walk - BOARD_TIME) / plan.lift_time)
      walking = walking or (boarded > 0 and boarded < 1)
    end
    worker_x = x - plan.direction * STAND_ASIDE * (1 - boarded)
  end
  if still then
    x, worker_x, elevation = plan.site, plan.site, plan.height
    open, boarded, walking = clear and 0 or 1, cart and 1 or 0, false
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
    floor_y = plan.ground + PLATFORM_FLOOR * boarded + elevation,
    sheet = walking and "walk" or "idle", hide_shadow = boarded > 0.25,
    cel = still and 0 or (walking and math.floor(t * WALK_FPS) % Cast.FRAME.count or Cast.idle_cel(t * 1000)),
  }
  return {
    phase = stage, revealed = clear, done = t >= plan.total,
    progress = progress, opacity = M.opacity(progress),
    remaining = math.ceil(math.max(0, plan.reveal - t - 1e-6)),
    worker = worker, cart = cart, x = x, elevation = elevation, open = open,
    wheel = still and 0 or -(x - plan.entrance) / WHEEL_RADIUS,
    rustle = not still and stage == "work" and math.sin(progress * math.pi * 4) * math.sin(progress * math.pi) * 0.009 or 0,
  }
end

-- The linen, wood carving and brass details are cut from the room's canvases, Reading Nook
-- table and museum stanchions. The same work kit is reused across furniture.
function M.parts(plan, frame)
  local z = Room.NPC_LAYERS.body
  local parts = {}
  local function add(image, x, y, w, h, front, angle, alpha)
    parts[#parts + 1] = { image = image, x = x, y = y, w = w, h = h,
      z = z + (front and 0.008 or -0.004), angle = angle, alpha = alpha }
  end
  if frame.cart then
    local base = plan.ground + PLATFORM_FLOOR
    if frame.elevation > 0.012 then
      local segment = frame.elevation / 3
      for i = 1, 3 do
        local w = 0.40 - (i - 1) * 0.075
        add("build-lift-mast", frame.x, base + segment * (i - 0.5), w, segment + 0.025, false)
        if segment > 0.095 then add("build-lift-collar", frame.x, base + segment * i, w, 0.061, false) end
      end
    end
    for _, sign in ipairs({ -1, 1 }) do
      add("build-lift-wheel", frame.x + sign * 0.27, plan.ground + WHEEL_RADIUS, WHEEL_RADIUS * 2,
        WHEEL_RADIUS * 2, false, frame.wheel)
    end
    add("build-lift-base", frame.x, plan.ground + 0.175, 0.87, 0.15, true)
    add("build-lift-basket", frame.x, base + frame.elevation + 0.16, 0.77, 0.34, true)
  elseif not plan.lift and frame.open > 0.015 then
    local anchor = plan.site + plan.direction * plan.screen / 2
    local width = plan.screen / #PANELS
    local at = anchor
    local alpha = ease(frame.open / 0.10)
    for i, image in ipairs(PANELS) do
      local f = ease((frame.open - (i - 1) * 0.085) / (1 - (i - 1) * 0.085))
      local panel = width * (0.13 + 0.87 * f)
      local next_edge = at - plan.direction * panel
      local hem = i == 2 and frame.rustle or 0
      add(image, (at + next_edge) / 2, plan.ground + 0.225 + hem / 2, panel + 0.018, 0.42 - hem, true, nil, alpha)
      at = next_edge
    end
    add("build-screen-post", anchor, plan.ground + 0.255, 0.115, 0.53, true, nil, alpha)
    add("build-screen-post", at, plan.ground + 0.255, 0.115, 0.53, true, nil, alpha)
  end
  return parts
end

return M
