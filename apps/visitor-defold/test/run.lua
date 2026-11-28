-- Runs every test/*_test.lua under plain LuaJIT from the project root: luajit test/run.lua <files...>
package.path = "./?.lua;" .. package.path

local passed, failed = 0, 0
function test(name, fn)
  local ok, err = pcall(fn)
  if ok then passed = passed + 1 else
    failed = failed + 1
    print("FAIL " .. name .. "\n  " .. tostring(err))
  end
end
function eq(actual, expected, msg)
  if actual ~= expected then
    error((msg and msg .. ": " or "") .. "expected " .. tostring(expected) .. ", got " .. tostring(actual), 2)
  end
end
function ok(cond, msg)
  if not cond then error(msg or "assertion failed", 2) end
end
function near(actual, expected, tol, msg)
  if math.abs(actual - expected) > (tol or 1e-9) then
    error((msg and msg .. ": " or "") .. "expected " .. tostring(expected) .. ", got " .. tostring(actual), 2)
  end
end

for _, file in ipairs(arg) do dofile(file) end
print(("%d passed, %d failed"):format(passed, failed))
os.exit(failed == 0 and 0 or 1)
