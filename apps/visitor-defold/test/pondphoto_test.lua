-- lua/pondphoto.lua: the camera's owner rule, the upload key, base64, and the album and camera layouts.
local P = require "lua.pondphoto"

test("pondphoto: the camera is a wallet keepsake", function()
  eq(P.owns({ items = { "hat:blue", "keepsake:camera" } }, "camera"), true)
  eq(P.owns({ items = { "keepsake:mp3-player" } }, "camera"), false)
  eq(P.owns(nil, "camera"), false)
end)

test("pondphoto: upload keys fit the route's rule", function()
  local seen = {}
  for i = 1, 50 do
    local k = P.new_key()
    ok(P.valid_key(k), "valid " .. k)
    ok(not seen[k], "fresh"); seen[k] = true
  end
  eq(P.valid_key("short"), false)
  eq(P.valid_key("has space has space has"), false)
end)

test("pondphoto: base64 decodes every padding and a data URL", function()
  eq(P.base64_decode("aGVsbG8="), "hello")
  eq(P.base64_decode("aGVsbG8hIQ=="), "hello!!")
  eq(P.base64_decode("aGVsbG8hIT8/"), "hello!!??")
  eq(P.base64_decode("data:image/jpeg;base64,/9j/4A=="), "\255\216\255\224")
  ok(P.is_jpeg(P.base64_decode("data:image/jpeg;base64,/9j/4A==")))
  eq(P.base64_decode("abc"), nil)
  eq(P.base64_decode("a*cd"), nil)
  local all = {}
  for i = 0, 255 do all[#all + 1] = string.char(i) end
  local raw = table.concat(all)
  -- Encode with a reference loop, then decode.
  local B = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  local enc = {}
  for i = 1, #raw, 3 do
    local a, b, c = raw:byte(i, i + 2)
    local v = a * 65536 + (b or 0) * 256 + (c or 0)
    local q = { math.floor(v / 262144) % 64, math.floor(v / 4096) % 64, math.floor(v / 64) % 64, v % 64 }
    enc[#enc + 1] = B:sub(q[1] + 1, q[1] + 1) .. B:sub(q[2] + 1, q[2] + 1) .. (b and B:sub(q[3] + 1, q[3] + 1) or "=") .. (c and B:sub(q[4] + 1, q[4] + 1) or "=")
  end
  eq(P.base64_decode(table.concat(enc)), raw)
end)

test("pondphoto: errors and dates", function()
  eq(P.error_text("album_full", 409), P.ERRORS.album_full)
  eq(P.error_text("anything", 429), P.ERRORS.rate_limited)
  eq(P.error_text("unauthorized", 401), P.ERRORS.signed_out)
  eq(P.error_text("weird", 500), "The photo could not be saved just now.")
  eq(P.date_label("2026-11-29T08:00:00.000Z"), "29 Nov")
  eq(P.date_label("nope"), "")
end)

test("pondphoto: a photo's place and upload request", function()
  for _, place in ipairs({ "hall", "atelier", "pond", "personal" }) do eq(P.place(place), place) end
  eq(P.place(nil), "pond")
  eq(P.place(""), nil)
  eq(P.place("landing"), nil)
  eq(P.upload_path(nil), "api/pond/photos")
  eq(P.upload_path("pond"), "api/pond/photos?place=pond")
  eq(P.upload_path("hall"), "api/pond/photos?place=hall")
  local req = P.upload_opts("jpeg", "k-0123456789abcdef", "atelier")
  eq(req.method, "POST"); eq(req.path, "api/pond/photos?place=atelier")
  eq(req.body, "jpeg"); eq(req.content_type, "image/jpeg"); eq(req.key, "k-0123456789abcdef")
end)

test("pondphoto: the upload answer is the saved photo or its error", function()
  local saved = P.upload_result({ outcome = "ok", status = 201, body = "x" }, function() return { photo = { id = "p1" } } end)
  eq(saved.ok, true); eq(saved.photo.id, "p1"); eq(saved.status, 201)
  local full = P.upload_result({ outcome = "failed", status = 409, body = "x" }, function() return { error = "album_full" } end)
  eq(full.ok, false); eq(full.error, "album_full"); eq(full.status, 409)
  local empty = P.upload_result({ outcome = "failed", status = 0, body = "" }, function() return nil end)
  eq(empty.ok, false); eq(empty.error, nil)
end)

test("pondphoto: the album on a phone is one column of 4:3 polaroids", function()
  local a = P.album(390, 844, 2, 0)
  eq(a.card.w, 358); eq(a.body.w, 326)
  eq(#a.cells, 3)
  eq(a.cells[1].x, a.cells[2].x)
  near(a.cells[1].pic.h, 310 * 3 / 4, 1e-9)
  ok(a.cells[2].y > a.cells[1].y + a.cells[1].h)
  local wide = P.album(1200, 800, 5, 0)
  ok(wide.cells[2].y == wide.cells[1].y, "a wide screen puts photos side by side")
  ok(P.album(390, 844, 10, 0).max_scroll > 0)
  local few = P.album(390, 844, 0, 0)
  ok(few.card.h < 844 - 32 and math.abs(few.card.y + few.card.h / 2 - 422) < 1e-9, "a short album is a centred card")
  eq(P.album(390, 844, 10, 0).card.h, 844 - 32)
end)

test("pondphoto: a sideways phone's album keeps its share and clears the corner controls", function()
  for _, wh in ipairs({ { 844, 390 }, { 932, 430 } }) do
    local a = P.album(wh[1], wh[2], 1, 0)
    ok(a.card.w <= wh[1] * 0.724, "no wider than 1.3x the desktop card's share (" .. a.card.w .. ")")
    ok(a.card.x >= 16, "and keeps a margin")
    ok(a.card.x + a.card.w <= wh[1] - 52, "clear of the chat button's 40 px corner")
    eq(#a.cells, 2, "one photo plus Take a photo")
  end
  eq(P.album(1366, 768, 1, 0).card.w, 760, "the desktop card is unchanged")
end)

test("pondphoto: the viewfinder and polaroid fit the screen", function()
  local v = P.viewfinder(390, 844)
  eq(v.inset, 14)
  eq(v.shutter.y, 844 - 14 - 18 - 72)
  local p = P.polaroid(390, 844)
  near(p.pic.w, 304.2, 1e-9); near(p.pic.h, 304.2 * 0.75, 1e-9)
  ok(p.paper.y > 0 and p.buttons_y + 44 < 844)
end)

test("pondphoto: the 4:3 crop keeps the visitor the live view framed", function()
  -- A portrait screen's centred cover crop ended at 568 px, above the 656 px floor line: the visitor's
  -- feet (and so the subject) were outside it. The crop now keeps the floor line where the view has it.
  local x, y, w, h = P.crop(390, 844)
  eq(x, 0); eq(w, 390); eq(h, 292.5)
  near(y, (844 - 292.5) * P.CROP_FLOOR)
  near(y + h * P.CROP_FLOOR, 844 * P.CROP_FLOOR)
  ok(y + h > 844 * P.CROP_FLOOR, "the crop reaches past the floor line and includes the visitor")
  -- Wider than 4:3 keeps the whole height (and the same crop as before); narrower is not centred.
  local dx, dy, dw, dh = P.crop(1366, 768)
  eq(dx, 171); eq(dy, 0); eq(dw, 1024); eq(dh, 768)
  local sx, sy, sw, sh = P.crop(820, 1180)
  eq(sx, 0); eq(sw, 820); eq(sh, 615)
  ok(sy > (1180 - 615) / 2, "a portrait screen's crop sits lower than the centre")
  near(sw / sh, 4 / 3, 1e-9, "the picture stays 4:3")
end)

test("pondphoto: the gadget menu lists what the member found, and the dock sits above the phone's bottom", function()
  local function ids(rows) local o = {} for i, r in ipairs(rows) do o[i] = r.id end return table.concat(o, ",") end
  eq(ids(P.gadget_rows({ items = { "keepsake:camera" } })), "camera,album")
  eq(ids(P.gadget_rows({ items = { "keepsake:mp3-player" } })), "mp3-player")
  eq(ids(P.gadget_rows({ items = { "keepsake:camera", "keepsake:mp3-player" } })), "mp3-player,camera,album")
  eq(ids(P.gadget_rows(nil)), "")
  local d = P.dock(390, 844)
  eq(d.card.x, 16); eq(d.card.w, 358); eq(d.card.y + d.card.h, 844 - 80)
end)
