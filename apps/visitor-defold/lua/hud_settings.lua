-- The settings panel's geometry, measured from SettingsMenu.tsx + SoundToggle.tsx at 390x844
-- (getBoundingClientRect, tools/measure-sheets.mjs). main/gui/hud.gui_script draws it; no Defold calls.
local M = {}

M.PANEL_W, M.PANEL_H = 250, 347
M.HEAD, M.ROW_H = 36, 48
-- Row tops inside the panel: Account, Bug Report, Entrance, Walk alone, the Audio row after its divider,
-- then Volume.
M.ROW = { account = 36, bug = 84, entrance = 132, walk = 180, audio = 241, volume = 289 }
-- The divider above the Audio row (.settings-audio border-top), and the range input: 147 px wide from
-- x 78, its centre 20 px under the volume row's top; Chrome draws an 8 px track and a 15 px thumb.
M.DIVIDER = 234
M.VOLUME_H, M.VOLUME_MID, M.TRACK_X, M.TRACK_W, M.KNOB = 46, 20, 78, 147, 15

-- The panel hangs 12 px from the screen's right edge and 10.5 px under the 47 px gear (at 8.5 px).
function M.panel_left(screen_w) return screen_w - 12 - M.PANEL_W end
function M.panel_top() return 66 end

-- The thumb's centre travels the track inset by its radius, as a native range input's does.
function M.knob_x(panel_left, volume) return panel_left + M.TRACK_X + M.KNOB / 2 + (M.TRACK_W - M.KNOB) * volume end

-- The volume under a pointer at x, in whole percent (the input's step of 1).
function M.volume_at(x, panel_left)
  local v = (x - M.knob_x(panel_left, 0)) / (M.TRACK_W - M.KNOB)
  return math.floor(math.min(1, math.max(0, v)) * 100 + 0.5) / 100
end

return M
