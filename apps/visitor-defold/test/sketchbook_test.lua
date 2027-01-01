local Book = require "lua.sketchbook"

-- Within 0.6 px of the boxes tools/measure-web-games.mjs recorded (getBoundingClientRect) at 390x844.
local function box(r, b, name, tol)
  ok(r, (name or "box") .. " missing")
  local v = { x = b[1], y = b[2], w = b[3], h = b[4] }
  for _, k in ipairs({ "x", "y", "w", "h" }) do
    if v[k] and r[k] then
      ok(math.abs(r[k] - v[k]) < (tol or 0.6), ("%s.%s %s ~= %s"):format(name or "box", k, r[k], v[k]))
    end
  end
end

-- A pulsing .button, scaled about its centre by up to 3%: hold the centre and the unscaled height.
local function button(r, b, name)
  box({ x = r.x + r.w / 2, y = r.y + r.h / 2 }, { b[1] + b[3] / 2, b[2] + b[4] / 2 }, name)
  ok(b[4] >= r.h and b[4] <= r.h * 1.035, ("%s.h %s ~= %s"):format(name, r.h, b[4]))
end

test("sketchbook: the game desktop matches the web's boxes", function()
  local L = Book.desktop(390, 844, { 1, 2, 2 })
  box(L.card, { 16, 225.5, 358, 393 }, "card")
  box(L.header, { 30, 247.5, 330, 26 }, "header")
  box(L.close, { 338, 247.5, 22, 26 }, "close")
  box(L.greeting, { 30, 283.5, 330, 17 }, "greeting")
  box(L.hint, { 30, 592.5, 330, 10 }, "hint")
  local apps = { { 30, 310.5, 330, 84 }, { 30, 404.5, 330, 84 }, { 30, 498.5, 330, 84 } }
  local icons = { { 44, 324.5, 56, 56 }, { 44, 418.5, 56, 56 }, { 44, 512.5, 56, 56 } }
  local names = { { 112, 330.9, 234, 14 }, { 112, 420.9, 234, 14 }, { 112, 514.9, 234, 14 } }
  local blurbs = { { 112, 357.8, 234, 16.3 }, { 112, 439.6, 234, 32.5 }, { 112, 533.6, 234, 32.5 } }
  for i = 1, 3 do
    local a = L.apps_list[i]
    box(a.box, apps[i], "app" .. i); box(a.icon, icons[i], "icon" .. i)
    box(a.name, names[i], "name" .. i); box(a.blurb, blurbs[i], "blurb" .. i)
  end
end)

test("sketchbook: Color Recall's intro matches the web's boxes", function()
  local L = Book.color(390, 844, "intro", { note_lines = 2, buttons = { 95.5 } })
  box(L.card, { 16, 234.3, 358, 375.4 }, "card")
  box(L.header, { 30, 256.3, 330, 40 }, "header")
  box(L.close, { 338, 263.3, 22, 26 }, "close")
  box(L.logo, { 159, 324.3, 72, 72 }, "logo")
  box(L.title, { nil, 404.3, nil, 67 }, "title")
  box(L.note, { 38, 479.3, 314, 30 }, "note")
  box(L.best, { nil, 517.3, nil, 12 }, "best")
  button(L.start, { 146.3, 536.8, 97.4, 45.3 }, "start")
  eq(L.streak, nil)
end)

test("sketchbook: Color Recall's show and pick phases match the web's boxes", function()
  local S = Book.color(390, 844, "show", { streak_w = 67 })
  box(S.card, { 16, 229.9, 358, 384.3 }, "card")
  box(S.streak, { 261, 263.4, 67, 17 }, "streak")
  box(S.panel, { 30, 307.9, 330, 260.3 }, "panel")
  box(S.prompt, { 30, 580.1, 330, 18 }, "prompt")
  local P = Book.color(390, 844, "pick", { streak_w = 67 })
  box(P.card, { 16, 242.5, 358, 359 }, "card")
  box(P.prompt, { 30, 314.5, 330, 14 }, "prompt")
  local sw = { { 30, 338.5, 160, 118.5 }, { 200, 338.5, 160, 118.5 }, { 30, 467, 160, 118.5 }, { 200, 467, 160, 118.5 } }
  for i = 1, 4 do box(P.swatches[i], sw[i], "swatch" .. i) end
end)

test("sketchbook: Color Recall's result matches the web's boxes", function()
  local L = Book.color(390, 844, "over", { streak_w = 97, buttons = { 136.1, 87.5 } })
  box(L.card, { 16, 203.8, 358, 436.4 }, "card")
  box(L.streak, { 231, 237.3, 97, 17 }, "streak")
  local sw = { { 90.1, 275.8, 99.9, 74 }, { 200, 275.8, 99.9, 74 }, { 90.1, 359.8, 99.9, 74 }, { 200, 359.8, 99.9, 74 } }
  for i = 1, 4 do box(L.swatches[i], sw[i], "swatch" .. i) end
  box(L.verdict, { nil, 443.8, nil, 12 }, "verdict")
  box(L.title, { nil, 465.8, nil, 67 }, "title")
  box(L.note, { nil, 542.8, nil, 15 }, "note")
  -- Each pulses at its own width, so the pair is checked as a row centred on the card.
  ok(math.abs((L.buttons[1].x + L.buttons[2].x + L.buttons[2].w) / 2 - 195) < 0.6)
  box(L.buttons[1], { nil, 579.3 + (45.3 - 44.4) / 2, nil, 44.4 }, "button1")
end)

