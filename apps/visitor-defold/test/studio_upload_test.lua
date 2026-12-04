-- The game Studio's painting upload (lua/studio_upload.lua): the file checks, SHA-256 rule,
-- form validation, the presign/register state machine, the HTML5 picker JavaScript, and the
-- desktop/phone layouts. The shell's dispatch is exercised through lua/studio.lua.
package.path = "./?.lua;" .. package.path
local Studio = require "lua.studio"
local Upload = require "lua.studio_upload"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local DIGEST = string.rep("ab", 32) -- 64 lower-case hex characters

local FILE = {
  name = "sunset.png",
  type = "image/png",
  size = 2 * 1024 * 1024,
  width = 1800,
  height = 1200,
  digest = DIGEST,
}

local function state(over)
  local s = Upload.new()
  s.form = { title = "Sunset", description = "A long enough story about the work.", shopUrl = "https://shop.example/sunset", wallpaperUrl = "" }
  for k, value in pairs(over or {}) do s[k] = value end
  return s
end

local function ready_state(over)
  local s = state(over)
  Upload.file_ready(s, FILE)
  return s
end

local function texts(L)
  local out = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  for _, op in ipairs(L.content.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  return table.concat(out, "\n")
end

local function find_hit(L, id)
  for _, set in ipairs({ L.content.hits, L.nav.hits }) do
    for _, h in ipairs(set) do if h.id == id then return h end end
  end
  return nil
end

test("studio_upload: the file rules match the server (five types, 25MB, non-empty)", function()
  eq(Upload.check_file(nil), "Choose an image to upload")
  eq(Upload.check_file({ name = "" }), "Choose an image to upload")
  eq(Upload.check_file({ name = "x.gif", type = "image/gif", size = 10 }), "That file is not a JPEG, PNG, WebP, AVIF or TIFF image.")
  eq(Upload.check_file({ name = "x.png", type = "image/png", size = 0 }), "The file is empty")
  eq(Upload.check_file({ name = "x.png", type = "image/png", size = Upload.MAX_BYTES + 1 }),
    string.format("File is %.1fMB; the limit is 25MB", (Upload.MAX_BYTES + 1) / 1024 / 1024))
  eq(Upload.check_file(FILE), nil)
  for _, mime in ipairs({ "image/jpeg", "image/png", "image/webp", "image/avif", "image/tiff" }) do
    ok(Upload.is_image_type(mime), mime)
  end
  eq(Upload.is_image_type("image/gif"), false)
  ok(Upload.small_image({ width = 800, height = 600 }))
  eq(Upload.small_image({ width = 1200, height = 600 }), false)
  eq(Upload.small_image({ width = 1200, height = 3000 }), false)
  eq(Upload.small_image(nil), false)
end)

test("studio_upload: the SHA-256 digest is 32-64 lower-case hex, as presign expects", function()
  ok(Upload.valid_digest(DIGEST))
  ok(Upload.valid_digest(string.rep("a", 32)))
  eq(Upload.valid_digest(string.rep("a", 31)), false)
  eq(Upload.valid_digest(string.rep("a", 65)), false)
  eq(Upload.valid_digest(string.rep("AB", 32)), false, "crypto.subtle returns lower-case")
  eq(Upload.valid_digest("z" .. string.rep("a", 63)), false)
  eq(Upload.valid_digest(nil), false)
  eq(Upload.valid_digest(123), false)
end)

test("studio_upload: byte and percentage formatting", function()
  eq(Upload.format_bytes(0), "0 B")
  eq(Upload.format_bytes(900), "900 B")
  eq(Upload.format_bytes(1536), "2 KB")
  eq(Upload.format_bytes(2 * 1024 * 1024), "2.0 MB")
  eq(Upload.percent(0, 0), 0)
  eq(Upload.percent(1, 2), 50)
  eq(Upload.percent(2, 2), 100)
  eq(Upload.percent(3, 2), 100)
  eq(Upload.percent(nil, 10), 0)
end)

test("studio_upload: the web editor's title, description and link validation", function()
  local s = state()
  eq(Upload.validate(s.form), nil)
  eq(Upload.validate({ title = " ", description = "long enough description here", shopUrl = "" }), "Give the work a title")
  eq(Upload.validate({ title = "Work", description = "too short", shopUrl = "" }), "The description needs at least 20 characters")
  eq(Upload.validate({ title = "Work", description = "long enough description here", shopUrl = "example.com" }),
    "The shop link must start with http:// or https://")
  eq(Upload.validate({ title = "Work", description = "long enough description here", wallpaperUrl = "javascript:x" }),
    "The wallpaper link must start with http:// or https://")
  eq(Upload.validate({ title = "Work", description = "long enough description here", wallpaperUrl = "https://wall.example/x" }), nil)
end)

test("studio_upload: a chosen file becomes ready only after a valid digest", function()
  local s = state()
  eq(s.phase, "idle")
  Upload.file_ready(s, FILE)
  eq(s.phase, "ready")
  eq(s.file.name, "sunset.png")
  eq(s.file.digest, DIGEST)
  eq(s.busy, false)

  local bad = state()
  local broken = { name = "x.png", type = "image/png", size = 10, width = 1, height = 1, digest = "nope" }
  Upload.file_ready(bad, broken)
  eq(bad.phase, "error")
  ok(bad.error:find("fingerprint", 1, true))
  eq(Upload.check_file(broken), nil, "the server-side file rules passed; the digest did not")
end)

test("studio_upload: presign and piece bodies carry the same fields the web editor sends", function()
  local s = ready_state()
  local req = Upload.presign_request(s)
  eq(req.method, "POST")
  eq(req.path, "api/studio/uploads/presign")
  eq(req.body.contentType, "image/png")
  eq(req.body.digest, DIGEST)
  eq(req.body.bytes, 2 * 1024 * 1024)
  local piece = Upload.piece_request(s)
  eq(piece.method, "POST")
  eq(piece.path, "api/studio/pieces")
  eq(piece.body.contentType, "image/png")
  eq(piece.body.digest, DIGEST)
  eq(piece.body.title, "Sunset")
  eq(piece.body.description, "A long enough story about the work.")
  eq(piece.body.shopUrl, "https://shop.example/sunset")
  eq(piece.body.wallpaperUrl, "")
  eq(Upload.start_error(state()), "Choose an image to upload")
  eq(Upload.start_error(ready_state({ form = { title = "", description = "long enough description here", shopUrl = "" } })), "Give the work a title")
end)

test("studio_upload: receive maps presign to a PUT, pieces to done, and failures to the error state", function()
  local s = ready_state()
  s.phase, s.busy = "presigning", true
  local action = Upload.receive(s, "presign", 200, {
    url = "http://local/api/uploads/local?key=x",
    headers = { ["content-type"] = "image/png" },
  })
  eq(action.kind, "put")
  eq(action.url, "http://local/api/uploads/local?key=x")
  eq(action.headers["content-type"], "image/png")
  eq(s.phase, "uploading")
  eq(s.busy, true)

  local done = Upload.receive(s, "pieces", 200, { ok = true, pieceId = "piece-9" })
  eq(done.kind, "done")
  eq(done.pieceId, "piece-9")
  eq(s.phase, "done")
  eq(s.busy, false)

  local rejected = ready_state()
  Upload.receive(rejected, "presign", 400, { error = "Unsupported image type: image/gif" })
  eq(rejected.phase, "error")
  eq(rejected.error, "Unsupported image type: image/gif")
  eq(rejected.notice_bad, true)

  local auth = ready_state()
  eq(Upload.receive(auth, "pieces", 401, { error = "unauthorized" }).kind, "auth")
end)

test("studio_upload: cancel, remove and the hit routing keep one state model", function()
  local s = ready_state()
  s.phase, s.busy, s.loaded, s.total = "uploading", true, 5, 10
  eq(Upload.progress_label(s), "Uploading… 50% (5 B of 10 B)")
  Upload.cancelled(s)
  eq(s.phase, "ready")
  eq(s.busy, false)
  eq(s.loaded, 0)

  Upload.remove_file(s)
  eq(s.file, nil)
  eq(s.phase, "idle")

  eq(Upload.act(s, { id = "upload" }), "open")
  eq(Upload.act(s, { id = "upload_back" }), "back")
  eq(Upload.act(s, { id = "upload_start" }), "start")
  eq(Upload.act(s, { id = "upload_cancel" }), "cancel")
  eq(Upload.act(s, { id = "upload_retry" }), "retry")
  eq(Upload.act(s, { id = "upload_remove" }), "remove")
  eq(Upload.act(s, { id = "upload_pick" }), "pick")
  eq(Upload.act(s, { id = "save" }), nil)
end)

test("studio_upload: the HTML5 picker hashes the File and the PUT reports progress", function()
  local place = Upload.place_js({ x = 300, y = 120, w = 600, h = 128 })
  ok(place:find("type='file'", 1, true), "a real file input")
  ok(place:find(Upload.ACCEPT, 1, true), "the accepted image types")
  ok(place:find("crypto.subtle.digest('SHA-256'", 1, true), "SHA-256 in the page")
  ok(place:find("arrayBuffer", 1, true), "the File's bytes")
  ok(place:find("tm-studio-upload-file", 1, true), "the input id")
  ok(place:find("toDataURL('image/jpeg'", 1, true), "the page hands the picture over as a small JPEG")
  ok(place:find("/Math.max(w,h,1)", 1, true) and place:find(tostring(Upload.PREVIEW_MAX), 1, true), "scaled to PREVIEW_MAX")
  ok(not place:find("<img", 1, true) and not place:find("createElement('img')", 1, true), "no page image over the canvas")
  ok(Upload.thumb_js():find("__tmUploadThumb=null", 1, true), "the JPEG is taken once")
  ok(Upload.reset_js():find("__tmUploadThumb=null", 1, true), "a reset drops it")
  ok(Upload.pick_js():find("tm-studio-upload-file", 1, true) and Upload.pick_js():find(".click()", 1, true), "the keyboard opens the chooser")
  ok(place:find("opacity:0", 1, true), "the input is invisible over the drop card")
  ok(place:find("300.00", 1, true), "the drop box position is passed through")

  local read = Upload.read_js()
  ok(read:find("JSON.stringify", 1, true))
  local put = Upload.put_js("http://local/api/uploads/local?key=x", '{"content-type":"image/png"}')
  ok(put:find("XMLHttpRequest", 1, true))
  ok(put:find("xhr.open('PUT'", 1, true))
  ok(put:find("xhr.upload.onprogress", 1, true))
  ok(put:find("http://local/api/uploads/local?key=x", 1, true))
  ok(put:find("content-type", 1, true))
  ok(Upload.cancel_js():find("abort", 1, true))
  ok(Upload.reset_js():find("__tmUploadFile=null", 1, true))
  ok(Upload.hide_js():find("tm-studio-upload-file", 1, true))
end)

test("studio_upload: desktop shows the picker, form, preview, checks and progress", function()
  local s = ready_state()
  local L = Studio.layout({ view = "upload", section = "paintings", upload = s }, 1366, 768, measure)
  eq(L.wide, true)
  eq(L.content.clip.x, 240)
  local body = texts(L)
  ok(body:find("Upload a painting", 1, true), "heading")
  ok(body:find("sunset.png", 1, true), "the chosen file's name")
  ok(body:find("SHA-256", 1, true), "the digest is shown")
  ok(body:find("2.0 MB", 1, true), "the file size is shown")
  local empty = Studio.layout({ view = "upload", section = "paintings", upload = state() }, 1366, 768, measure)
  ok(texts(empty):find("Choose the painting", 1, true), "the empty picker")
  ok(texts(empty):find("JPEG, PNG, WebP, AVIF or TIFF", 1, true), "the file hint")
  eq(#empty.content.images, 0, "nothing to draw before a file is chosen")
  ok(body:find("What visitors see", 1, true), "preview")
  ok(body:find("Ready to upload?", 1, true), "checks")
  ok(body:find("Has an image", 1, true))
  ok(body:find("Has a title", 1, true))
  ok(body:find("Sunset", 1, true), "the live title")
  ok(body:find("Shop print", 1, true), "the live shop chip")
  ok(body:find("Back to library", 1, true))
  eq(find_hit(L, "upload_back") ~= nil, true)
  local start_hit = find_hit(L, "upload_start")
  ok(start_hit, "upload button")
  eq(start_hit.enabled, true, "a ready file can upload")
  eq(find_hit(L, "upload_pick") ~= nil, true, "the drop card is a hit for non-HTML5")
  for _, id in ipairs({ "title", "description", "shopUrl", "wallpaperUrl" }) do
    ok(L.content.fields[id], id .. " field")
    eq(L.content.fields[id].value, s.form[id] or "")
  end
  eq(L.content.fields.description.tag, "textarea")
  ok(L.content.file_box and L.content.file_box.w > 0, "the input overlay rect")
  ok(L.content.preview_box and L.content.preview_box.w > 0, "the preview image rect")
  -- The chosen picture is drawn by the game over the drop card's thumb and the preview frame.
  eq(#L.content.images, 2)
  for _, im in ipairs(L.content.images) do eq(im.id, Upload.PREVIEW_ID); ok(im.r.w > 0 and im.r.h > 0) end
  eq(L.content.images[2].r.x, L.content.preview_box.x)

  -- The progress line and bar.
  s.phase, s.busy, s.loaded, s.total, s.progress = "uploading", true, 5, 10, 0.5
  local uploading = Studio.layout({ view = "upload", section = "paintings", upload = s }, 1366, 768, measure)
  local up_body = texts(uploading)
  ok(up_body:find("Uploading… 50%", 1, true))
  ok(up_body:find("Cancel upload", 1, true))
  eq(find_hit(uploading, "upload_cancel") ~= nil, true)
  eq(find_hit(uploading, "upload_start").enabled, false, "no second upload while one runs")
end)

test("studio_upload: phone stacks the form, keeps every field inside the width, and shows errors", function()
  local s = state()
  s.phase, s.error, s.notice, s.notice_bad = "error", "That file is not a JPEG, PNG, WebP, AVIF or TIFF image.", "That file is not a JPEG, PNG, WebP, AVIF or TIFF image.", true
  local L = Studio.layout({ view = "upload", section = "paintings", upload = s }, 390, 844, measure)
  eq(L.wide, false)
  eq(L.content.clip.y, 102)
  local body = texts(L)
  ok(body:find("Upload a painting", 1, true))
  ok(body:find("Back to library", 1, true))
  ok(body:find("That file is not a JPEG", 1, true), "the error is shown on the form")
  eq(find_hit(L, "upload_start") ~= nil, true)
  local right = L.content.clip.x + L.content.clip.w
  for _, id in ipairs({ "title", "description", "shopUrl", "wallpaperUrl" }) do
    local f = L.content.fields[id]
    ok(f, id .. " field")
    ok(f.x >= L.content.clip.x and f.x + f.w <= right, id .. " fits the phone width")
  end
  ok(L.content.file_box.x >= L.content.clip.x and L.content.file_box.x + L.content.file_box.w <= right, "the picker fits")
  for _, op in ipairs(L.content.ops) do
    if op.k == "text" then
      ok(op.x >= L.content.clip.x - 2, "text starts inside the clip: " .. tostring(op.s))
      ok(op.x <= right + 2, "text ends inside the clip: " .. tostring(op.s))
    end
  end
  ok(L.content.content > 700, "the phone upload screen scrolls")
end)

test("studio_upload: the shell dispatches the upload view under Paintings and keeps the nav", function()
  local L = Studio.layout({ view = "upload", section = "paintings", upload = ready_state() }, 390, 844, measure)
  local nav = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then nav[op.s] = true end end
  ok(nav["Paintings"], "the Paintings nav row is the current section")
  local found
  for _, h in ipairs(L.nav.hits) do
    if h.id == "section" and h.data == "paintings" then found = h end
  end
  ok(found, "the Paintings pill")
  ok(L.content.content > 0, "the upload screen has a height")
  -- The library's upload row opens this view (the SA-06 edit).
  local Paintings = require "lua.studio_paintings"
  local lib = { view = "paintings", section = "paintings", paintings = {}, selected = nil, detail = nil, form = nil }
  local library = Studio.layout(lib, 1366, 768, measure)
  local upload_hit
  for _, h in ipairs(library.content.hits) do if h.id == "upload" then upload_hit = h end end
  ok(upload_hit, "the library's Upload new row is a live hit")
end)

test("SA-16: the upload form has a complete, stable Tab order with labelled fields", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, s in ipairs({ state(), ready_state() }) do
      local L = Studio.layout({ view = "upload", section = "paintings", upload = s }, size[1], size[2], measure)
      eq(table.concat(Focus.audit(L, "upload"), "; "), "", "upload " .. size[1])
    end
  end
end)
