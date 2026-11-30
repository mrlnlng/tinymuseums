-- When optional prefetch should wait for a cheaper moment, as apps/web/src/shared/lib/connection.ts
-- deferPrefetch(): a metered connection (saveData) or a slow one (slow-2g, 2g, 3g). The game's optional
-- prefetch is the NPC sheet warmed a screen ahead of its sprite; music and art the visitor is about to
-- see are never deferred. No Defold calls, so it runs under plain LuaJIT.
local M = {}

local SLOW = { ["slow-2g"] = true, ["2g"] = true, ["3g"] = true }

-- info: { saveData (boolean), effectiveType (string) }, as navigator.connection reports it.
function M.defer(info)
  if type(info) ~= "table" then return false end
  if info.saveData == true or info.saveData == "1" or info.saveData == 1 then return true end
  return SLOW[info.effectiveType] == true
end

-- The JavaScript that answers the Network Information API as JSON (empty connection off the web).
M.WEB_QUERY = "(function(){var c=navigator.connection||{};" ..
  "return JSON.stringify({saveData:c.saveData===true,effectiveType:c.effectiveType||''})})()"

return M
