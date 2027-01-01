-- Engine binding for lua/pack.lua (Line A). Only the HTML5 bundle has excluded proxies; a native build
-- reports none, so Pack needs nothing and this module never makes a request there.
local Pack = require "lua.pack"
local Session = require "main.session"

local M = {}

local SAVE_APP = "tinymuseums"
local RETRY_FLAG = "window.__tmPackRetry"
local BACK_FLAG = "window.__tmPackBack"
local PRIORITY = 10

local function probe(line)
  if html5 then pcall(html5.run, "console.log(" .. string.format("%q", line) .. ")") end
end

local function js(src)
  if not html5 then return "" end
  local ok, value = pcall(html5.run, src)
  return ok and type(value) == "string" and value or ""
end

-- The page overlay is only for the web build. It is deliberately plain DOM: the engine canvas owns the
-- rest, and a failed pack must be retryable without a Defold GUI resource in the first download.
local function overlay(jsBody)
  js("(function(){" .. jsBody .. "})()")
end

-- The page overlay is in the museum's own palette: a cream card in the game's faces, with a 44 px
-- berry primary and a quiet secondary. It is plain DOM on purpose (no Defold GUI resource in the first
-- download), but it must still look like the museum, not like a browser error.
local CARD = "position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));" ..
  "transform:translateX(-50%);z-index:2147483647;box-sizing:border-box;" ..
  "width:min(360px,calc(100vw - 24px));padding:16px 18px;border-radius:18px;" ..
  "background:#fff1d2;color:#6d402e;border:2px solid #f3ddba;" ..
  "box-shadow:0 12px 32px rgba(58,7,7,.30);text-align:center;" ..
  "font:16px/1.35 'Sniglet',ui-rounded,system-ui,sans-serif;-webkit-tap-highlight-color:transparent"
local HEADING = "font:700 18px/1.2 'Inspiratiq','Sniglet',ui-rounded,system-ui,sans-serif;color:#c22252;margin:0 0 6px"
local BODY = "margin:0;color:#6d402e"
local TRACK = "height:8px;border-radius:999px;background:#f3ddba;margin-top:12px;overflow:hidden"
local FILL = "height:100%;width:0%;border-radius:999px;background:#c22252;transition:width .18s ease"
local ROW = "margin-top:14px;display:flex;flex-wrap:wrap;gap:10px;justify-content:center"
local PRIMARY = "font:15px/1 'Inspiratiq','Sniglet',ui-rounded,system-ui,sans-serif;text-transform:uppercase;" ..
  "letter-spacing:.04em;min-height:44px;min-width:120px;padding:0 20px;border-radius:999px;border:0;" ..
  "cursor:pointer;background:#c22252;color:#fff1d2;box-shadow:0 3px 0 #8f183c"
local SECONDARY = "font:15px/1 'Inspiratiq','Sniglet',ui-rounded,system-ui,sans-serif;text-transform:uppercase;" ..
  "letter-spacing:.04em;min-height:44px;min-width:120px;padding:0 18px;border-radius:999px;" ..
  "border:2px solid #e3bd8f;cursor:pointer;background:transparent;color:#6d402e"

local function text(value)
  return string.format("%q", tostring(value or ""))
end

-- One DOM update per whole percent (progress can fire many times per chunk).
local last_ui = {}

function M.excluded()
  if not liveupdate or not liveupdate.is_built_with_excluded_files then return false end
  return liveupdate.is_built_with_excluded_files() == true
end

function M.engine_version()
  if not sys or not sys.get_engine_info then return "" end
  local ok, info = pcall(sys.get_engine_info)
  return ok and info and info.version or ""
end

function M.decode(raw)
  return json.decode(raw)
end

function M.log(line) probe(line) end

function M.viewer_busy()
  return js("(function(){return window.__tmViewerBusy?1:0})()") == "1"
end

function M.cancel(url)
  if not url or not http or not http.cancel then return false end
  if type(url) == "table" then
    for _, part in ipairs(url) do pcall(http.cancel, part) end
    return true
  end
  local ok = pcall(http.cancel, url)
  return ok
end

function M.fetch_manifest(url, cb)
  -- The page's <base> makes these relative to the bundle, not the museum address. lua/pack.lua already
  -- cache-busted the URL (a redeployed manifest must not return a body-less 304; the engine has no
  -- cached-body path here), so request it exactly as given.
  http.request(url, "GET", function(_, _, response)
    if response.status == 200 and response.response then
      cb(response.response)
    elseif response.status == 304 then
      cb(nil, "manifest 304 without a body")
    else
      cb(nil, "manifest HTTP " .. tostring(response.status or response.error or "?"))
    end
  end)
end

function M.save_path(name)
  return sys.get_save_file(SAVE_APP, "pack-" .. name .. ".zip")
end

function M.exists(path) return sys.exists(path) == true end

