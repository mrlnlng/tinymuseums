-- mulberry32 as the web's tests use it, via LuaJIT's bit: the same seed gives the same rolls.
local bit = require "bit"

local function imul(a, b)
  local ah, al = bit.rshift(a, 16), bit.band(a, 0xffff)
  local bh, bl = bit.rshift(b, 16), bit.band(b, 0xffff)
  return bit.tobit(al * bl + bit.lshift(bit.tobit(ah * bl + al * bh), 16))
end
local function u32(x) return x % 4294967296 end

return function(seed)
  local state = seed
  return function()
    state = u32(state + 0x6d2b79f5)
    local t = bit.tobit(state)
    t = imul(bit.bxor(t, bit.rshift(t, 15)), bit.bor(t, 1))
    t = bit.bxor(t, bit.tobit(t + imul(bit.bxor(t, bit.rshift(t, 7)), bit.bor(t, 61))))
    return u32(bit.bxor(t, bit.rshift(t, 14))) / 4294967296
  end
end
