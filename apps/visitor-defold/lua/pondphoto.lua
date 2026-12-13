-- The pond camera's and photo album's pure parts (pondroom/keepsakes/PondCamera.tsx, AlbumPanel.tsx,
-- Gadgets.tsx): who has the camera, the upload's Idempotency-Key, base64 for the JPEG the web canvas hands
-- over, the copy, and the album's layout in CSS pixels (y down). No Defold calls.
local C = require "lua.config"
local M = {}

M.ALBUM_SIZE = 24
M.MAX_BYTES = 1500000 -- POND_PHOTO_MAX_BYTES

-- The 4:3 photo (museum.css .pond-keepsake-photo img, object-fit: cover) keeps the live view's
-- composition: the floor line C.world.floorTopRatio down the frame, where the visitor stands. The web
-- centred the crop, which on a portrait screen took the visitor's feet out of the preview and album.
M.CROP_FLOOR = C.world.floorTopRatio
function M.crop(W, H)
  local sw, sh = W, W * 3 / 4
  if sh > H then sw, sh = H * 4 / 3, H end
  return (W - sw) / 2, (H - sh) * M.CROP_FLOOR, sw, sh
end

-- Gadgets.tsx ownedKeepsakes: the camera is the Fine sunken treasure, kept as a wallet item.
function M.owns(wallet, id)
  if type(wallet) ~= "table" or type(wallet.items) ~= "table" then return false end
  for _, item in ipairs(wallet.items) do if item == "keepsake:" .. id then return true end end
  return false
end
function M.owns_camera(wallet) return M.owns(wallet, "camera") end