function M.remove(path)
  local ok, err = pcall(os.remove, path)
  return ok and err ~= false
end

-- Defold's hash() takes a C string and stops at NUL; a zip always has NULs. Replace every NUL with 0x01
-- before the 64-bit hash. The byte count is checked separately, so this is a 64-bit corruption check
-- (the manifest also records sha256 for a future engine that can compute it).
function M.digest_file(path)
  local f = io.open(path, "rb")
  if not f then return nil, nil end
  local data = f:read("*a")
  f:close()
  if not data then return nil, nil end
  local clean = data:gsub("%z", "\1")
  return #data, hash_to_hex(hash(clean))
end

-- bytes: the pack's size from the manifest. A fixed 60 s limit failed the 15 MB pond pack on every
-- link under ~2 Mbit/s, so the room could never open there; the limit now allows 200 kbit/s.
-- url: one address, or a list of the pack's parts in order.
function M.download(url, path, progress, cb, bytes)
  local timeout = M.timeout_for(bytes)
  if type(url) == "table" then return M.download_parts(url, path, progress, cb, bytes, timeout) end
  local done = false
  local function finish(ok, err)
    if done then return end
    done = true
    cb(ok, err)
  end
  local ok, err = pcall(http.request, url, "GET", function(_, _, response)
    if done then return end
    -- report_progress calls back while the body arrives; those answers carry byte counts and no final
    -- status. The final answer carries the body, which is written to the (HTML5 virtual) file system.
    if response.status == 200 and response.response then
      local f, open_err = io.open(path, "wb")
      if not f then return finish(false, "could not save the pack: " .. tostring(open_err)) end
      f:write(response.response)
      f:close()
      return finish(true)
    end
    if response.error then return finish(false, response.error) end
    if response.status and response.status >= 400 then return finish(false, "HTTP " .. tostring(response.status)) end
    -- A server that streams with chunked transfer encoding sends no Content-Length, so Defold reports
    -- total 0 on every progress answer. The byte count, not the total, says this is progress: treating
    -- it as a network error failed the pack while the body was still arriving (and the final answer
    -- then wrote it after the state was already failed).
    if (response.status == nil or response.status == 0) and response.response == nil
      and (response.bytes_received ~= nil or response.bytes_total ~= nil) then
      progress(response.bytes_received or 0, response.bytes_total or 0)
      return
    end
    finish(false, "HTTP " .. tostring(response.status or "network error"))
  end, nil, nil, { timeout = timeout, report_progress = true })
  if not ok then finish(false, tostring(err)) end
end

-- The parts arrive in any order and are written in theirs. One that fails fails the pack; those that came stay in
-- the browser's cache for the next try.
function M.download_parts(urls, path, progress, cb, bytes, timeout)
  local got, bodies, waiting, done = {}, {}, #urls, false
  local function finish(ok, err)
    if done then return end
    done = true
    if not ok then M.cancel(urls) end
    cb(ok, err)
  end
  for i, url in ipairs(urls) do
    local ok, err = pcall(http.request, url, "GET", function(_, _, response)
      if done then return end
      if response.status == 200 and response.response then
        bodies[i], waiting = response.response, waiting - 1
        if waiting > 0 then return end
        local f, open_err = io.open(path, "wb")
        if not f then return finish(false, "could not save the pack: " .. tostring(open_err)) end
        for _, body in ipairs(bodies) do f:write(body) end
        f:close()
        return finish(true)
      end
      if not response.error and (response.status or 0) == 0 and response.bytes_received then
        got[i] = response.bytes_received
        local sum = 0
        for _, n in pairs(got) do sum = sum + n end
        return progress(sum, bytes)
      end
      finish(false, response.error or "HTTP " .. tostring(response.status or "network error"))
    end, nil, nil, { timeout = timeout, report_progress = true })
    if not ok then return finish(false, tostring(err)) end
  end
end

-- Seconds a pack download may take: 60, or its size at 200 kbit/s when that is longer.
function M.timeout_for(bytes)
  return math.max(60, math.ceil((tonumber(bytes) or 0) / 25000))
end

function M.mounted(name)
  if not liveupdate or not liveupdate.get_mounts then return false end
  local wanted = hash(name)
  for _, mount in ipairs(liveupdate.get_mounts()) do
    if mount.name == wanted then return true end
  end
  return false
end

function M.mount(name, path, cb)
  if M.mounted(name) then cb(true) return true end
  local result = liveupdate.add_mount(name, "zip:" .. path, PRIORITY, function(_, _, _, mount_result)
    local ok = mount_result == liveupdate.LIVEUPDATE_OK
    if ok then probe("TM_PACK mount " .. name) end
    cb(ok)
  end)
  if result ~= nil and result ~= liveupdate.LIVEUPDATE_OK and result ~= 0 then
    cb(false)
    return false
  end
  return true
end

