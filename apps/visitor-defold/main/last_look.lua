-- What the visitor's character wore last on this device, so the next visit can fetch and stand that one from the
-- start, before the server has said who they are: { kind, costume, bow, top, shoes }. web/engine_template.html reads
-- the same key to fetch its files beside the game.
local M = {}
local KEY = "tm.look"
local FIELDS = { "kind", "costume", "bow", "top", "shoes" }
local kept -- false: none

local function clean(t)
  if type(t) ~= "table" or type(t.kind) ~= "string" then return nil end
  local look = {}
  for _, f in ipairs(FIELDS) do if type(t[f]) == "string" and t[f]:match("^[%w%-]+$") then look[f] = t[f] end end
  return look.kind and look or nil
end

local function path() return sys.get_save_file("TinyMuseums", "look") end

function M.get()
  if kept == nil then
    local t
    if html5 then
      local ok, value = pcall(json.decode, html5.run("(function(){try{return localStorage.getItem('" .. KEY .. "')||''}catch(e){return ''}})()"))
      t = ok and value or nil
    else t = sys.load(path()) end
    kept = clean(t) or false
  end
  return kept or nil
end

function M.set(look)
  local new, old = clean(look), M.get()
  if not new then return end
  local same = old ~= nil
  for _, f in ipairs(FIELDS) do same = same and old[f] == new[f] end
  if same then return end
  kept = new
  if html5 then html5.run("(function(){try{localStorage.setItem('" .. KEY .. "','" .. json.encode(new) .. "')}catch(e){}})()")
  else sys.save(path(), new) end
end

return M
