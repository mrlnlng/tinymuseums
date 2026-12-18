-- lua/castbar.lua's native side: the installed app's copy of the page's big cast button.
-- The GUI (main/pond/fishing.gui_script, layout_native_cast) draws from these numbers; the touch queue
-- runs through the same consumer as the page's parsed reply.
local C = require "lua.castbar"
local P = require "lua.pondthumb"

-- A Screen.ui_live() shape (layout px, y down) as the installed app sees it: native scale 2 of a
-- 1024x576 desktop stage, with the notched phone's safe inset halved into that space.
local function screen(o)
  o = o or {}
  local w, h = o.w or 512, o.h or 288
  return {
    css_w = w, css_h = h, visible_w = w, visible_h = h,
    safe = o.safe or { top = 0, right = 34, bottom = 12, left = 0 },
  }
end

test("castbar native: shows only with the state that shows #tm-cast", function()
  local S = screen()
  ok(C.native_shown(C.action({ phase = "idle" }), S), "the ready button is on")
  ok(C.native_shown(C.action({ phase = "charging", power = 0.7 }), S), "the gauge is on")
  ok(C.native_shown(C.action({ phase = "reeling", holding = true }), S), "reel is on")
  ok(C.native_shown(C.action({ phase = "idle", reveal = {} }), S), "the reveal's CAUGHT button is on")
  ok(not C.native_shown(C.action({ phase = "idle", picker_open = true }), S), "the wager picker hides it")
  ok(not C.native_shown(C.action({ phase = "idle", found = true }), S), "a keepsake card hides it")
  ok(not C.native_shown(nil, S), "no state, no button")
  -- The page also refuses a button that does not fit the usable height; so does the native copy.
  ok(not C.native_shown(C.action({ phase = "idle" }), screen({ w = 150, h = 80,
    safe = { top = 0, right = 10, bottom = 8, left = 0 } })), "a too-short window hides it")
end)

test("castbar native: bottom-right inside the safe area and above the toolbar", function()
  local S = screen()
  local box = C.native_box(S)
  near(box.w, C.native_size(S), 1e-9, "square button")
  near(box.h, box.w, 1e-9, "square button")
  -- castSize() is 2 x the 108 px ring at the page's shrink (288 / 600 here).
  near(box.w, 2 * P.RING * 288 / 600 * 0.6, 1e-9, "60% of the page's castSize")
  near(box.w, 0.36 * 0.6 * S.css_h, 1e-9, "60% of the page's 36% of height")
  near(C.NATIVE_BUTTON_SCALE, 0.6, 1e-9, "the device-feedback shrink")
  near(box.x + box.w, S.css_w - S.safe.right - C.NATIVE_MARGIN, 1e-9, "right edge inside the safe area")
  near(box.y + box.h, S.css_h - S.safe.bottom - C.NATIVE_TOOLBAR - C.NATIVE_MARGIN, 1e-9,
    "bottom edge inside the safe area and above the bar")
  ok(box.x >= 0 and box.y >= 0, "the whole button is on screen")
  ok(box.y + box.h <= S.css_h - S.safe.bottom - C.NATIVE_TOOLBAR, "clear of the toolbar")
  -- A measured bar height moves the button up/down, not the margins.
  local higher = C.native_box(S, 40)
  near(higher.y - box.y, C.NATIVE_TOOLBAR - 40, 1e-9, "the toolbar height is the only variable")
end)

test("castbar native: command labels and icons come from the action state", function()
  local S = screen()
  local box = C.native_box(S)
  local charge = C.action({ phase = "charging", power = 0.7 })
  local p = C.native_parts(charge, box)
  eq(p.label.text, "AIM")
  eq(p.sub, nil)
  eq(p.label.px, 16 * p.u, "a short label is the page's 16 px")
  near(p.label.x, p.cx, 1e-9, "centred on the disc")
  ok(p.icon == nil, "charging has no icon")

  -- A long word shrinks to the page's 13 px, and an icon pushes the words down.
  local caught = C.native_parts(C.action({ phase = "idle", reveal = {} }), box)
  eq(caught.label.text, "CAUGHT")
  eq(caught.label.px, 13 * caught.u, "a word over five letters is 13 px")
  local bite = C.native_parts(C.action({ phase = "bite" }), box)
  eq(bite.label.text, "TAP!")
  eq(bite.icon.image, "icon-hook", "TAP! shows the fishing pack hook")
  eq(C.skin(bite.label.text, false), "btn_round_yellow")
  local idle = C.native_parts(C.action({ phase = "idle" }), box)
  ok(idle.label.y > p.label.y, "an icon pushes CAST's word down")
  ok(idle.icon ~= nil and idle.icon.image == "icon-rod", "the rod icon over CAST")
  near(idle.icon.w, 24 * idle.u, 1e-9, "the canvas's 24 px icon")
end)

