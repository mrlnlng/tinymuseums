-- The bug report (features/feedback/components/BugReportSheet.tsx, lib/bug-report.ts): its card, the
-- POST /api/bugs body with the context core bug-reports.ts keeps, and the recent errors sent along. No
-- Defold calls.
local Flow = require "lua.account_flow"
local M = {}

M.MAX_MESSAGE, M.MAX_CONTACT, M.MAX_ERRORS = 2000, 200, 10 -- core bug-report-rules.ts
M.SEND_FAILED = "Could not send that \226\128\148 try again in a moment."
M.NOTE = "Your device and browser details are sent along to help us fix it."

function M.new()
  return {
    status = "editing", error = nil,
    fields = {
      message = { text = "", placeholder = "What happened?", max = M.MAX_MESSAGE, multiline = true },
      contact = { text = "", placeholder = "Email or @handle for a reply (optional)", max = M.MAX_CONTACT },
    },
  }
end

function M.items(s)
  if s.status == "sent" then
    return {
      { kind = "title", text = "Thank you!" },
      { kind = "note", text = "We'll take a look and get it fixed." },
      { kind = "actions", buttons = { { label = "Close", action = "close", style = "pink" } } },
    }
  end
  local items = {
    { kind = "title", text = "Something not working?" },
    { kind = "textarea", field = s.fields.message, name = "message" },
    { kind = "input", field = s.fields.contact, name = "contact" },
    { kind = "note", text = M.NOTE },
  }
  if s.error then items[#items + 1] = { kind = "error", text = s.error } end
  items[#items + 1] = { kind = "actions", buttons = {
    { label = "Cancel", action = "close", style = "quiet" },
    { label = s.status == "sending" and "Sending\226\128\166" or "Send", action = "submit", style = "pink",
      disabled = s.status == "sending" or Flow.trim(s.fields.message.text) == "" },
  } }
  return items
end

function M.fields(s)
  return s.status == "sent" and {} or { s.fields.message, s.fields.contact }
end

local errors = {}

-- A script error seen this session ("hh:mm:ss message"), the last MAX_ERRORS kept, as the web's watchErrors.
function M.remember(clock, entry)
  errors[#errors + 1] = clock .. " " .. entry
  if #errors > M.MAX_ERRORS then table.remove(errors, 1) end
end

function M.errors() return errors end
function M.reset_errors() errors = {} end

local function value(v)
  local t = type(v)
  if t == "string" then return Flow.json_string(v)
  elseif t == "boolean" then return tostring(v)
  elseif t == "number" then return (v == math.floor(v) and math.abs(v) < 2 ^ 31) and ("%d"):format(v) or ("%.4g"):format(v)
  elseif t == "table" then
    local parts = {}
    for i, x in ipairs(v) do parts[i] = Flow.json_string(x) end
    return "[" .. table.concat(parts, ",") .. "]"
  end
  return "null"
end

local ORDER = { "userAgent", "inApp", "viewport", "screen", "dpr", "touch", "language", "connection", "online", "referrer", "errors" }

-- context: the keys core keeps (userAgent, viewport, screen, dpr, touch, language, ...); others are dropped.
function M.body(s, page, context)
  local parts = {}
  for _, k in ipairs(ORDER) do
    if context[k] ~= nil then parts[#parts + 1] = Flow.json_string(k) .. ":" .. value(context[k]) end
  end
  return ('{"message":%s,"contact":%s,"page":%s,"context":{%s}}'):format(
    Flow.json_string(s.fields.message.text), Flow.json_string(s.fields.contact.text), Flow.json_string(page), table.concat(parts, ","))
end

-- An action from the card: { close = true }, { request = { method, path } } (the body from M.body), or nil.
function M.act(s, action)
  if action == "close" then return { close = true } end
  if action == "submit" and s.status == "editing" and Flow.trim(s.fields.message.text) ~= "" then
    s.status, s.error = "sending", nil
    return { request = { method = "POST", path = "api/bugs" } }
  end
  return nil
end

-- The answer to POST /api/bugs. body: decoded JSON or nil. Returns "confirm" or "error".
function M.answer(s, status, body)
  if status >= 200 and status < 300 then s.status = "sent"; return "confirm" end
  s.status = "editing"
  s.error = type(body) == "table" and type(body.error) == "string" and body.error or M.SEND_FAILED
  return "error"
end

return M
