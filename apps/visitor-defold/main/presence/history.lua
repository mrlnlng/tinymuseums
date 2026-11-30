-- Each room's recent chat for this tab (chat-history.ts), kept in the Lua state across rooms and, on the
-- web build, in sessionStorage under the web's key, so a reload in the same tab keeps it too.
local Chat = require "lua.presence_chat"
local Wire = require "lua.presence_wire"

local storage = html5 and {
  get = function(key)
    local raw = html5.run(("(function(){try{return sessionStorage.getItem(%s)||''}catch(e){return ''}})()"):format(Wire.quote(key)))
    if raw == "" then return nil end
    local ok, list = pcall(json.decode, raw)
    return ok and list or nil
  end,
  set = function(key, value)
    html5.run(("try{sessionStorage.setItem(%s,%s)}catch(e){}"):format(Wire.quote(key), Wire.quote(value)))
  end,
} or nil

local M = Chat.store(storage)

function M.now() return socket.gettime() * 1000 end

return M