test("sketchbook: Sketch Guess's chooser matches the web's boxes", function()
  local L = Book.sketch(390, 844, "choosing", { note_lines = 2 })
  box(L.card, { 16, 121.6, 358, 600.7 }, "card")
  box(L.header, { 30, 143.6, 330, 26 }, "header")
  box(L.bunny, { 20, 87.6, 70, 83.9 }, "bunny")
  box(L.computer, { 139, 203.6, 112, 110.8 }, "computer")
  box(L.title, { nil, 324.5, nil, 67 }, "title")
  box(L.modes, { 38, 399.5, 314, 29 }, "modes")
  local modes = { { 41, 402.5, 100, 23 }, { 145, 402.5, 100, 23 }, { 249, 402.5, 100, 23 } }
  local levels = { { 38, 482.5, 314, 44 }, { 38, 534.5, 314, 44 }, { 38, 586.5, 314, 44 } }
  for i = 1, 3 do box(L.modes_list[i], modes[i], "mode" .. i); box(L.levels_list[i], levels[i], "level" .. i) end
  box(L.note, { 38, 436.5, 314, 30 }, "note")
  box(L.surprise, { 97, 642.5, 196, 51.9 }, "surprise")
  box(L.dice, { 126.9, 650.5, 34, 35.9 }, "dice")
end)

test("sketchbook: Sketch Guess's round matches the web's boxes", function()
  local G = Book.sketch(390, 844, "guessing", { choice_lines = { 2, 2, 2, 2 }, more_w = 108.7 })
  box(G.card, { 16, 158.2, 358, 527.6 }, "card")
  box(G.bunny, { 20, 124.2, 70, 83.9 }, "bunny")
  box(G.stars, { 202, 185.2, 126, 16 }, "stars")
  box(G.page, { 30, 216.2, 330, 273.3 }, "page")
  box(G.canvas, { 38, 224.2, 314, 257.3 }, "canvas")
  box(G.prompt, { 30, 499.4, 330, 14 }, "prompt")
  box(G.reveal, { 30, 521.4, 330, 28 }, "reveal")
  box(G.worth, { 30, 527.9, 82, 15 }, "worth")
  box(G.more, { 251.3, 521.4, 108.7, 28 }, "more")
  local ch = { { 30, 559.4, 161, 51.2 }, { 199, 559.4, 161, 51.2 }, { 30, 618.6, 161, 51.2 }, { 199, 618.6, 161, 51.2 } }
  for i = 1, 4 do box(G.choices_list[i], ch[i], "choice" .. i) end
  local A = Book.sketch(390, 844, "answered", { choice_lines = { 2, 2, 2, 2 }, next_w = 145.6 })
  box(A.card, { 16, 149, 358, 546 }, "card")
  box(A.prompt, { 30, 490.3, 330, 14 }, "prompt")
  box(A.choices_list[1], { 30, 514.3, 161, 51.2 }, "choice1")
  button(A.next, { 120, 633.9, 149.9, 45.7 }, "next")
end)

test("sketchbook: Sketch Guess's last page matches the web's boxes", function()
  local L = Book.sketch(390, 844, "done", { notes = 1, buttons = { 172.5, 134.8, 185.9 } })
  box(L.card, { 16, 230.9, 358, 382.2 }, "card")
  box(L.title, { nil, 316.9, nil, 67 }, "title")
  box(L.note1, { nil, 391.9, nil, 20 }, "note")
  button(L.buttons[1], { 106.2, 431.3, 177.6, 45.7 }, "button1")
  button(L.buttons[2], { 125.6, 485.6, 138.8, 45.7 }, "button2")
  button(L.buttons[3], { 99.3, 540, 191.4, 45.7 }, "button3")
end)

test("sketchbook: the stage height follows the web's --screen-height", function()
  ok(math.abs(Book.screen_height(390, 844) - 650.7) < 0.1)
  ok(math.abs(Book.screen_height(1280, 720) - 696) < 0.1)
end)

test("sketchbook: the desktop's three games and its leaderboards fit an upright phone and a short window", function()
  eq(Book.desktop_blurb_w(390, 844), 236)
  for _, v in ipairs({ { 366, 820, 1 }, { 390, 844, 1 }, { 651, 366, 2 }, { 844, 390, 2 } }) do -- 651x366: the frame in an 844x390 window
    local W, H = v[1], v[2]
    local L = Book.desktop(W, H, { 1, 2, 2 }, 110)
    ok(L.card.y >= 0 and L.card.x >= 0 and L.card.y + L.card.h <= H and L.card.x + L.card.w <= W, "card " .. W)
    local a = L.apps_list
    eq(a[2].box.y == a[1].box.y, v[3] == 2)
    if v[3] == 2 then near(Book.desktop_blurb_w(W, H), a[1].blurb.w, 0.01) end
    for i, app in ipairs(a) do
      ok(app.box.x >= L.card.x and app.box.x + app.box.w <= L.card.x + L.card.w and app.box.y + app.box.h <= L.top10.y, "app " .. i)
    end
  end
end)
