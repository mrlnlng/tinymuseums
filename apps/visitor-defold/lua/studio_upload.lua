-- The game Studio's painting upload (SA-07): the HTML5 file picker, SHA-256, presign, binary PUT
-- and progress, plus the form the web editor shows for a new painting. The model and layout are
-- pure (no Defold calls), so test/studio_upload_test.lua runs them under LuaJIT; the page
-- JavaScript is built here as strings and handed to html5.run by main/studio/upload.lua.
--
-- The binary never crosses the Lua boundary: the page keeps the File, hashes it with
-- crypto.subtle, and does the PUT with XMLHttpRequest (the only way to see upload progress). The
-- Studio only sends the small JSON calls: presign, then register the piece. Native has no file
-- picker, so the view explains that the picker needs the browser.
local M = {}

M.GROUP = "tm-studio-upload"
M.MAX_BYTES = 25 * 1024 * 1024
M.MAX_EDGE = 1200
M.ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/tiff"
M.PREVIEW_ID = "upload-preview"
-- The longest side of the preview texture the page hands over (the preview frame is ~210 CSS px).
M.PREVIEW_MAX = 480
M.HINT = "JPEG, PNG, WebP, AVIF or TIFF, at least 1200px on the long edge, up to 25MB."
M.SAVE_OK = "Uploaded. The museum is making its copies; it can hang in a minute or two."
M.NATIVE_HINT = "The file picker needs the browser: open the game at /museum/studio."

M.TYPES = {
  ["image/jpeg"] = "jpg",
  ["image/png"] = "png",
  ["image/webp"] = "webp",
  ["image/avif"] = "avif",
  ["image/tiff"] = "tif",
}

-- The four fields, in the web editor's order. main/studio/upload.lua places them over the canvas.
M.FIELDS = {
  { id = "title", tag = "input", max = 120, placeholder = "Title", label = "Title" },
  { id = "description", tag = "textarea", max = 4000, placeholder = "The story behind it, in your words. Shown on the plaque.", label = "Description" },
  { id = "shopUrl", tag = "input", max = 2048, placeholder = "https://…", label = "Buy a print" },
  { id = "wallpaperUrl", tag = "input", max = 2048, placeholder = "https://…", label = "Wallpaper download" },
}

function M.new()
  return {
    phase = "idle", -- idle | reading | ready | presigning | uploading | saving | done | error
    file = nil, -- { name, type, size, width, height, digest }
    error = nil,
    notice = nil,
    notice_bad = false,
    form = { title = "", description = "", shopUrl = "", wallpaperUrl = "" },
    progress = 0,
    loaded = 0,
    total = 0,
    presigned = nil,
    busy = false,
    reset = true,
    seen = "",
  }
end

function M.trim(value)
  return (tostring(value or ""):gsub("^%s+", ""):gsub("%s+$", ""))
end

function M.is_link(value)
  return type(value) == "string" and value:match("^https?://%S+%.%S+") ~= nil
end

function M.is_image_type(mime)
  return type(mime) == "string" and M.TYPES[mime:lower()] ~= nil
end

function M.valid_digest(value)
  if type(value) ~= "string" then return false end
  local length = #value
  return length >= 32 and length <= 64 and value:match("^[0-9a-f]+$") ~= nil
end

function M.format_bytes(n)
  n = tonumber(n) or 0
  if n >= 1024 * 1024 then return string.format("%.1f MB", n / 1024 / 1024) end
  if n >= 1024 then return string.format("%d KB", math.floor(n / 1024 + 0.5)) end
  return tostring(math.floor(n + 0.5)) .. " B"
end

function M.percent(loaded, total)
  local l, t = tonumber(loaded) or 0, tonumber(total) or 0
  if t <= 0 then return 0 end
  local n = math.floor((l / t) * 100 + 0.5)
  if n < 0 then return 0 end
  if n > 100 then return 100 end
  return n
end