-- The gadget menu's rows for what the member found (journal.ts KEEPSAKES order, then the album with the camera).
M.GADGET_ROWS = {
  { id = "mp3-player", icon = "catch-mp3-player", name = "Ipod", sub = "Listen" },
  { id = "camera", icon = "catch-camera", name = "Digi-Cam", sub = "Take photos" },
  { id = "album", needs = "camera", icon = "icon-album", name = "Photo album", sub = "Your pictures" },
}
function M.gadget_rows(wallet)
  local out = {}
  for _, r in ipairs(M.GADGET_ROWS) do if M.owns(wallet, r.needs or r.id) then out[#out + 1] = r end end
  return out
end

-- PondMusic's dock (museum.css .pond-keepsake-dock, phone width: 64 px above the safe bottom).
function M.dock(W, H)
  local w = math.min(W - 32, 420)
  local h = 3 + 10 + 64 + 10 + 3
  local r = { x = (W - w) / 2, y = H - (W <= 520 and 16 + 64 or 16) - h, w = w, h = h }
  local close = { x = r.x + w - 3 - 14 - 44, y = r.y + h / 2 - 22, w = 44, h = 44 }
  local play = { x = close.x - 12 - 44, y = close.y, w = 44, h = 44 }
  local art = { x = r.x + 3 + 10, y = r.y + 3 + 10, w = 64, h = 64 }
  local info = { x = art.x + 64 + 12, w = play.x - 12 - (art.x + 64 + 12) }
  return { card = r, art = art, info = info, play = play, close = close }
end

-- 32 of [A-Za-z0-9_-]: the route takes 16-64 of them, and the same key returns the photo already saved.
local KEY_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-"
function M.new_key(random)
  local r = random or math.random
  local out = {}
  for i = 1, 32 do
    local k = math.floor(r() * 64) % 64 + 1
    out[i] = KEY_CHARS:sub(k, k)
  end
  return table.concat(out)
end
function M.valid_key(key) return type(key) == "string" and #key >= 16 and #key <= 64 and not key:find("[^%w_%-]") end

local DECODE = {}
local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
for i = 1, 64 do DECODE[B64:byte(i)] = i - 1 end

-- Base64 (with or without a data: URL prefix) to bytes; nil when it is not base64. Arithmetic only (Lua 5.1).
function M.base64_decode(s)
  if type(s) ~= "string" then return nil end
  s = s:gsub("^data:[^,]*,", ""):gsub("%s", "")
  if #s % 4 ~= 0 then return nil end
  local out, n = {}, 0
  local char = string.char
  for i = 1, #s, 4 do
    local a, b, c, d = s:byte(i, i + 3)
    local va, vb, vc, vd = DECODE[a], DECODE[b], DECODE[c], DECODE[d]
    if not va or not vb then return nil end
    local v = va * 262144 + vb * 4096 + (vc or 0) * 64 + (vd or 0)
    local b1 = math.floor(v / 65536)
    local b2 = math.floor(v / 256) % 256
    local b3 = v % 256
    n = n + 1
    if c == 61 then out[n] = char(b1)
    elseif d == 61 then if not vc then return nil end out[n] = char(b1, b2)
    else if not vc or not vd then return nil end out[n] = char(b1, b2, b3) end
  end
  return table.concat(out)
end

function M.is_jpeg(bytes) return type(bytes) == "string" and #bytes > 3 and bytes:byte(1) == 0xff and bytes:byte(2) == 0xd8 and bytes:byte(3) == 0xff end

-- pond_photos.place: the rooms a photo may be taken in. An absent place is the pond (the old route).
M.PLACES = { hall = true, atelier = true, pond = true, personal = true }
function M.place(value)
  if value == nil then return "pond" end
  return M.PLACES[value] and value or nil
end

-- The upload's target: the toolbar camera names its room; the pond keepsake camera (no place) keeps its old URL.
function M.upload_path(place)
  return place and "api/pond/photos?place=" .. place or "api/pond/photos"
end

-- The request both cameras send: the JPEG, its Idempotency-Key and the room it was taken in.
function M.upload_opts(bytes, key, place)
  return { method = "POST", path = M.upload_path(place), body = bytes, content_type = "image/jpeg", key = key }
end

-- The route's answer as the photo it saved or the error the copy names. decode is PondNet.decode.
function M.upload_result(r, decode)
  local body = decode and decode(r and r.body) or nil
  if r and r.outcome == "ok" and type(body) == "table" and type(body.photo) == "table" then
    return { ok = true, photo = body.photo, status = r.status }
  end
  return { ok = false, error = type(body) == "table" and body.error or nil, status = r and r.status }
end

-- PondCamera.tsx ERRORS, plus the route's other refusals.
M.ERRORS = {
  album_full = "Your album is full. Delete a photo in the journal to make room.",
  rate_limited = "That is a lot of photos for one hour. Try again a little later.",
  signed_out = "Sign in to keep photos in your album.",
  no_camera = "Find the camera in the pond to take photos.",
}
function M.error_text(err, status)
  if status == 401 then return M.ERRORS.signed_out end
  if status == 429 then return M.ERRORS.rate_limited end
  return M.ERRORS[err] or "The photo could not be saved just now."
end

local MONTHS = { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" }
-- toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) as an English phone shows it: "29 Nov".
function M.date_label(iso)
  local _, m, d = tostring(iso or ""):match("^(%d+)-(%d+)-(%d+)")
  if not m or not MONTHS[tonumber(m)] then return "" end
  return tonumber(d) .. " " .. MONTHS[tonumber(m)]
end

-- The album overlay (Gadgets.tsx AlbumOverlay, museum.css .room-album): a card 16 px in from the screen,
-- its head, the count, and the photos in a grid of columns at least 180 px wide (one on a phone), each a
-- polaroid: 8 px of paper, a 4:3 picture and a caption. scroll moves the photos up.
function M.album(W, H, count, scroll)
  -- A landscape window caps the card at 1.3x its desktop share (0.56 x 1.3 = 0.723 of the width): at
  -- 844 px the 760 px card's corner sat over the chat button. An upright phone keeps the full width.
  local cap = W > H and W * 0.723 or W
  local card_w = math.min(W - 32, 760, cap)
  local body_w = card_w - 32
  -- A sideways phone is 309/283-390 px tall. Two 180 px columns made a 216 px polaroid, taller than the
  -- album body, so the caption sat below the card and only a drag revealed it. Three columns fit one
  -- whole polaroid (143-159 px) and its caption in the 153-191 px body at every phone height; tablets
  -- and computers keep the web's 180 px minimum (two or more columns by width).
  local short_landscape = W > H and H < 430
  local cols = short_landscape and 3 or math.max(1, math.floor((body_w + 18) / (180 + 18)))
  local cell_w = (body_w - (cols - 1) * 18) / cols
  local pic_h = (cell_w - 16) * 3 / 4
  local cell_h = 8 + pic_h + 4 + 24
  local rows = math.ceil((count + 1) / cols)
  -- The 66 px head and 12 px count gap leave the 283-390 px phone's body 9-10 px short of a full
  -- polaroid. A 56 px head (the 44 px close ends at 55) and a 6 px gap make one whole row fit.
  local head_h, top_gap = short_landscape and 56 or 66, short_landscape and 6 or 12
  local content_h = 20 + top_gap + rows * cell_h + (rows - 1) * 18
  -- The "Take a photo" tile is 150 px tall; alone on its row it sets that row's height.
  if count % cols == 0 then content_h = content_h - cell_h + 150 end
  -- The card fits its content, up to the screen less 16 px a side, and stands in the middle.
  local card_h = math.min(H - 32, head_h + 14 + content_h + 18)
  local card = { x = (W - card_w) / 2, y = (H - card_h) / 2, w = card_w, h = card_h }
  local head = { x = card.x, y = card.y, w = card.w, h = head_h }
  local body = { x = card.x + 16, y = head.y + head.h + 14, w = body_w }
  body.h = card.y + card.h - 18 - body.y
  local count_line = { x = body.x, y = body.y, w = body.w, h = 20 }
  local top = body.y + 20 + top_gap - (scroll or 0)
  local cells = {}
  for i = 1, count + 1 do
    local col, row = (i - 1) % cols, math.floor((i - 1) / cols)
    local x, y = body.x + col * (cell_w + 18), top + row * (cell_h + 18)
    cells[i] = { x = x, y = y, w = cell_w, h = cell_h, pic = { x = x + 8, y = y + 8, w = cell_w - 16, h = pic_h } }
  end
  return { card = card, head = head, body = body, count = count_line, cells = cells,
    close = { x = card.x + card.w - 14 - 44, y = card.y + 11, w = 44, h = 44 },
    max_scroll = math.max(0, content_h - body.h) }
end

-- The viewfinder (museum.css .pond-keepsake-*): its frame inset, the corner marks, the shutter row.
function M.viewfinder(W, H)
  local inset = math.max(14, 3 * W / 100)
  local row_y = H - inset - 18 - 72
  return { inset = inset, corners = { x = inset + 18, y = inset + 18, w = W - 2 * (inset + 18), h = H - 2 * (inset + 18) },
    rec = { x = inset + 30, y = inset + 26 },
    shutter = { x = W / 2 - 36, y = row_y, w = 72, h = 72 },
    close = { x = W / 2 - 36 - 28 - 44, y = row_y + 14, w = 44, h = 44 },
    album = { x = W / 2 + 36 + 28, y = row_y + 14, w = 44, h = 44 },
    note_y = H - inset - 110 }
end

-- The polaroid (museum.css .pond-keepsake-photo): a 4:3 picture min(78vw, 560) wide on 12 px of paper, its
-- caption below and the two buttons under it, all centred in the screen.
function M.polaroid(W, H, button_h, compact)
  button_h = button_h or 44
  -- A sideways phone fits the paper by height (camera.gui_script's polaroid_view): 42% of the width
  -- leaves the 63 px buttons their finger size. Computers and upright phones keep the web's 78%.
  local pw = compact and math.min(0.42 * W, 340) or math.min(0.78 * W, 560)
  local ph = pw * 3 / 4
  local paper = { w = pw + 24, h = 12 + ph + 8 + 26 + 4 + 6 }
  local total = paper.h + 14 + button_h
  paper.x, paper.y = (W - paper.w) / 2, (H - total) / 2
  local pic = { x = paper.x + 12, y = paper.y + 12, w = pw, h = ph }
  local by = paper.y + paper.h + 14
  return { paper = paper, pic = pic, caption_y = pic.y + ph + 8 + 13, buttons_y = by }
end

-- The gadget button and its menu (museum.css .gadgets): bottom left, 16 px in.
function M.gadgets(W, H, rows)
  local toggle = { x = 16, y = H - 16 - 52, w = 52, h = 52 }
  -- museum.css: the heading is 15px/2px margin and the grid gap is 6px above the first row (26 px here);
  -- a row is min(56) but its 44 px art + 12 px padding + 4 px border is 60, so the old 56 px rows made the
  -- menu ~20 px shorter than the web (NEW 7).
  local head_h, row_h = 26, 60
  local mh = 12 + head_h + rows * row_h + (rows - 1) * 6 + 12
  local menu = { x = 16, y = toggle.y - 10 - mh, w = 230, h = mh }
  local list = {}
  for i = 1, rows do list[i] = { x = menu.x + 12, y = menu.y + 12 + head_h + (i - 1) * (row_h + 6), w = menu.w - 24, h = row_h } end
  return { toggle = toggle, menu = menu, rows = list }
end

return M
