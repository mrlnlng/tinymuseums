-- The room's draft while its owner decorates (PersonalRoom.tsx apply, undo, sendDraft, saveNow,
-- saveSoon, done): every change is kept for undo, saved 0.7 s after the last one with the draft's
-- version, retried with backoff while offline, and published on Done once nothing is left to save.
-- The caller moves time on with update(dt) and does the requests: `send(placements, version, reply)`
-- and `publish(version, reply)`, where reply(status, body) takes the HTTP status (0 offline) and the
-- decoded body. No Defold calls.
local Decorate = require "lua.decorate"

local M = {}
local HISTORY_LIMIT, AUTOSAVE, RETRY = 40, 0.7, { 2, 4, 8, 15, 30 }
M.LABELS = { saved = "Saved", saving = "Saving...", unsaved = "Not saved yet", offline = "Offline, will retry" }
M.SIGNED_ELSEWHERE = "You signed in as someone else in another tab. Reload this page to keep decorating."
M.CHANGED_ELSEWHERE = "Your room was changed in another tab, so this shows the newest version."

function M.new(draft, version)
  return { draft = draft, saved = draft, version = version, history = {}, state = "saved", attempt = 0 }
end

function M.dirty(s) return not Decorate.samePlacements(s.draft, s.saved) end

local function schedule(s, delay) s.timer = delay end

