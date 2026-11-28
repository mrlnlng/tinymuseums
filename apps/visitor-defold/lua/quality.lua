-- Ports apps/web/src/features/hall/scene/quality.ts: the pixel-ratio governor that lowers the canvas
-- resolution when frames run slow. Drawing cost goes with the square of the ratio.
local M = {}

local PIXEL_RATIO_STEPS = { 3, 2.5, 2, 1.5, 1.25, 1 }
local WINDOW_FRAMES = 60
local SLOW_RATIO = 1.3
local MIN_SLOW_FRAME_MS = 22
local IGNORE_FRAME_MS = 100
-- Longer than this is a pause (a hidden tab, a stall, a resume), never a slow frame.
local PAUSE_MS = 400
-- Frames this slow are well past a 30fps cap, so most of a short run of them is overload by any measure.
local OVERLOAD_MS = 50
local OVERLOAD_FRAMES = 12
local OVERLOAD_SHARE = 0.75
-- The frame time an overloaded device is stepped down towards.
local TARGET_MS = 33.4
-- Frames passed over after a pause or reset, while the page catches up.
local SETTLE_FRAMES = 3

-- The ratios to try, from the device's own (at most 3) down to 1.
function M.steps(device_ratio)
  local top = math.min(PIXEL_RATIO_STEPS[1], device_ratio > 0 and device_ratio or 1)
  local steps = { top }
  for _, r in ipairs(PIXEL_RATIO_STEPS) do if r < top then steps[#steps + 1] = r end end
  return steps
end

local function sorted(xs)
  local s = {}
  for i, x in ipairs(xs) do s[i] = x end
  table.sort(s)
  return s
end

-- set_ratio(ratio) is called with the first step now and again on every change.
function M.governor(set_ratio, device_ratio)
  local steps = M.steps(device_ratio)
  local step = 1
  set_ratio(steps[1])
  local display_ms = math.huge
  local window, overload, pass_over = {}, {}, 0
  local g = {}

  function g.ratio() return steps[step] end

  -- Forget the frames so far: after a resize, a hidden tab or a deliberate pause.
  function g.reset()
    window, overload, pass_over = {}, {}, SETTLE_FRAMES
  end

  local function step_to(nxt)
    step = math.min(#steps, nxt)
    set_ratio(steps[step])
    g.reset()
  end

  function g.sample(frame_ms, settled)
    if frame_ms <= 0 then return end
    if frame_ms > PAUSE_MS or not settled then return g.reset() end
    if pass_over > 0 then pass_over = pass_over - 1 return end
    if step == #steps then return end

    overload[#overload + 1] = frame_ms
    if #overload >= OVERLOAD_FRAMES then
      local slow = 0
      for _, ms in ipairs(overload) do if ms > OVERLOAD_MS then slow = slow + 1 end end
      local typical = sorted(overload)[math.floor(#overload / 2) + 1]
      overload = {}
      if slow >= OVERLOAD_FRAMES * OVERLOAD_SHARE then
        local fits = steps[step] * math.sqrt(TARGET_MS / typical)
        local nxt
        for i = step + 1, #steps do if steps[i] <= fits then nxt = i break end end
        return step_to(nxt and math.max(step + 1, nxt) or #steps)
      end
    end

    if frame_ms > IGNORE_FRAME_MS then return end
    window[#window + 1] = frame_ms
    if #window < WINDOW_FRAMES then return end
    local s = sorted(window)
    display_ms = math.min(display_ms, s[math.floor(#s * 0.1) + 1])
    local sum = 0
    for _, ms in ipairs(window) do sum = sum + ms end
    window = {}
    if sum / WINDOW_FRAMES > math.max(display_ms * SLOW_RATIO, MIN_SLOW_FRAME_MS) then step_to(step + 1) end
  end

  return g
end

return M
