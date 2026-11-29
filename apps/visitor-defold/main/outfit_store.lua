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

return M
