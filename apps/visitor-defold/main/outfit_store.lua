-- A guest's outfit slot kept on this device. On the web build it lives where the web keeps it
-- (localStorage tm_slot:anon:outfit, as shared/lib/slots/storage.ts encodeStored writes it), so the web
-- player and this one dress a guest alike; elsewhere in the app's save file.
local Outfit = require "lua.outfit"
local Wardrobe = require "lua.wardrobe"

local M = {}
local KEY = "tm_slot:anon:outfit"

local function save_path() return sys.get_save_file("TinyMuseums", "outfit") end

-- decode: the caller's JSON decoder (null as Outfit.NULL). The doc, or nil.
function M.load(decode)
  local raw
  if html5 then
    raw = html5.run("(function(){try{return localStorage.getItem('" .. KEY .. "')||''}catch(e){return ''}})()")
  else
    local t = sys.load(save_path())
    raw = t and t.json
  end
  local stored = raw and raw ~= "" and decode(raw) or nil
  if type(stored) ~= "table" or type(stored.version) ~= "number" then return nil end
  return Outfit.upgrade(stored.version, stored.doc)
end

function M.save(doc)
  local raw = Wardrobe.body(doc):sub(1, -2) .. ',"dirty":true}'
  if html5 then
    html5.run("(function(){try{localStorage.setItem('" .. KEY .. "','" .. raw .. "')}catch(e){}})()")
  else
    sys.save(save_path(), { json = raw })
  end
end

-- The atelier's "seen" flags under the web's keys: localStorage ('1'), or sessionStorage when `session`.
-- Off the web, kept in the save file, or for the session only.
local session_flags = {}
local function flags_path() return sys.get_save_file("TinyMuseums", "flags") end
function M.flag(key, session)
  if html5 then
    local store = session and "sessionStorage" or "localStorage"
    return html5.run("(function(){try{return " .. store .. ".getItem('" .. key .. "')||''}catch(e){return ''}})()") ~= ""
  end
  if session then return session_flags[key] == true end
  return sys.load(flags_path())[key] == true
end

function M.set_flag(key, session)
  if html5 then
    local store = session and "sessionStorage" or "localStorage"
    return html5.run("(function(){try{" .. store .. ".setItem('" .. key .. "','1')}catch(e){}})()")
  end
  if session then session_flags[key] = true; return end
  local t = sys.load(flags_path())
  t[key] = true
  sys.save(flags_path(), t)
end

return M
