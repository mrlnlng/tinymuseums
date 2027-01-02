local M = {}

-- A JSON reply's value; nil for malformed text, a missing body, null or false.
function M.decode(body)
  local ok, value = pcall(json.decode, body or "")
  return ok and value or nil
end

return M