-- A game opens over the hall, which stays in play while it downloads: its card can be sent away.
local GAMES = { odyssey = "The Odyssey Dash", bakery = "Icing on Top" }

function M.ui_progress(name, received, total, label)
  local pct = total and total > 0 and math.floor(received * 100 / total + 0.5) or nil
  local message = label or "Downloading…"
  if pct then message = message .. " " .. tostring(pct) .. "%" end
  local key = message
  if last_ui[name] == key then return end
  last_ui[name] = key
  local width = pct and (tostring(pct) .. "%") or "0%"
  overlay(
    "var d=document.getElementById('tm-pack');" ..
    -- A game's link shows it on the opening curtain; an error card's Try again puts that card away.
    "if(window.__tmBootPack&&window.__tmBootPack(" .. tostring(pct or 0) .. ")){if(d)d.remove();return}" ..
    "if(!d){d=document.createElement('div');d.id='tm-pack';document.body.appendChild(d);}" ..
    "if(d.getAttribute('data-mode')!=='progress'){" ..
      "d.setAttribute('data-mode','progress');d.setAttribute('role','status');" ..
      "d.setAttribute('aria-live','polite');d.style.cssText=" .. text(CARD) .. ";d.textContent='';" ..
      "var t=document.createElement('div');t.id='tm-pack-text';t.style.cssText=" .. text(BODY) .. ";d.appendChild(t);" ..
      "var k=document.createElement('div');k.style.cssText=" .. text(TRACK) .. ";" ..
      "var f=document.createElement('div');f.id='tm-pack-fill';f.style.cssText=" .. text(FILL) .. ";" ..
      "k.appendChild(f);d.appendChild(k);" ..
      (GAMES[name] and ("var row=document.createElement('div');row.style.cssText=" .. text(ROW) .. ";" ..
        "var b=document.createElement('button');b.type='button';b.textContent='Not now';" ..
        "b.style.cssText=" .. text(SECONDARY) .. ";b.onclick=function(){" .. BACK_FLAG .. "=true};" ..
        "row.appendChild(b);d.appendChild(row);") or "") ..
    "}" ..
    "var t=document.getElementById('tm-pack-text');if(t)t.textContent=" .. text(message) .. ";" ..
    "var f=document.getElementById('tm-pack-fill');if(f){f.style.width=" .. text(width) .. ";" ..
      "f.style.opacity=" .. text(pct and "1" or "0.35") .. ";}"
  )
end

function M.ui_error(name, err)
  last_ui[name] = nil
  -- err is already in the TM_PACK fail console line; the card never shows technical detail.
  local what = GAMES[name] or name == "pond" and "The pond" or "That room"
  local heading = what .. " couldn't open just yet"
  local body = "The museum is still getting things ready. Try again, or " .. (GAMES[name] and "come back to it later." or "wander back to the hall.")
  overlay(
    "var d=document.getElementById('tm-pack');" ..
    "if(!d){d=document.createElement('div');d.id='tm-pack';document.body.appendChild(d);}" ..
    "d.setAttribute('data-mode','error');d.setAttribute('role','alert');" ..
    "d.setAttribute('aria-live','assertive');d.style.cssText=" .. text(CARD) .. ";d.textContent='';" ..
    "var h=document.createElement('div');h.style.cssText=" .. text(HEADING) .. ";" ..
      "h.textContent=" .. text(heading) .. ";d.appendChild(h);" ..
    "var p=document.createElement('p');p.style.cssText=" .. text(BODY) .. ";" ..
      "p.textContent=" .. text(body) .. ";d.appendChild(p);" ..
    "var row=document.createElement('div');row.style.cssText=" .. text(ROW) .. ";" ..
    "var r=document.createElement('button');r.type='button';r.textContent='Try again';" ..
      "r.style.cssText=" .. text(PRIMARY) .. ";" ..
      "r.onclick=function(){" .. RETRY_FLAG .. "=" .. text(name) .. "};" ..
    "var b=document.createElement('button');b.type='button';b.textContent=" .. text(GAMES[name] and "Not now" or "Back to the hall") .. ";" ..
      "b.style.cssText=" .. text(SECONDARY) .. ";" ..
      "b.onclick=function(){" .. BACK_FLAG .. "=true};" ..
    "row.appendChild(r);row.appendChild(b);d.appendChild(row);"
  )
end

function M.ui_hide()
  last_ui = {}
  js("(function(){var d=document.getElementById('tm-pack');if(d)d.remove()})()")
end

-- main/pack.script polls these in update; a DOM button cannot call Lua directly.
function M.poll_retry()
  return js("(function(){var n=" .. RETRY_FLAG .. ";" .. RETRY_FLAG .. "=null;return n||''})()")
end

function M.poll_back()
  return js("(function(){var b=" .. BACK_FLAG .. ";" .. BACK_FLAG .. "=false;return b?'1':''})()") == "1"
end

return M