-- The only blocking rules before the presign, so a bad file never reaches the server. The web's
-- client copy says "at least 1200px on the long edge"; it warns but does not block, so neither
-- does this (the server's derivatives do the resizing).
function M.check_file(file)
  if type(file) ~= "table" or type(file.name) ~= "string" or file.name == "" then
    return "Choose an image to upload"
  end
  if not M.is_image_type(file.type) then
    return "That file is not a JPEG, PNG, WebP, AVIF or TIFF image."
  end
  local size = tonumber(file.size) or 0
  if size <= 0 then return "The file is empty" end
  if size > M.MAX_BYTES then
    return string.format("File is %.1fMB; the limit is 25MB", size / 1024 / 1024)
  end
  return nil
end

function M.small_image(file)
  if type(file) ~= "table" then return false end
  local w, h = tonumber(file.width) or 0, tonumber(file.height) or 0
  return math.max(w, h) > 0 and math.max(w, h) < M.MAX_EDGE
end

-- The web form's client validation, in the browser's order: title, description, then the links.
function M.validate(form)
  form = form or {}
  if M.trim(form.title) == "" then return "Give the work a title" end
  if #M.trim(form.description) < 20 then return "The description needs at least 20 characters" end
  if M.trim(form.shopUrl) ~= "" and not M.is_link(M.trim(form.shopUrl)) then
    return "The shop link must start with http:// or https://"
  end
  if M.trim(form.wallpaperUrl) ~= "" and not M.is_link(M.trim(form.wallpaperUrl)) then
    return "The wallpaper link must start with http:// or https://"
  end
  return nil
end

function M.phase_label(state)
  local phase = type(state) == "table" and state.phase or "idle"
  if phase == "reading" then return "Reading the file…" end
  if phase == "presigning" then return "Preparing…" end
  if phase == "uploading" then return "Uploading…" end
  if phase == "saving" then return "Saving…" end
  if phase == "done" then return "Saved" end
  if phase == "error" then return "Try again" end
  return "Upload"
end

function M.progress_label(state)
  if type(state) ~= "table" then return "" end
  if state.phase == "uploading" then
    return string.format("Uploading… %d%% (%s of %s)", M.percent(state.loaded, state.total),
      M.format_bytes(state.loaded), M.format_bytes(state.total))
  end
  if state.phase == "saving" then return "Saving the painting…" end
  if state.phase == "presigning" then return "Preparing the upload…" end
  if state.phase == "reading" then return "Reading the file…" end
  if state.phase == "error" then return state.error or "Something went wrong." end
  return nil
end

-- The four readiness checks under the preview, as PaintingEditor.tsx words them for a new upload.
function M.checks(state)
  local file = type(state) == "table" and state.file or nil
  local form = type(state) == "table" and state.form or {}
  return {
    { ok = file ~= nil, label = "Has an image" },
    { ok = M.trim(form.title) ~= "", label = "Has a title" },
    { ok = #M.trim(form.description) >= 20, label = "Description is at least 20 characters" },
    { ok = M.is_link(form.shopUrl), label = "Has a shop link" },
  }
end

function M.fail(state, message)
  state.phase, state.error, state.busy = "error", message or "Something went wrong.", false
  state.notice, state.notice_bad = message, true
  return state
end

-- The page's chosen file, after its SHA-256 finished. `file` is the polled JS metadata.
function M.file_ready(state, file)
  local err = M.check_file(file)
  if err then return M.fail(state, err) end
  if not M.valid_digest(file.digest) then
    return M.fail(state, "Could not read the file's fingerprint. Choose it again.")
  end
  state.file = {
    name = tostring(file.name),
    type = tostring(file.type),
    size = tonumber(file.size) or 0,
    width = tonumber(file.width),
    height = tonumber(file.height),
    digest = tostring(file.digest),
  }
  state.phase, state.error, state.notice, state.notice_bad = "ready", nil, nil, false
  state.busy, state.loaded, state.total, state.progress = false, 0, 0, 0
  return state
end

function M.start_error(state)
  if type(state) ~= "table" or type(state.file) ~= "table" then return "Choose an image to upload" end
  return M.validate(state.form)
end

-- The presign body. `contentType` and `digest` are the same values the web editor sends.
function M.presign_request(state)
  local file = type(state) == "table" and state.file or nil
  if type(file) ~= "table" then return nil, "Choose an image to upload" end
  return {
    method = "POST",
    path = "api/studio/uploads/presign",
    body = { contentType = file.type, digest = file.digest, bytes = file.size },
  }
end

function M.piece_request(state)
  local file = type(state) == "table" and state.file or nil
  local form = type(state) == "table" and state.form or {}
  if type(file) ~= "table" then return nil, "Choose an image to upload" end
  return {
    method = "POST",
    path = "api/studio/pieces",
    body = {
      contentType = file.type,
      digest = file.digest,
      title = M.trim(form.title),
      description = M.trim(form.description),
      shopUrl = M.trim(form.shopUrl),
      wallpaperUrl = M.trim(form.wallpaperUrl),
    },
  }
end

-- Apply a route answer. Returns an action for the caller: { kind = "put", url, headers } after a
-- presign, { kind = "done", pieceId } after the piece is saved, { kind = "auth", status } for a
-- session change, or nil for a failure (state.error carries the message).
function M.receive(state, kind, status, body)
  local answer = type(body) == "table" and body or {}
  if status == 401 or status == 403 then
    state.busy = false
    return { kind = "auth", status = status }
  end
  if status >= 200 and status < 300 then
    if kind == "presign" and type(answer.url) == "string" then
      state.presigned = answer
      state.phase, state.busy, state.error = "uploading", true, nil
      state.loaded, state.total, state.progress = 0, state.file and state.file.size or 0, 0
      return { kind = "put", url = answer.url, headers = type(answer.headers) == "table" and answer.headers or {} }
    end
    if kind == "pieces" and type(answer.pieceId) == "string" then
      state.phase, state.busy, state.error = "done", false, nil
      return { kind = "done", pieceId = answer.pieceId }
    end
  end
  local message = type(answer.error) == "string" and answer.error or "That didn't work just now."
  M.fail(state, message)
  return nil
end

function M.cancelled(state)
  state.phase, state.busy, state.loaded, state.total, state.progress = "ready", false, 0, 0, 0
  state.error, state.notice, state.notice_bad = nil, nil, false
  return state
end

function M.remove_file(state)
  state.file, state.presigned = nil, nil
  state.phase, state.error, state.notice, state.notice_bad = "idle", nil, nil, false
  state.busy, state.progress = false, 0
  return state
end

-- The hit routing the GUI and the tests share. Returns an action kind, or nil for a hit it does
-- not own. The GUI keeps the HTTP/JS side; the model stays here.
function M.act(state, hit)
  local id = type(hit) == "table" and hit.id or nil
  if id == "upload" then return "open" end
  if id == "upload_back" then return "back" end
  if id == "upload_start" then return "start" end
  if id == "upload_cancel" then return "cancel" end
  if id == "upload_retry" then return "retry" end
  if id == "upload_remove" then return "remove" end
  if id == "upload_pick" then return "pick" end
  return nil
end

-- The page's document element: one <input type=file> over the drop card. `box` is CSS px inside the
-- canvas. The chosen picture is not a page element: the game draws it (thumb_js, `images`).
local function q(s) return (string.format("%q", tostring(s)):gsub("\\\n", "\\n")) end

local function box_js(r)
  return ("{x:%s,y:%s,w:%s,h:%s}"):format(
    string.format("%.2f", r.x), string.format("%.2f", r.y),
    string.format("%.2f", r.w), string.format("%.2f", r.h))
end

-- Creates the picker once, then repositions it on every scroll/resize. Choosing a file starts the
-- SHA-256 immediately; window.__tmUpload is the state the Studio polls.
function M.place_js(box)
  local out = {
    "(function(){",
    "function at(e,b){var c=document.getElementById('canvas').getBoundingClientRect();",
    "e.style.left=(c.left+b.x)+'px';e.style.top=(c.top+b.y)+'px';",
    "e.style.width=b.w+'px';e.style.height=b.h+'px'}",
    "function make(){var e=document.getElementById('tm-studio-upload-file');if(e)return e;",
    "e=document.createElement('input');e.id='tm-studio-upload-file';e.type='file';e.accept=", q(M.ACCEPT), ";",
    "e.setAttribute('aria-label','Choose the painting');",
    "e.style.cssText='position:fixed;opacity:0;z-index:11;cursor:pointer;margin:0;padding:0;border:0;';",
    "e.addEventListener('change',function(){",
    "var file=e.files&&e.files[0];if(!file){return}",
    "window.__tmUploadFile=file;window.__tmUploadDigest=null;",
    "window.__tmUpload={phase:'reading',name:file.name,type:file.type,size:file.size,loaded:0,total:file.size};",
    "var url=URL.createObjectURL(file);window.__tmUploadThumb=null;",
    -- The browser decodes every accepted type; a small JPEG of it is what the game can load as a texture.
    "var dims=new Promise(function(resolve){var probe=new Image();",
    "probe.onload=function(){var w=probe.naturalWidth,h=probe.naturalHeight,k=Math.min(1,", tostring(M.PREVIEW_MAX), "/Math.max(w,h,1));",
    "try{var c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));",
    "c.getContext('2d').drawImage(probe,0,0,c.width,c.height);if(window.__tmUploadFile===file)window.__tmUploadThumb=c.toDataURL('image/jpeg',0.85)}catch(x){}",
    "URL.revokeObjectURL(url);resolve({width:w,height:h})};",
    "probe.onerror=function(){URL.revokeObjectURL(url);resolve({})};probe.src=url});",
    "Promise.all([file.arrayBuffer(),dims]).then(function(rs){return crypto.subtle.digest('SHA-256',rs[0]).then(function(d){",
    "var h='',a=new Uint8Array(d);for(var i=0;i<a.length;i++){h+=('0'+a[i].toString(16)).slice(-2)}",
    "var p=rs[1]||{};window.__tmUploadDigest=h;",
    "window.__tmUpload={phase:'ready',name:file.name,type:file.type,size:file.size,width:p.width,height:p.height,digest:h,loaded:0,total:file.size}",
    "})}).catch(function(){window.__tmUpload={phase:'error',name:file.name,type:file.type,size:file.size,error:'Could not read the file.'}})",
    "});document.body.appendChild(e);return e}",
    "var e=make();e.style.display='block';at(e,", box_js(box), ");",
  }
  out[#out + 1] = "})()"
  return table.concat(out)
end

-- The chosen picture as a base64 JPEG (data: URL), taken once; "" until the page has made it.
function M.thumb_js()
  return "(function(){var t=window.__tmUploadThumb||'';window.__tmUploadThumb=null;return t})()"
end

-- Enter or Space on the focused drop card opens the browser's file chooser, as the web's button does.
function M.pick_js()
  return "(function(){var e=document.getElementById('tm-studio-upload-file');if(e)e.click()})()"
end

-- The polled page state as JSON, or the empty string when nothing was chosen.
function M.read_js()
  return "(function(){var u=window.__tmUpload;return u?JSON.stringify(u):''})()"
end

-- The browser-side binary PUT. `headers_json` is the presigned headers as a JSON object string.
-- Progress and the outcome stay in window.__tmUpload for read_js.
function M.put_js(url, headers_json)
  return table.concat({
    "(function(){var f=window.__tmUploadFile;if(!f){window.__tmUpload={phase:'error',error:'Choose an image again.'};return}",
    "var h=JSON.parse(", q(headers_json or "{}"), ");",
    "var xhr=new XMLHttpRequest();window.__tmUploadXhr=xhr;",
    "var base=window.__tmUpload||{};",
    "window.__tmUpload={phase:'uploading',name:base.name,type:f.type,size:f.size,width:base.width,height:base.height,digest:window.__tmUploadDigest||base.digest,loaded:0,total:f.size};",
    "xhr.open('PUT',", q(url), ",true);",
    "for(var k in h){xhr.setRequestHeader(k,h[k])}",
    "xhr.upload.onprogress=function(e){if(e.lengthComputable){window.__tmUpload.loaded=e.loaded;window.__tmUpload.total=e.total}};",
    "xhr.onload=function(){if(xhr.status>=200&&xhr.status<300){window.__tmUpload.phase='uploaded';window.__tmUpload.loaded=f.size;window.__tmUpload.total=f.size}",
    "else{window.__tmUpload.phase='error';window.__tmUpload.error='The upload did not go through. Try again.'}};",
    "xhr.onerror=function(){window.__tmUpload.phase='error';window.__tmUpload.error='The upload did not go through. Try again.'};",
    "xhr.onabort=function(){window.__tmUpload.phase='ready';window.__tmUpload.loaded=0;window.__tmUpload.total=f.size};",
    "xhr.send(f)})()",
  })
end

function M.cancel_js()
  return "(function(){if(window.__tmUploadXhr){try{window.__tmUploadXhr.abort()}catch(e){}window.__tmUploadXhr=null}if(window.__tmUpload&&window.__tmUpload.phase!=='error'){window.__tmUpload.phase='ready';window.__tmUpload.loaded=0}})()"
end

-- Puts the picker and preview away and forgets the chosen File. Called when the view closes.
function M.reset_js()
  return "(function(){if(window.__tmUploadXhr){try{window.__tmUploadXhr.abort()}catch(e){}window.__tmUploadXhr=null}window.__tmUploadFile=null;window.__tmUploadDigest=null;window.__tmUpload=null;window.__tmUploadThumb=null;var e=document.getElementById('tm-studio-upload-file');if(e){e.value='';e.style.display='none'}})()"
end

function M.hide_js()
  return "(function(){var e=document.getElementById('tm-studio-upload-file');if(e)e.style.display='none'})()"
end

-- Layout ----------------------------------------------------------------------------------------------

local function box_op(ops, r, color, radius, layer)
  ops[#ops + 1] = { k = "box", r = r, color = color, radius = radius or 0, layer = layer }
end

local function text_op(ops, x, y, s, font, px, color, pivot)
  if s == nil or s == "" then return end
  ops[#ops + 1] = { k = "text", x = x, y = y, s = s, font = font, px = px, color = color or M.C.ink, pivot = pivot or "nw" }
end

local function text_width(measure, font, s, px)
  return measure(font, s or "", px)
end

local function wrap(measure, font, s, px, maxw)
  local lines = {}
  for para in (tostring(s or "") .. "\n"):gmatch("(.-)\n") do
    if para == "" then
      lines[#lines + 1] = ""
    else
      local line = ""
      for word in para:gmatch("%S+") do
        local try = line == "" and word or (line .. " " .. word)
        if line ~= "" and measure(font, try, px) > maxw then
          lines[#lines + 1] = line
          line = word
        else
          line = try
        end
      end
      lines[#lines + 1] = line
    end
  end
  return lines
end

local function wrapped(measure, font, s, px, maxw)
  return table.concat(wrap(measure, font, s, px, maxw), "\n")
end

local function fit(measure, font, s, px, w)
  s = tostring(s or "")
  if text_width(measure, font, s, px) <= w then return s end
  local cut = s
  while #cut > 0 and text_width(measure, font, cut .. "...", px) > w do cut = cut:sub(1, -2) end
  return cut .. "..."
end

local function button(measure, ops, hits, x, y, w, h, label, kind, action, enabled, layer)
  local bg, fg = M.C.pill, M.C.ink
  if kind == "primary" then bg, fg = M.C.script, M.C.white end
  if kind == "danger" then bg, fg = M.C.bad, M.C.white end
  if kind == "quiet" then bg, fg = M.C.card, M.C.ink end
  local colour = { bg[1], bg[2], bg[3], enabled == false and 0.45 or 1 }
  box_op(ops, { x = x, y = y, w = w, h = h }, colour, h / 2, layer)
  text_op(ops, x + w / 2, y + h / 2 + 1, label, "ui", math.max(13, h * 0.36),
    { fg[1], fg[2], fg[3], enabled == false and 0.6 or 1 }, "c")
  hits[#hits + 1] = { id = action, enabled = enabled ~= false, r = { x = x, y = y, w = w, h = h }, layer = layer }
end

local function button_width(measure, label, h)
  return text_width(measure, "ui", label, math.max(13, h * 0.36)) + h * 1.1
end

local function card(ops, r, layer)
  box_op(ops, { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, M.C.border, 22, layer)
  box_op(ops, r, M.C.card, 20, layer)
end

-- The card behind content that was painted first (fields, preview art). It goes just after the
-- root wall op (always index 1), not at index 1: the ops painter makes its scroll node at the first
-- scrolled op, and a root op after that would draw over the whole scroller.
local function prepend_card(ops, r, layer)
  table.insert(ops, 3, { k = "box", r = r, color = M.C.card, radius = 20, layer = layer })
  table.insert(ops, 2, { k = "box", r = { x = r.x - 2, y = r.y - 2, w = r.w + 4, h = r.h + 4 }, color = M.C.border, radius = 22, layer = layer })
end

local function heading(ops, x, y, s, px, layer)
  text_op(ops, x, y, s, "title", px, M.C.script, "nw")
end

-- A field's box; `fields[id]` is where the page's own input is laid over it.
local function field(measure, ops, fields, x, y, w, id, label, value, height, tag_name, px)
  text_op(ops, x, y, label, "ui", 14, M.C.ink, "nw")
  local box = { x = x, y = y + 22, w = w, h = height }
  box_op(ops, { x = box.x - 2, y = box.y - 2, w = box.w + 4, h = box.h + 4 }, M.C.border, 12)
  box_op(ops, box, M.C.white, 10)
  fields[id] = { x = box.x, y = box.y, w = box.w, h = box.h, px = px or 15, tag = tag_name or "input", label = label, value = value }
  return box.y + box.h
end

-- The drop card, with the page's invisible file input over it. The preview image is laid over the
-- thumbnail when a file is chosen; without one the canvas draws the placeholder.
local function drop_card(state, x, y, w, measure, ops, hits)
  local inner = w - 36
  local r = { x = x, y = y, w = w, h = 128 }
  card(ops, r)
  local ix, iy = x + 18, y + 18
  local thumb = { x = ix, y = iy, w = 64, h = 84 }
  box_op(ops, thumb, M.C.mat, 8)
  local title = state.file and state.file.name or "Choose the painting"
  text_op(ops, ix + 78, iy + 2, fit(measure, "title", title, 20, inner - 78), "title", 20, M.C.script, "nw")
  local hint = state.file and (string.format("%s × %s · %s", tostring(state.file.width or "?"),
    tostring(state.file.height or "?"), M.format_bytes(state.file.size))) or M.HINT
  text_op(ops, ix + 78, iy + 36, wrapped(measure, "body", hint, 12, inner - 78), "body", 12, M.C.soft, "nw")
  if state.file and M.small_image(state.file) then
    text_op(ops, ix + 78, iy + 60, "Smaller than the 1200px the museum needs", "body", 11, M.C.bad, "nw")
  end
  if state.file and state.file.digest then
    text_op(ops, ix + 78, iy + 76, "SHA-256 " .. state.file.digest:sub(1, 12) .. "…", "ui", 10, M.C.soft, "nw")
  end
  -- The progress line sits inside the card under the text.
  local label = M.progress_label(state)
  if label and (state.phase == "uploading" or state.phase == "presigning" or state.phase == "saving" or state.phase == "reading") then
    text_op(ops, ix, y + r.h - 24, label, "ui", 11, M.C.soft, "nw")
    local bar = { x = ix + 180, y = y + r.h - 20, w = inner - 186, h = 8 }
    box_op(ops, bar, M.C.border, 4)
    if state.phase == "uploading" then
      local fill = math.max(0, math.min(1, (state.progress or 0)))
      box_op(ops, { x = bar.x, y = bar.y, w = bar.w * fill, h = bar.h }, M.C.script, 4)
    end
  elseif state.phase == "error" then
    text_op(ops, ix, y + r.h - 24, wrapped(measure, "body", state.error or "Something went wrong.", 11, inner), "body", 11, M.C.bad, "nw")
    hits[#hits + 1] = { id = "upload_retry", r = r, layer = "scroll" }
  elseif state.file then
    text_op(ops, ix, y + r.h - 24, "Choose another file to replace it.", "ui", 11, M.C.soft, "nw")
  end
  -- The file input overlay covers the whole card.
  hits[#hits + 1] = { id = "upload_pick", r = r, layer = "scroll" }
  return r, { x = ix, y = iy, w = 64, h = 84 }
end

-- The right-hand preview: the frame, the plaque and the readiness checklist.
local function preview_card(state, x, y, w, measure, ops)
  local form = state.form or {}
  local art_w = w - 36
  local aspect = state.file and state.file.width and state.file.height and state.file.height > 0
    and (state.file.width / state.file.height) or 0.75
  local land = aspect > 1.05
  local frame_h = land and 150 or 208
  local frame_w = land and frame_h * 1.413 or frame_h / 1.413
  if frame_w > art_w then
    local k = art_w / frame_w
    frame_w, frame_h = frame_w * k, frame_h * k
  end
  local fx = x + (w - frame_w) / 2
  local fy = y + 28
  box_op(ops, { x = fx - 8, y = fy - 8, w = frame_w + 16, h = frame_h + 16 }, M.C.pill_edge or M.C.border, 8)
  box_op(ops, { x = fx - 3, y = fy - 3, w = frame_w + 6, h = frame_h + 6 }, M.C.mat, 5)
  box_op(ops, { x = fx, y = fy, w = frame_w, h = frame_h }, M.C.thumb, 3)
  if not state.file then
    text_op(ops, fx + frame_w / 2, fy + frame_h / 2, "your painting", "ui", 13, M.C.soft, "c")
  end
  local py = fy + frame_h + 22
  local desc = M.trim(form.description) ~= "" and form.description or "Your description shows here."
  local desc_lines = wrap(measure, "body", desc, 13, w - 32)
  local plaque_h = 72 + #desc_lines * 18 + 34
  box_op(ops, { x = x, y = py, w = w, h = plaque_h }, M.C.white, 12)
  text_op(ops, x + 16, py + 14, fit(measure, "title", M.trim(form.title) ~= "" and form.title or "Title", 20, w - 32), "title", 20, M.C.script, "nw")
  local placeholder = M.trim(form.description) == ""
  for i, line in ipairs(desc_lines) do
    text_op(ops, x + 16, py + 58 + (i - 1) * 18, line, "body", 13, placeholder and M.C.soft or M.C.ink, "nw")
  end
  local cta_y = py + plaque_h - 30
  local cta_x = x + 16
  if M.is_link(M.trim(form.shopUrl)) then
    local cw = text_width(measure, "ui", "Shop print", 13) + 24
    box_op(ops, { x = cta_x, y = cta_y, w = cw, h = 24 }, M.C.pill, 12)
    text_op(ops, cta_x + cw / 2, cta_y + 12, "Shop print", "ui", 13, M.C.ink, "c")
    cta_x = cta_x + cw + 8
  end
  if M.is_link(M.trim(form.wallpaperUrl)) then
    local cw = text_width(measure, "ui", "Get wallpaper", 13) + 24
    box_op(ops, { x = cta_x, y = cta_y, w = cw, h = 24 }, M.C.mat, 12)
    text_op(ops, cta_x + cw / 2, cta_y + 12, "Get wallpaper", "ui", 13, M.C.ink, "c")
  end
  local cy = py + plaque_h + 14
  local checks = M.checks(state)
  local ch = 30 + #checks * 24 + 10
  box_op(ops, { x = x, y = cy, w = w, h = ch }, M.C.card, 12)
  text_op(ops, x + 14, cy + 10, "Ready to upload?", "ui", 14, M.C.ink, "nw")
  for i, check in ipairs(checks) do
    local yy = cy + 34 + (i - 1) * 24
    text_op(ops, x + 14, yy, check.ok and "OK" or "NO", "ui", 10, check.ok and M.C.live_ink or M.C.bad, "nw")
    text_op(ops, x + 34, yy, check.label, "body", 13, check.ok and M.C.ink or M.C.soft, "nw")
  end
  return fy + frame_h + 22 + plaque_h + 14 + ch, { x = fx, y = fy, w = frame_w, h = frame_h }
end

-- The whole section. `view` is { upload = state }. The GUI script keeps the form values live.
function M.layout(view, W, H, measure, clip, theme)
  if theme and theme.C then M.C = theme.C end
  -- The shell's palette does not carry the painting thumb/mat tints (they live in studio_paintings);
  -- add the same two here rather than editing the shared palette.
  M.C.mat = M.C.mat or { 0.965, 0.91, 0.80, 1 }
  M.C.thumb = M.C.thumb or { 0.953, 0.867, 0.729, 1 }
  local state = type(view) == "table" and type(view.upload) == "table" and view.upload or M.new()
  local wide = (W > 760 and H > 480)
  local x0 = wide and 280 or 16
  local content_w = wide and (W - x0 - 40) or (W - 32)
  local y = wide and 32 or (clip.y + 16)
  local ops, hits, fields = {}, {}, {}
  box_op(ops, { x = clip.x, y = clip.y, w = clip.w, h = clip.h }, M.C.wall, 0, "root")

  heading(ops, x0, y, "Upload a painting", wide and 40 or 32)
  local back_w = 130
  if wide then
    button(measure, ops, hits, x0 + content_w - back_w, y + 2, back_w, 44, "Back to library", "quiet", "upload_back", true, "scroll")
  end
  y = y + (wide and 74 or 72)
  local sub = wrapped(measure, "body", "A painting from your computer. The museum makes its own copies after you upload.", wide and 15 or 14, content_w)
  text_op(ops, x0, y, sub, "body", wide and 15 or 14, M.C.soft, "nw")
  y = y + (select(2, sub:gsub("\n", "\n")) + 1) * (wide and 21 or 20) + 14
  if not wide then
    button(measure, ops, hits, x0, y, back_w, 40, "Back to library", "quiet", "upload_back", true, "scroll")
    y = y + 46
  end

  if state.notice and state.notice ~= "" then
    text_op(ops, x0, y, wrapped(measure, "body", state.notice, 13, content_w), "body", 13, state.notice_bad and M.C.bad or M.C.live_ink, "nw")
    y = y + (select(2, state.notice:gsub("\n", "\n")) + 1) * 18 + 10
  end

  local file_box, preview_box
  local inner_w = content_w
  local split = wide and content_w >= 700
  local left_w = split and math.floor((content_w - 16) * 0.58) or content_w
  local right_w = split and (content_w - 16 - left_w) or content_w

  local drop_end
  local drop = { x = x0, y = y, w = left_w }
  local _, thumb_box = drop_card(state, drop.x, drop.y, drop.w, measure, ops, hits)
  drop.h = 128
  file_box = { x = drop.x, y = drop.y, w = drop.w, h = drop.h }
  drop_end = drop.y + drop.h + 16

  -- About it + links, in one card.
  local form = state.form or {}
  local form_card_y = drop_end
  local pad = 18
  local ix, iy = x0 + pad, form_card_y + pad
  local iw = left_w - pad * 2
  text_op(ops, ix, iy, "About it", "ui", 15, M.C.soft, "nw")
  iy = iy + 26
  iy = field(measure, ops, fields, ix, iy, iw, "title", "Title", form.title or "", 42, "input", 16) + 16
  iy = field(measure, ops, fields, ix, iy, iw, "description", "Description", form.description or "", 104, "textarea", 15) + 6
  local hint = "What a visitor reads standing in front of it. At least 20 characters."
  local count = tostring(#M.trim(form.description or "")) .. " / 20"
  local count_colour = #M.trim(form.description or "") >= 20 and M.C.live_ink or M.C.bad
  if iw < 420 then
    -- A phone wraps the hint; the count would sit on top of its last words.
    text_op(ops, ix + iw, iy, count, "ui", 12, count_colour, "ne")
    text_op(ops, ix, iy + 16, wrapped(measure, "body", hint, 12, iw), "body", 12, M.C.soft, "nw")
    iy = iy + 16 + (select(2, wrapped(measure, "body", hint, 12, iw):gsub("\n", "\n")) + 1) * 15 + 8
  else
    text_op(ops, ix, iy, hint, "body", 12, M.C.soft, "nw")
    text_op(ops, ix + iw, iy, count, "ui", 12, count_colour, "ne")
    iy = iy + 30
  end
  text_op(ops, ix, iy, "Links", "ui", 15, M.C.soft, "nw")
  iy = iy + 26
  iy = field(measure, ops, fields, ix, iy, iw, "shopUrl", "Buy a print", form.shopUrl or "", 42, "input", 15) + 4
  text_op(ops, ix, iy, "Where the “Shop print” button goes. Leave empty to hide it.", "body", 12, M.C.soft, "nw")
  iy = iy + 24
  iy = field(measure, ops, fields, ix, iy, iw, "wallpaperUrl", "Wallpaper download", form.wallpaperUrl or "", 42, "input", 15) + 4
  text_op(ops, ix, iy, "Where “Get wallpaper” goes. Leave empty to hide it.", "body", 12, M.C.soft, "nw")
  iy = iy + 30

  -- Error is shown in the drop card and here (the card may be scrolled away on a phone).
  if state.phase == "error" and state.error and state.error ~= "" then
    text_op(ops, ix, iy, wrapped(measure, "body", state.error, 13, iw), "body", 13, M.C.bad, "nw")
    iy = iy + (select(2, state.error:gsub("\n", "\n")) + 1) * 18 + 8
  end

  local busy = state.phase == "presigning" or state.phase == "uploading" or state.phase == "saving" or state.phase == "reading"
  local start_w = math.min(200, iw)
  button(measure, ops, hits, ix, iy, start_w, 44, M.phase_label(state), "primary", "upload_start",
    state.phase == "ready" and not busy, "scroll")
  if state.phase == "error" and state.file then
    button(measure, ops, hits, ix + start_w + 10, iy, 150, 44, "Try again", "normal", "upload_start", true, "scroll")
  end
  if busy or (state.phase == "error" and state.file) then
    button(measure, ops, hits, ix, iy + 54, 170, 36, busy and "Cancel upload" or "Choose another", "quiet",
      busy and "upload_cancel" or "upload_remove", true, "scroll")
    iy = iy + 104
  else
    iy = iy + 56
  end
  iy = iy + pad
  local form_end = iy
  prepend_card(ops, { x = x0, y = form_card_y, w = left_w, h = form_end - form_card_y }, "scroll")

  local preview_end
  if split then
    local px = x0 + left_w + 16
    text_op(ops, px, y, "What visitors see", "ui", 13, M.C.soft, "nw")
    local pbox
    preview_end, pbox = preview_card(state, px, y + 24, right_w, measure, ops)
    preview_box = pbox or preview_box
    prepend_card(ops, { x = px - 12, y = y - 8, w = right_w + 24, h = preview_end - y + 24 }, "scroll")
  else
    local py = form_end + 16
    text_op(ops, x0, py, "What visitors see", "ui", 13, M.C.soft, "nw")
    local pbox
    preview_end, pbox = preview_card(state, x0, py + 24, content_w, measure, ops)
    preview_box = pbox or preview_box
    prepend_card(ops, { x = x0 - 2, y = py - 8, w = content_w + 4, h = preview_end - py + 24 }, "scroll")
  end
  local content_end = math.max(form_end, preview_end) + 24
  for _, op in ipairs(ops) do op.layer = op.layer or "scroll" end
  -- The chosen picture, drawn by the GUI over the drop card's thumb and the preview frame once loaded.
  local images = {}
  if state.file then
    images[1] = { id = M.PREVIEW_ID, r = thumb_box }
    images[2] = { id = M.PREVIEW_ID, r = preview_box }
  end
  return { ops = ops, hits = hits, clip = clip, fields = fields, file_box = file_box, preview_box = preview_box, images = images, content = content_end }
end

return M
