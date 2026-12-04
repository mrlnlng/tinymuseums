-- The game Studio's upload glue (SA-07): the HTML5 file picker's DOM overlay, the SHA-256 poll,
-- the presign and register calls over lua/net.lua, and the binary PUT's progress. The model and
-- layout live in lua/studio_upload.lua (pure, test/studio_upload_test.lua); this file is the only
-- part that touches Defold and the page. main/studio/studio.gui_script calls open/place/update/act.
local Upload = require "lua.studio_upload"
local TextInput = require "lua.text_input"
local Photo = require "lua.pondphoto"

local M = {}

local function dirty(self) self.dirty = true end

-- Answers arrive in whichever script's update sent the request; queue them for this GUI's update.
local function later(self, fn)
  local gen = self.gen
  return function(r) self.inbox[#self.inbox + 1] = function() if gen == self.gen then fn(r) end end end
end

local function decode(body)
  local ok, value = pcall(json.decode, body or "")
  return ok and value or nil
end

local function signed_out(self, status)
  if status == 401 then
    self.view, self.overview, self.upload = "signin", nil, Upload.new()
    self.signin_reset = true
  else
    self.view, self.overview, self.upload = "forbidden", nil, Upload.new()
  end
  dirty(self)
end

-- The chosen picture's texture (studio.gui_script's paint_thumbs draws self.thumbs over the layout's
-- `images`): the page decodes the File and hands a small JPEG over, as base64, which Defold can load.
local function drop_preview(self)
  local t = self.thumbs and self.thumbs[Upload.PREVIEW_ID]
  if self.thumbs then self.thumbs[Upload.PREVIEW_ID] = nil end
  if type(t) == "table" then pcall(gui.delete_texture, t.name) end
  dirty(self)
end

local function load_preview(self, data)
  local bytes = Photo.base64_decode(data)
  if not bytes or not self.thumbs then return end
  local ok, im = pcall(image.load, bytes)
  if not ok or not im then return end
  drop_preview(self)
  self.preview_n = (self.preview_n or 0) + 1
  local name = "sa07-preview-" .. self.preview_n
  local kind = #im.buffer == im.width * im.height * 4 and "rgba" or "rgb"
  if gui.new_texture(name, im.width, im.height, kind, im.buffer, false) then
    self.thumbs[Upload.PREVIEW_ID] = { name = name, w = im.width, h = im.height }
  end
end

local function read_form(self)
  if html5 and self.upload_fields_shown then
    local ok, v = pcall(json.decode, html5.run(TextInput.read_js(Upload.GROUP, Upload.FIELDS)) or "")
    local values = TextInput.parse_read(Upload.FIELDS, ok and v or nil)
    if values then
      self.upload.form = {
        title = values.title or "",
        description = values.description or "",
        shopUrl = values.shopUrl or "",
        wallpaperUrl = values.wallpaperUrl or "",
      }
    end
  end
  return self.upload.form
end

local function save_piece(self)
  local req = Upload.piece_request(self.upload)
  if not req or not self.net then return end
  self.upload.phase, self.upload.busy = "saving", true
  dirty(self)
  self.net:request({ method = req.method, path = req.path, keep = true, body = json.encode(req.body),
    done = later(self, function(r)
      local action = Upload.receive(self.upload, "pieces", r.status, decode(r.body))
      if action and action.kind == "done" then
        self.notice, self.notice_bad = Upload.SAVE_OK, false
        self.upload_reset = true
        if self.upload_done then self.upload_done(action.pieceId) end
      elseif action and action.kind == "auth" then
        signed_out(self, action.status)
      end
      dirty(self)
    end) })
end

