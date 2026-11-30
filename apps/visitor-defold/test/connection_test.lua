local Connection = require "lua.connection"

test("connection: saveData and slow effective types defer optional prefetch", function()
  eq(Connection.defer({ saveData = true, effectiveType = "4g" }), true)
  eq(Connection.defer({ effectiveType = "slow-2g" }), true)
  eq(Connection.defer({ effectiveType = "2g" }), true)
  eq(Connection.defer({ effectiveType = "3g" }), true)
  eq(Connection.defer({ effectiveType = "4g" }), false)
  eq(Connection.defer({ saveData = false, effectiveType = "" }), false)
  eq(Connection.defer(nil), false)
end)
