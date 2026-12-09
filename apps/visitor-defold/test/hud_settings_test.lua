-- lua/hud_settings.lua: the settings panel's boxes and slider, against the web's getBoundingClientRect
-- at 390x844 (tools/measure-sheets.mjs settings).
local H = require "lua.hud_settings"

local function box(actual, x, y, w, h)
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do
    ok(math.abs(actual[k] - v) < 0.6, ("%s %s ~= %s"):format(k, actual[k], v))
  end
end

test("hud settings: the panel and its rows land where the web puts them", function()
  local panel = { x = H.panel_left(390), y = H.panel_top(), w = H.PANEL_W, h = H.PANEL_H }
  box(panel, 128, 66, 250, 443)
  box({ x = 128 + 13, y = 66 + H.ROW.account, w = 224, h = H.ROW_H }, 141, 102, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.bug, w = 224, h = H.ROW_H }, 141, 150, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.entrance, w = 224, h = H.ROW_H }, 141, 198, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.walk, w = 224, h = H.ROW_H }, 141, 246, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.mute, w = 224, h = H.ROW_H }, 141, 294, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.people, w = 224, h = H.ROW_H }, 141, 342, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.audio, w = 224, h = H.ROW_H }, 141, 403, 224, 48)
  box({ x = 128 + 13, y = 66 + H.ROW.volume, w = 224, h = H.VOLUME_H }, 141, 451, 224, 46)
  eq(H.DIVIDER, 330)
end)

test("hud settings: the Mute someone list rows sit in the sub-panel's content box", function()
  eq(H.SUB_TOP, 46)
  eq(H.SUB_ROW_H, 44)
  eq(H.people_row(1), 46)
  eq(H.people_row(2), 90)
  eq(H.people_row(3), 134)
  -- The first row is under the 36 px head, and eight names still end inside the 443 px panel.
  ok(H.SUB_TOP > H.HEAD)
  ok(H.people_row(8) + H.SUB_ROW_H <= H.PANEL_H, "eight visitors fit")
end)

test("hud settings: the volume slider fills the web's track and clamps", function()
  local left = H.panel_left(390)
  eq(H.TRACK_X + left, 206)
  eq(H.TRACK_X + left + H.TRACK_W, 353)
  -- The web's thumb at the default 32%: centre x 255.7 (screenshot 755..780 at DPR 3), y 327.
  ok(math.abs(H.knob_x(left, 0.32) - 255.7) < 0.5, "knob " .. H.knob_x(left, 0.32))
  eq(H.knob_x(left, 0), 213.5)
  eq(H.knob_x(left, 1), 345.5)
  eq(66 + H.ROW.volume + H.VOLUME_MID, 471)
  eq(H.volume_at(213.5, left), 0)
  eq(H.volume_at(345.5, left), 1)
  eq(H.volume_at(279.5, left), 0.5)
  eq(H.volume_at(H.knob_x(left, 0.32) + 0.4, left), 0.32)
  eq(H.volume_at(left, left), 0)
  eq(H.volume_at(left + 999, left), 1)
end)