local function start(self)
  if self.upload.busy or not self.net then return end
  read_form(self)
  local err = Upload.start_error(self.upload)
  if err then
    Upload.fail(self.upload, err)
    dirty(self)
    return
  end
  if not html5 then
    self.upload.notice, self.upload.notice_bad = Upload.NATIVE_HINT, false
    dirty(self)
    return
  end
  local req = Upload.presign_request(self.upload)
  if not req then return end
  self.upload.phase, self.upload.busy, self.upload.error = "presigning", true, nil
  self.upload.notice, self.upload.notice_bad = nil, false
  dirty(self)
  self.net:request({ method = req.method, path = req.path, keep = true, body = json.encode(req.body),
    done = later(self, function(r)
      local action = Upload.receive(self.upload, "presign", r.status, decode(r.body))
      if action and action.kind == "put" then
        html5.run(Upload.put_js(action.url, json.encode(action.headers or {})))
      elseif action and action.kind == "auth" then
        signed_out(self, action.status)
      end
      dirty(self)
    end) })
end

function M.new()
  return Upload.new()
end

function M.open(self)
  self.section = "paintings"
  self.view = "upload"
  self.content_scroll = 0
  self.notice, self.notice_bad = nil, nil
  self.report_error = nil
  self.upload = Upload.new()
  self.upload_reset, self.upload_reset_fields = true, true
  drop_preview(self)
end

-- Leaving the view also drops the page's File and aborts a PUT in flight.
function M.hide(self)
  if not html5 then return end
  if self.upload_fields_shown then
    html5.run(TextInput.hide_js(Upload.GROUP, Upload.FIELDS))
    html5.run(TextInput.escape_js(Upload.GROUP, false))
    self.upload_fields_shown = false
  end
  html5.run(Upload.reset_js())
  self.upload_reset = true
  drop_preview(self)
end