test("castbar native: a press/release pair is the page reply, parsed the same", function()
  local q = C.queue_new()
  C.queue_down(q, 1000)
  C.queue_up(q, 1700)
  local reply = C.queue_reply(q)
  eq(reply, "1 1 1 1000 1700", "the native queue's reply has the page's shape")
  local on, dseq, useq, down, up = C.parse_reply(reply)
  eq(on, true)
  eq(dseq, 1); eq(useq, 1); eq(down, 1000); eq(up, 1700)

  local page = { C.parse_reply("1 1 1 1000 1700") }
  local native_ev = C.events(dseq, useq, down, up, 0, 0)
  local page_ev = C.events(page[2], page[3], page[4], page[5], 0, 0)
  eq(native_ev.held, page_ev.held, "the same hold decision")
  ok(native_ev.held, "1700 - 1000 ms is a hold")
  eq(#native_ev.events, #page_ev.events, "the same number of events")
  for i = 1, #native_ev.events do eq(native_ev.events[i], page_ev.events[i], "same event order") end
  eq(native_ev.events[1], "down"); eq(native_ev.events[2], "up")
end)

test("castbar native: a quick tap is a tap, and the 200 ms edge is the page's", function()
  local function pair(at, up_at)
    local q = C.queue_new()
    C.queue_down(q, at); C.queue_up(q, up_at)
    local on, ds, us, d, u = C.parse_reply(C.queue_reply(q))
    ok(on)
    return C.events(ds, us, d, u, 0, 0)
  end
  ok(not pair(1000, 1199).held, "199 ms is a tap")
  ok(not pair(1000, 1100).held, "100 ms is a tap")
  ok(pair(1000, 1200).held, "200 ms is the hold edge")
  eq(#pair(1000, 1100).events, 2, "a tap still delivers both edges")
  eq(pair(1000, 1100).events[1], "down")
  eq(pair(1000, 1100).events[2], "up")
  -- A press and a release from the previous press can land between two frames; the older up comes first.
  local both = C.events(2, 3, 2000, 1500, 0, 0)
  eq(both.events[1], "up"); eq(both.events[2], "down")
  ok(not both.held, "an up stamped before the down is not this press's hold")
end)

test("castbar native: a queue event is consumed once", function()
  local first = C.events(1, 0, 1000, 0, 0, 0)
  eq(first.down_new, true); eq(first.up_new, false)
  eq(#first.events, 1); eq(first.events[1], "down")
  local again = C.events(1, 0, 1000, 0, first.down_seq, first.up_seq)
  eq(again.down_new, false); eq(#again.events, 0, "the same down is not pressed twice")
  local released = C.events(1, 1, 1000, 1100, first.down_seq, first.up_seq)
  eq(released.up_new, true); eq(#released.events, 1); eq(released.events[1], "up")
  -- The page's ownership bit is read before events; a closed native queue reports off.
  eq(C.parse_reply(C.queue_reply(C.queue_new(), false)), false, "a closed native queue is not on")
end)

test("castbar native: a press ON the button hits; one beside it does not", function()
  local S = screen()
  S.left, S.top, S.css = -20, 400, 2 -- GUI units: x from the left edge, y up from the bottom
  local box = C.native_box(S)
  local function gui_pt(x, y) return S.left + x * S.css, S.top - y * S.css end
  local cx, cy = box.x + box.w / 2, box.y + box.h / 2
  ok(C.native_hit_test(S, box, gui_pt(cx, cy)), "the centre is on the button")
  ok(C.native_hit_test(S, box, gui_pt(box.x + 1, box.y + 1)), "its top-left corner")
  ok(C.native_hit_test(S, box, gui_pt(box.x + box.w - 1, box.y + box.h - 1)), "its bottom-right corner")
  ok(not C.native_hit_test(S, box, gui_pt(box.x - 40, cy)), "well left of it is the scene")
  ok(not C.native_hit_test(S, box, gui_pt(cx, box.y - 40)), "well above it is the scene")
  -- y is not inverted: the point mirrored about the screen's middle must miss.
  ok(not C.native_hit_test(S, box, gui_pt(cx, S.css_h - cy)), "a mirrored y misses")
  -- Un-converted layout px used as GUI units (the bug being guarded) would miss the button.
  ok(not C.native_hit_test(S, box, cx, cy), "layout px are not GUI units")
  -- The target is at least 44 layout px and always contains the drawn button.
  local hit = C.native_hit(box)
  ok(hit.w >= 44 and hit.h >= 44, "a finger-sized target")
  ok(hit.x <= box.x and hit.y <= box.y and hit.x + hit.w >= box.x + box.w and hit.y + hit.h >= box.y + box.h,
    "the target contains the drawn button")
  near(hit.x + hit.w / 2, cx, 1e-9, "centred"); near(hit.y + hit.h / 2, cy, 1e-9, "centred")
  ok(not C.native_hit_test(S, nil, 0, 0), "no button, no hit")
end)

-- --- finger tracking ---------------------------------------------------------------------------------
local function on_button(x, y) return x >= 400 and x <= 460 and y >= 200 and y <= 260 end
local function kinds(list)
  local k = {}
  for _, e in ipairs(list) do k[#k + 1] = e[1] .. (e.why and (":" .. e.why) or "") end
  return table.concat(k, ",")
end

test("castbar finger: press on the button, move off, release = one down, one up", function()
  local st, log = {}, {}
  local function feed(touches, now)
    local r = C.finger_track(st, touches, on_button, now)
    for _, e in ipairs(r) do log[#log + 1] = e end
    return r
  end
  local r = feed({ { id = 7, pressed = true, x = 430, y = 230 } }, 1000)
  ok(r.claimed, "the press on the button is claimed")
  eq(kinds(log), "down")
  feed({ { id = 7, x = 300, y = 100 } }, 1200)   -- dragged well off the button
  feed({ { id = 7, x = 10, y = 10 } }, 1400)
  eq(kinds(log), "down", "moving off the button does not end the hold")
  feed({ { id = 7, released = true, x = 10, y = 10 } }, 1700)
  eq(kinds(log), "down,up:release")
  eq(log[2].held_ms, 700, "held time is reported")
  feed({}, 1800)
  eq(#log, 2, "nothing more after the release")
end)

test("castbar finger: a second finger elsewhere does not end or restart it", function()
  local st, log = {}, {}
  local function feed(touches, now)
    local r = C.finger_track(st, touches, on_button, now)
    for _, e in ipairs(r) do log[#log + 1] = e end
    return r
  end
  feed({ { id = 1, pressed = true, x = 420, y = 220 } }, 0)
  local r = feed({ { id = 1, x = 420, y = 220 }, { id = 2, pressed = true, x = 50, y = 50 } }, 100)
  ok(not r.claimed, "a finger off the button is not claimed")
  feed({ { id = 1, x = 420, y = 220 }, { id = 2, released = true, x = 50, y = 50 } }, 200)
  eq(kinds(log), "down", "the other finger lifting leaves the hold")
  -- A second finger landing ON the button while held is not a second press.
  r = feed({ { id = 1, x = 420, y = 220 }, { id = 3, pressed = true, x = 440, y = 240 } }, 300)
  ok(not r.claimed and #r == 0, "a held button ignores another finger on it")
  feed({ { id = 1, released = true, x = 420, y = 220 }, { id = 3, x = 440, y = 240 } }, 400)
  eq(kinds(log), "down,up:release")
end)

test("castbar finger: an emptied list cancels, blur ends once, a press off the button is ignored", function()
  local st = {}
  local r = C.finger_track(st, { { id = 4, pressed = true, x = 5, y = 5 } }, on_button, 0)
  ok(not r.claimed and #r == 0 and st.id == nil, "a press off the button starts nothing")
  C.finger_track(st, { { id = 4, pressed = true, x = 430, y = 230 } }, on_button, 10)
  r = C.finger_track(st, {}, on_button, 60)
  eq(kinds(r), "up:cancel"); eq(r[1].held_ms, 50)
  eq(st.id, nil)
  C.finger_track(st, { { id = 5, pressed = true, x = 430, y = 230 } }, on_button, 100)
  local e = C.finger_end(st, "blur", 160)
  eq(e.why, "blur"); eq(e.held_ms, 60)
  eq(C.finger_end(st, "blur", 200), nil, "ending twice gives one up")
  -- A single-touch fallback hold survives an empty multi-touch list.
  st.id, st.at = "primary", 0
  eq(#C.finger_track(st, {}, on_button, 10), 0, "the fallback hold waits for its own release")
end)

test("castbar native: the balance panel and thumb hit area stay separate", function()
  for _, dim in ipairs({ { 512, 288 }, { 600, 270 }, { 660, 300 }, { 844, 390 }, { 320, 680 } }) do
    local w, h = dim[1], dim[2]
    local safe = { top = 0, right = 34, bottom = 12, left = 24 }
    local s = screen({ w = w, h = h, safe = safe })
    local dock = P.layout(w, h, { safe = safe, owns_net = true })
    local hit = C.native_hit(C.native_box(s))
    local r = P.balance_box(w, safe, dock, true, hit)
    ok(r.x >= safe.left and r.x + r.w <= w - safe.right, "meter inside the safe width")
    ok(r.y + r.h < hit.y or r.x + r.w < hit.x, "meter clear of the thumb target")
    ok(hit.w >= 44 and hit.h >= 44, "finger-sized touch target")
  end
end)
