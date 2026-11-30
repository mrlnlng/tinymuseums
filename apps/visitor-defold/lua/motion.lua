-- The device's reduced-motion setting, as the web player reads it with
-- matchMedia('(prefers-reduced-motion: reduce)') (18 files under apps/web/src use it). On html5 the
-- setting script asks the page; native has no media query, so tiny.reduced_motion stands in. No Defold
-- calls, so it runs under plain LuaJIT.
local M = {}

-- The JavaScript that answers "1" when motion should be held still, "" otherwise.
M.WEB_QUERY = "matchMedia('(prefers-reduced-motion: reduce)').matches?'1':''"

function M.parse(value)
  return value == true or value == "1" or value == "true" or value == "on"
end

-- The native setting, from sys.get_config_int("tiny.reduced_motion", 0).
function M.setting(value)
  return tonumber(value or 0) ~= 0
end

-- An html5 answer ("1" or ""), falling back to the native setting when html5 is false.
function M.from_web(value, fallback)
  if value == "1" or value == "" then return M.parse(value) end
  return fallback == true
end

function M.new(reduced)
  return { reduced = reduced == true }
end

function M.set(m, reduced)
  m.reduced = reduced == true
end

-- False when animation should run: fade durations shorten to nothing and idle cels hold cel 0.
function M.still(m)
  return m.reduced
end

return M
