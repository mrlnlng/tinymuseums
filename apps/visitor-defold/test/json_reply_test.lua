-- main/json_reply.lua. Plain LuaJIT has no json, so the engine's decoder is stubbed.
local decode = require("main.json_reply").decode

test("json reply: a value, or nil for malformed text, false and a missing body", function()
  local kept, parsed = json, { ['{"a":1}'] = { a = 1 }, ["false"] = false }
  json = { decode = function(text)
    if parsed[text] == nil then error("malformed: " .. text) end
    return parsed[text]
  end }
  local object, broken, no, missing = decode('{"a":1}'), decode("<html>"), decode("false"), decode(nil)
  json = kept
  eq(object.a, 1)
  eq(broken, nil); eq(no, nil); eq(missing, nil)
end)
