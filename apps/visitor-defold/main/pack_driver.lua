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

local STYLE = "position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;" ..
  "max-width:min(420px,calc(100vw - 40px));padding:12px 16px;border-radius:12px;" ..
  "background:rgba(58,7,7,.94);color:#fdebcf;font:15px/1.4 system-ui,sans-serif;" ..
  "box-shadow:0 8px 30px rgba(0,0,0,.35);text-align:center"
-- A phone keeps the overlay inside the visible height and safe area, with 44 px buttons; a computer
-- keeps the web's original pill exactly as it was (the owner's tablet/desktop rule).
local STYLE_PHONE = "position:fixed;left:50%;bottom:calc(12px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:2147483647;" ..
  "max-width:min(420px,calc(100vw - 24px));padding:12px 16px;border-radius:12px;" ..
  "background:rgba(58,7,7,.94);color:#fdebcf;font:16px/1.4 system-ui,sans-serif;" ..
  "box-shadow:0 8px 30px rgba(0,0,0,.35);text-align:center"
local BUTTON = "font:inherit;padding:6px 14px;border-radius:8px;border:0;cursor:pointer"
local BUTTON_PHONE = "font:inherit;min-height:44px;min-width:96px;padding:10px 18px;border-radius:8px;border:0;cursor:pointer"

local function coarse()
  -- A sideways phone is the 600-tall scene: headless Chromium can report a fine pointer even with a
  -- touch context, so also take the shell's own phone shape.
  return js("(function(){return (matchMedia('(pointer: coarse)').matches||(innerWidth>innerHeight&&innerHeight<600))?'1':''})()") == "1"
end
local function style()
  return coarse() and STYLE_PHONE or STYLE
end
local function button_style()
  return coarse() and BUTTON_PHONE or BUTTON
end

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

-- Whether the viewer owns the connection now: main/gui/viewer.gui_script sets this flag when it opens
-- (before the open painting and its neighbours are requested) and clears it on close. The idle pack
-- prefetch polls it so paintings go first.
function M.viewer_busy()
  return js("(function(){return window.__tmViewerBusy?1:0})()") == "1"
end

function M.cancel(url)
  if not url or not http or not http.cancel then return false end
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

function M.download(url, path, progress, cb)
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
  end, nil, nil, { timeout = 60, report_progress = true })
  if not ok then finish(false, tostring(err)) end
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

function M.ui_progress(name, received, total, label)
  local pct = total and total > 0 and math.floor(received * 100 / total + 0.5) or nil
  local message = label or "Downloading…"
  if pct then message = message .. " " .. tostring(pct) .. "%" end
  local key = message
  if last_ui[name] == key then return end
  last_ui[name] = key
  overlay(
    "var d=document.getElementById('tm-pack');" ..
    "if(!d){d=document.createElement('div');d.id='tm-pack';d.setAttribute('role','status');" ..
    "d.style.cssText=" .. text(style()) .. ";document.body.appendChild(d);}" ..
    "d.textContent=" .. text(message) .. ";"
  )
end

function M.ui_error(name, err)
  last_ui[name] = nil
  local what = name == "pond" and "The pond" or "The room"
  overlay(
    "var d=document.getElementById('tm-pack');" ..
    "if(!d){d=document.createElement('div');d.id='tm-pack';d.setAttribute('role','alert');" ..
    "d.style.cssText=" .. text(style()) .. ";document.body.appendChild(d);}" ..
    "d.textContent='';" ..
    "var p=document.createElement('div');p.textContent=" ..
      text(what .. " could not be loaded. " .. tostring(err or "")) .. ";d.appendChild(p);" ..
    "var row=document.createElement('div');row.style.cssText='margin-top:10px;display:flex;gap:10px;justify-content:center';" ..
    "var r=document.createElement('button');r.textContent='Retry';r.style.cssText=" .. text(button_style()) .. ";" ..
    "r.onclick=function(){" .. RETRY_FLAG .. "=" .. text(name) .. "};" ..
    "var b=document.createElement('button');b.textContent='Back to the hall';b.style.cssText=" .. text(button_style()) .. ";" ..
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

-- Idle detection for the prefetch (lua/pack.lua never mounts during input). The page records the last
-- pointer/key/wheel event; the art quiet time comes from the Resource Timing entries for /pieces/,
-- which the hall streams. Both are read at a few Hz, never per frame.
function M.watch_activity()
  js("(function(){if(window.__tmIdle)return 1;var s=window.__tmIdle={last:Date.now()};" ..
    "var bump=function(){s.last=Date.now()};" ..
    "['pointerdown','pointermove','touchstart','touchmove','keydown','wheel'].forEach(function(e){" ..
    "window.addEventListener(e,bump,{passive:true,capture:true})});" ..
    "document.addEventListener('visibilitychange',bump);return 1})()")
end

function M.activity()
  local raw = js("(function(){var s=window.__tmIdle;if(!s)return '';" ..
    "var now=Date.now(),art=0,es=performance.getEntriesByType('resource');" ..
    "for(var i=0;i<es.length;i++){var e=es[i];if(e.name.indexOf('/pieces/')>=0){var t=e.responseEnd||0;if(t>art)art=t;}}" ..
    "return JSON.stringify({input:now-s.last,art:art?now-art:999999,hidden:document.hidden?1:0})})()")
  local ok, value = pcall(json.decode, raw)
  if not ok or type(value) ~= "table" then return nil end
  return value
end

return M