function M.apply(s, next)
  s.history[#s.history + 1] = s.draft
  if #s.history > HISTORY_LIMIT then table.remove(s.history, 1) end
  s.draft = next
  s.changed = true
  if M.dirty(s) then
    if s.state ~= "offline" then s.state = "unsaved" end
    s.attempt = 0
    schedule(s, AUTOSAVE)
  end
end

-- A change that is not undone (another tab's draft, a mess cleaned away); saved like any other.
function M.replace(s, next)
  s.draft = next
  s.changed = true
  if M.dirty(s) then
    if s.state ~= "offline" then s.state = "unsaved" end
    s.attempt = 0
    schedule(s, AUTOSAVE)
  end
end

-- A paid-for clean: undo never brings the thing back.
function M.forget(s, id)
  for i, entry in ipairs(s.history) do
    local kept = {}
    for _, p in ipairs(entry) do if p.id ~= id then kept[#kept + 1] = p end end
    s.history[i] = kept
  end
end

function M.undo(s)
  if #s.history == 0 then return false end
  s.draft = table.remove(s.history)
  s.changed = true
  if M.dirty(s) then schedule(s, AUTOSAVE) end
  return true
end

-- Back online (the page's `online` event): save at once instead of waiting out the backoff.
function M.online(s)
  if M.dirty(s) and not s.inflight then schedule(s, 0) end
end

-- The server's answer to a draft save of `sent`. Returns saved | conflict | rejected | failed | offline.
function M.saved(s, sent, status, body)
  body = type(body) == "table" and body or {}
  local version = type(body.version) == "number" and body.version or nil
  if status >= 200 and status < 300 then
    s.saved, s.version = sent, version
    s.state = Decorate.samePlacements(s.draft, sent) and "saved" or "unsaved"
    return "saved"
  end
  if status == 0 then s.state = "offline"; return "offline" end
  if status == 409 and body.error == "conflict" and type(body.draft) == "table" then
    s.version, s.saved = version, body.draft
    -- Our own earlier save landed even though its reply was lost.
    if Decorate.samePlacements(body.draft, sent) then
      s.state = Decorate.samePlacements(s.draft, sent) and "saved" or "unsaved"
      return "saved"
    end
    s.draft, s.history, s.changed = body.draft, {}, true
    s.state, s.notice = "saved", M.CHANGED_ELSEWHERE
    return "conflict"
  end
  if status == 409 then s.state, s.notice = "unsaved", M.SIGNED_ELSEWHERE; return "failed" end
  local reason = type(body.reason) == "string" and body.reason or type(body.error) == "string" and body.error or nil
  if status == 400 then
    -- Put back only the thing the server refused; everything else stays.
    s.draft = Decorate.withoutRejected(s.draft, s.saved, type(body.id) == "string" and body.id or nil)
    s.changed, s.notice = true, Decorate.reasonLabel(reason)
    s.state = M.dirty(s) and "unsaved" or "saved"
    return "rejected"
  end
  local busy = status == 429 or status >= 500
  s.state = busy and "offline" or "unsaved"
  if not busy then s.notice = Decorate.reasonLabel(reason) end
  return busy and "offline" or "failed"
end

local function save(s, send)
  s.inflight = true
  s.state = "saving"
  local sent = s.draft
  send(sent, s.version, function(status, body)
    s.inflight = false
    local result = M.saved(s, sent, status, body)
    if result == "offline" and M.dirty(s) then
      schedule(s, RETRY[math.min(s.attempt + 1, #RETRY)])
      s.attempt = s.attempt + 1
    elseif result == "saved" or result == "rejected" then
      s.attempt = 0
      if M.dirty(s) then schedule(s, 0) end
    end
    if s.publishing and result ~= "saved" and result ~= "rejected" then
      s.publishing = false
      s.finished = { ok = false, why = result }
      if result == "offline" then
        s.notice = "Your room could not be saved: you seem to be offline. Your changes are kept here; press Done again once you are back."
      end
    end
  end)
end

-- Done: save what is left, then publish (PersonalRoom.tsx done). s.finished = { ok, why, stay } when
-- over. `stay` publishes quietly and keeps decorating (each clean, kept as it finishes); one asked for
-- while another publish runs follows it.
function M.finish(s, stay)
  if s.publishing then
    if stay then s.again = true end
    return
  end
  s.publishing, s.finished, s.stay = true, nil, stay
  if not stay then s.notice = nil end
  if M.dirty(s) and not s.inflight then schedule(s, 0) end
end

function M.update(s, dt, send, publish)
  if s.again and not s.publishing then s.again = nil; M.finish(s, true) end
  if s.timer then
    s.timer = s.timer - dt
    if s.timer <= 0 and not s.inflight then
      s.timer = nil
      if M.dirty(s) then save(s, send) end
    end
  end
  if s.publishing and not s.inflight and not s.publish_sent and not M.dirty(s) then
    s.publish_sent = true
    publish(s.version, function(status, body)
      s.publish_sent, s.publishing = false, false
      body = type(body) == "table" and body or {}
      if status >= 200 and status < 300 then
        s.finished = { ok = true, stay = s.stay }
      elseif status == 0 then
        s.notice = "Your room could not be saved: you seem to be offline. Press Done again once you are back."
        s.finished = { ok = false, why = "offline" }
      elseif status == 409 then
        local reason = body.reason or body.error
        s.notice = reason == "member_mismatch" and M.SIGNED_ELSEWHERE or "Your room was changed in another tab. Reopen Decorate to see the newest version."
        s.finished = { ok = false, why = "conflict" }
      else
        s.notice = Decorate.reasonLabel(type(body.reason) == "string" and body.reason or body.error)
        s.finished = { ok = false, why = "failed" }
      end
    end)
  end
end

-- The draft as JSON for PUT /api/rooms/<slug>/draft (Defold's json.encode writes an empty list as {}).
local FIELDS = { "id", "kind", "ref", "zone", "x", "y", "on", "flip" }
local function value(v)
  if type(v) == "number" then return (string.format("%.10g", v)) end
  if type(v) == "boolean" then return tostring(v) end
  return '"' .. tostring(v):gsub('[%c"\\]', function(c) return string.format("\\u%04x", c:byte()) end) .. '"'
end
function M.encode(placements, version)
  local items = {}
  for i, p in ipairs(placements) do
    local parts = {}
    for _, k in ipairs(FIELDS) do
      if p[k] ~= nil then parts[#parts + 1] = '"' .. k .. '":' .. value(p[k]) end
    end
    items[i] = "{" .. table.concat(parts, ",") .. "}"
  end
  local body = '{"placements":[' .. table.concat(items, ",") .. "]"
  if version ~= nil then body = body .. ',"version":' .. value(version) end
  return body .. "}"
end

return M