-- The page overlay: the invisible <input type=file> over the drop card and the four real form fields
-- over the canvas boxes. Runs on every rebuild
-- so scrolling and resizing keep everything aligned; only the first call seeds the field values.
function M.place(self)
  if not html5 then return end
  local content = self.L and self.L.content
  if not content or not content.file_box then return end
  local S = self.S
  -- The picker is a position:fixed page element: page CSS px from the canvas's top-left (at() adds
  -- the canvas rect). Layout x/y are the Studio's CSS px at S.css design units each, so a sideways
  -- phone (screen_scale's 600-tall virtual window) shrinks them by S.css * S.k / page_dpr.
  local shrink = S.css * S.k / S.page_dpr
  local function dom_css(r)
    return { x = r.x * shrink, y = (r.y - (self.content_scroll or 0)) * shrink, w = r.w * shrink, h = r.h * shrink }
  end
  -- The text fields go through TextInput.place_js, which expects GUI units: Screen's left/oy keep
  -- them on the 390x844 design card at any window shape (the paintings editor's path).
  local function field_box(r, px)
    return {
      x = S.left + r.x * S.css,
      y = (r.y - (self.content_scroll or 0)) * S.css - S.oy / S.k,
      w = r.w * S.css,
      h = r.h * S.css,
      px = (px or 15) * S.css,
      line_height = "1.2",
      color = "#6d402e",
      weight = "400",
    }
  end
  if self.upload_reset then
    html5.run(Upload.reset_js())
    self.upload_reset = false
    self.upload_reset_fields = true
  end
  html5.run(Upload.place_js(dom_css(content.file_box)))
  local specs = {}
  for _, fd in ipairs(Upload.FIELDS) do
    local b = content.fields and content.fields[fd.id]
    if b then specs[fd.id] = field_box(b, b.px) end
  end
  local fields = {}
  for _, fd in ipairs(Upload.FIELDS) do
    local f = { id = fd.id, tag = fd.tag, max = fd.max, placeholder = fd.placeholder, label = fd.label }
    if self.upload_reset_fields then f.value = self.upload.form[fd.id] or "" end
    fields[#fields + 1] = f
  end
  html5.run(TextInput.place_js(Upload.GROUP, fields, specs, self.upload_reset_fields, self.focus_field))
  html5.run(TextInput.escape_js(Upload.GROUP, true))
  self.upload_reset_fields = false
  self.upload_fields_shown = true
end

-- Poll the page's SHA-256/PUT state and the live form. The overlay's state machine is
-- reading -> ready -> uploading -> uploaded; this maps it into the pure model the layout draws.
function M.update(self, dt)
  if self.view ~= "upload" then return end
  if html5 and self.upload_fields_shown then
    self.upload_read_at = (self.upload_read_at or 0) - dt
    if self.upload_read_at <= 0 then
      self.upload_read_at = 0.2
      local before = self.upload.form
      local after = read_form(self)
      if before.title ~= after.title or before.description ~= after.description
        or before.shopUrl ~= after.shopUrl or before.wallpaperUrl ~= after.wallpaperUrl then
        self.upload.form = after
        dirty(self)
      end
    end
  end
  if not html5 then return end
  self.upload_poll_at = (self.upload_poll_at or 0) - dt
  if self.upload_poll_at > 0 then return end
  self.upload_poll_at = 0.15
  if self.upload.file and self.thumbs and not self.thumbs[Upload.PREVIEW_ID] then
    local data = html5.run(Upload.thumb_js())
    if data ~= "" then load_preview(self, data) end
  end
  local ok, info = pcall(json.decode, html5.run(Upload.read_js()) or "")
  if not ok or type(info) ~= "table" then return end
  local phase = info.phase
  local sig = tostring(phase) .. ":" .. tostring(info.loaded) .. ":" .. tostring(info.total) .. ":" .. tostring(info.digest or "")
  if sig == self.upload.seen then return end
  self.upload.seen = sig

  if phase == "reading" and self.upload.phase ~= "reading" and self.upload.phase ~= "presigning" then
    self.upload.phase, self.upload.busy = "reading", false
    drop_preview(self)
    dirty(self)
  elseif phase == "ready" and (self.upload.phase == "reading" or self.upload.phase == "idle") then
    Upload.file_ready(self.upload, info)
    dirty(self)
  elseif phase == "ready" and self.upload.phase == "uploading" then
    -- The page reset the PUT (cancel or a new file): back to the chosen state.
    Upload.cancelled(self.upload)
    dirty(self)
  elseif phase == "uploading" and self.upload.phase == "uploading" then
    local loaded, total = tonumber(info.loaded) or 0, tonumber(info.total) or 0
    local pct = Upload.percent(loaded, total)
    if pct ~= Upload.percent(self.upload.loaded, self.upload.total) or loaded ~= self.upload.loaded then
      self.upload.loaded, self.upload.total = loaded, total
      self.upload.progress = pct / 100
      dirty(self)
    end
  elseif phase == "uploaded" and self.upload.phase == "uploading" then
    self.upload.loaded = self.upload.total
    self.upload.progress = 1
    save_piece(self)
  elseif phase == "error" and self.upload.phase ~= "presigning" and self.upload.phase ~= "saving" then
    Upload.fail(self.upload, info.error or "The upload did not go through. Try again.")
    dirty(self)
  end
end

function M.act(self, h)
  local action = Upload.act(self.upload, h)
  if not action then return false end
  if action == "open" then
    M.open(self)
  elseif action == "back" then
    if html5 then html5.run(Upload.cancel_js()) end
    self.view, self.section = "paintings", "paintings"
    self.upload = Upload.new()
    self.upload_reset, self.upload_reset_fields = true, true
    drop_preview(self)
  elseif action == "start" then
    start(self)
  elseif action == "cancel" then
    if html5 then html5.run(Upload.cancel_js()) end
    Upload.cancelled(self.upload)
    dirty(self)
  elseif action == "retry" then
    self.upload.phase, self.upload.error = "ready", nil
    self.upload.notice, self.upload.notice_bad = nil, false
    self.upload.busy = false
    dirty(self)
  elseif action == "remove" then
    if html5 then html5.run(Upload.reset_js()) end
    Upload.remove_file(self.upload)
    self.upload.seen = ""
    drop_preview(self)
    dirty(self)
  elseif action == "pick" then
    -- A press lands on the page's file input itself; Enter or Space on the focused card opens it here.
    if html5 and h.key then html5.run(Upload.pick_js()) end
    if not html5 then
      self.upload.notice, self.upload.notice_bad = Upload.NATIVE_HINT, false
      dirty(self)
    end
  end
  return true
end

return M
