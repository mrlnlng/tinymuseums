-- The toolbar camera's preview card (main/gui/museum_camera.gui_script) driven with a stubbed engine: its words follow
-- the upload, its texture never outlives it, and only a press that starts on it is taken.
local SHOT = "data:image/jpeg;base64,/9j/4A=="

local function with_camera(aspect, W, H, fn)
  local names = { "lua.screen", "lua.net", "lua.overlays", "main.session", "main.account", "main.site",
    "main.ui_kit.dobo", "main.paint.ui", "main.presence.here" }
  local globals = { "gui", "vmath", "msg", "html5", "resource", "image", "hash", "json", "http",
    "init", "update", "final", "on_input", "on_message" }
  local loaded, saved = {}, {}
  for _, n in ipairs(names) do loaded[n] = package.loaded[n]; package.loaded[n] = nil end
  for _, n in ipairs(globals) do saved[n] = rawget(_G, n) end
  local T = { textures = 0, focus = false, said = {}, overlay = false }
  local pass, err = pcall(function()
    local function vec(x, y, z, w) return { x = x or 0, y = y or 0, z = z or 0, w = w } end
    vmath = { vector3 = vec, vector4 = vec }
    hash = function(s) return s end
    gui = setmetatable({
      new_box_node = function() return {} end, new_text_node = function() return {} end,
      new_texture = function() T.textures = T.textures + 1; return true end,
      delete_texture = function() T.textures = T.textures - 1 end,
      set_text = function(n, s) n.text = s; T.text = n end,
      set_enabled = function(n, on) n.on = on end,
    }, { __index = function() return function() end end })
    resource = { get_text_metrics = function(_, s, o)
      local w = #s * 15
      return { width = w, height = 40 * math.ceil(w / (o and o.width or w)) }
    end }
    image = { load = function() return { width = 1000 * aspect, height = 1000, type = "rgb", buffer = "" } end }
    html5 = { run = function(js) return js == "window.__tmShot.shot" and SHOT or "" end }
    json = { decode = function(v) return v end }
    http = {}
    msg = { post = function(url, id)
      if url == "." then T.focus = id == "acquire_input_focus" end
    end }
    package.loaded["lua.screen"] = {
      ui_live = function() return { css = 1, css_w = W, css_h = H, left = 0, top = H, dpr = 1, page_dpr = 1, safe = {} } end,
      toolbar_header = function() return 60 / H end,
      press = function(a) return a.x, H - a.y end,
    }
    package.loaded["lua.net"] = { new = function()
      return { set_member = function() end, update = function() end, request = function(_, r) T.request = r end }
    end }
    package.loaded["lua.overlays"] = { any = function() return T.overlay end }
    package.loaded["main.session"] = { room = "hall", guest = function() return T.guest == true end,
      me = function(_, _, done) T.me = done end }
    T.account = { version = 1 }; package.loaded["main.account"] = T.account
    package.loaded["main.site"] = { base = function() return "http://x" end }
    T.presence = {}
    package.loaded["main.presence.here"] = T.presence
    package.loaded["main.ui_kit.dobo"] = { INK = 0, notice = function() end }
    dofile("main/gui/museum_camera.gui_script")
    local self = {}
    init(self)
    T.step = function(dt) update(self, dt) end
    T.snap = function() on_message(self, "toolbar_camera"); T.step(0.01); T.step(0.01); T.step(0.01) end
    T.answer = function(status, body) T.request.done({ outcome = status < 300 and "ok" or "failed", status = status, body = body }) end
    fn(T, self)
  end)
  for _, n in ipairs(names) do package.loaded[n] = loaded[n] end
  for _, n in ipairs(globals) do _G[n] = saved[n] end
  if not pass then error(err, 0) end
end

local MEMBER = { body = { member = { id = "m" } } }
local PHOTO = { photo = { id = "p", url = "/p.jpg" } }

test("museum camera: the card says Saving until the server answers, then leaves and frees its picture", function()
  with_camera(0.46, 390, 844, function(T, self)
    T.snap(); T.step(1)
    ok(self.card and T.focus); eq(T.textures, 1); eq(self.toast, "Saving…")
    T.me(MEMBER); T.step(5)
    eq(self.toast, "Saving…", "no answer yet")
    T.answer(201, PHOTO); T.step(0.1)
    eq(self.toast, "Saved! See it in the Photo album in your Backpack.")
    T.step(3.5); ok(self.card and not self.card.out_at, "it stays about four seconds")
    T.step(1); T.step(1)
    eq(self.card, nil); eq(T.textures, 0); eq(T.focus, false)
  end)
end)

