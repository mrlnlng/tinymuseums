-- An installed app's sign-in (plan 4.2), the app's half of GET /native/sign-in and POST /api/native/token:
-- a PKCE pair and a state, the system-browser address, the returning tinymuseums://auth link checked against
-- the state, and the exchange request. sha256(bytes) -> raw digest and random(n) -> n random bytes are
-- passed in (Defold: crypt.hash_sha256 and a secure source), so this runs under plain LuaJIT. No Defold calls.
local M = {}

M.RETURN = "tinymuseums://auth"

local B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"

-- base64url without padding (RFC 4648 section 5), in plain Lua 5.1 arithmetic (HTML5 has no bit ops).
function M.base64url(bytes)
  local out = {}
  for i = 1, #bytes, 3 do
    local a, b, c = bytes:byte(i, i + 2)
    local n = a * 65536 + (b or 0) * 256 + (c or 0)
    local chars = 2 + (b and 1 or 0) + (c and 1 or 0)
    for k = 1, chars do
      local shift = 18 - 6 * (k - 1)
      local index = math.floor(n / 2 ^ shift) % 64
      out[#out + 1] = B64:sub(index + 1, index + 1)
    end
  end
  return table.concat(out)
end

local function encode(s)
  return (s:gsub("[^A-Za-z0-9_.~-]", function(ch) return ("%%%02X"):format(ch:byte()) end))
end

local function decode(s)
  return (s:gsub("%%(%x%x)", function(h) return string.char(tonumber(h, 16)) end))
end

-- A new attempt: { verifier, challenge, state, url } for opening site_base .. "native/sign-in".
function M.start(site_base, sha256, random)
  local verifier = M.base64url(random(32)) -- 43 characters, within RFC 7636's 43-128
  local attempt = { verifier = verifier, challenge = M.base64url(sha256(verifier)), state = M.base64url(random(24)) }
  attempt.url = ("%snative/sign-in?challenge=%s&state=%s"):format(site_base, encode(attempt.challenge), encode(attempt.state))
  return attempt
end

-- The link the browser hands back. Returns the code when it is ours and carries our state, else nil, why.
function M.returned(attempt, link)
  if type(link) ~= "string" or link:sub(1, #M.RETURN + 1) ~= M.RETURN .. "?" then return nil, "not ours" end
  local query = {}
  for k, v in link:sub(#M.RETURN + 2):gmatch("([^&=]+)=([^&]*)") do query[decode(k)] = decode(v) end
  if not attempt or query.state ~= attempt.state then return nil, "state" end
  if not query.code or query.code == "" then return nil, "no code" end
  return query.code
end

-- The body of POST /api/native/token (JSON; the values are base64url, so they need no escaping).
function M.exchange_body(attempt, code)
  return ('{"code":"%s","verifier":"%s"}'):format(code, attempt.verifier)
end

return M