test("museum camera: a refused upload shows its error and never Saved", function()
  with_camera(1.78, 1366, 768, function(T, self)
    T.me(MEMBER); T.step(0.1); T.snap()
    T.answer(429, {}); T.step(0.1)
    eq(self.toast, require("lua.pondphoto").ERRORS.rate_limited)
  end)
end)

test("museum camera: a press on the card is taken to its release; others pass", function()
  with_camera(1.78, 1366, 768, function(T, self)
    T.snap(); T.step(1)
    local r = self.card.rect
    local on, off = { x = r.x + 5, y = r.y + 5 }, { x = r.x - 30, y = r.y }
    local function act(p, k) return { x = p.x, y = p.y, [k] = true } end
    eq(on_input(self, "press", act(off, "pressed")), false)
    eq(on_input(self, nil, on), false)
    eq(on_input(self, "press", act(off, "released")), false)
    eq(on_input(self, "press", act(on, "pressed")), true)
    eq(on_input(self, nil, off), true)
    eq(on_input(self, "press", act(on, "released")), true)
    T.step(0.31)
    eq(self.card, nil); eq(T.textures, 0); eq(self.toast, "Saving…", "the upload is still out")
  end)
end)

test("museum camera: a new photo hides the old card first, and an old answer does not speak for it", function()
  with_camera(1, 390, 844, function(T, self)
    T.me(MEMBER); T.step(0.1); T.snap(); T.step(1)
    local first = T.request
    on_message(self, "toolbar_camera")
    eq(self.card, nil); eq(T.textures, 0); eq(self.paper.on, false)
    eq(T.presence.toolbar_photo, true)
    T.step(0.01); T.step(0.01); eq(T.presence.toolbar_photo, true)
    T.step(0.01); eq(T.textures, 1); eq(T.presence.toolbar_photo, nil)
    first.done({ outcome = "ok", status = 201, body = PHOTO }); T.step(0.1)
    eq(self.toast, "Saving…")
    T.overlay = true; T.step(0.1); T.step(0.4)
    eq(self.card, nil, "opening the Backpack puts the card away")
  end)
end)

test("museum camera: the card fits between the top bar and its words at every size", function()
  for _, s in ipairs({ { 390, 844, 0.46 }, { 1366, 768, 1.78 }, { 844, 390, 2.16 }, { 844, 390, 0.46 } }) do
    with_camera(s[3], s[1], s[2], function(T, self)
      T.snap(); T.step(1)
      local r = self.card.rect
      ok(r.y >= 60 and r.y + r.h < self.toast_y and r.x > 0 and r.x + r.w < s[1])
    end)
  end
end)

test("museum camera: a guest's photos wait, then go one by one to the first account that claims them", function()
  with_camera(1, 390, 844, function(T, self)
    local function sign_in(id)
      T.guest = id == nil
      T.account.version = T.account.version + 1
      T.step(0.1); T.me({ body = { member = id and { id = id } or nil } }); T.request = nil; T.step(0.1)
    end
    sign_in(nil)
    for _ = 1, 12 do T.snap(); T.step(1) end
    ok(self.card, "a guest sees the photo"); eq(T.request, nil, "and nothing is sent")
    ok(self.toast:find("Make an account")); eq(#self.kept, 10, "the newest ten")
    while #self.kept > 2 do table.remove(self.kept) end
    sign_in("m")
    local key = T.request.key
    T.answer(500, {}); T.step(0.1); eq(#self.kept, 2, "a failed one waits")
    sign_in("m"); eq(T.request.key, key, "and goes again under its key")
    T.answer(201, PHOTO); T.step(0.1); ok(T.request.key ~= key)
    T.answer(201, PHOTO); T.step(0.1)
    eq(#self.kept, 0); eq(self.toast, "Your 2 photos are in the Photo album in your Backpack.")
    sign_in(nil); T.snap(); T.step(1); sign_in("m"); T.answer(500, {}); T.step(0.1)
    sign_in("other"); eq(T.request.key, nil, "never to someone else"); eq(#self.kept, 0)
  end)
end)
