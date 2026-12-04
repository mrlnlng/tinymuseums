-- SA-12 runtime: the guest board's requests and actions inside the Studio shell
-- (main/studio/studio.gui_script). The layout and state rules are lua/studio_guestboard.lua; this
-- file only asks /api/studio/guestboard and routes an answer through the shell's queued inbox, so
-- the same patterns as the overview hold (keep = true: a member change must not drop the answer).
local G = require "lua.studio_guestboard"

local M = {}

local function decode(body)
  local ok, value = pcall(json.decode, body or "")
  return ok and value or nil
end

local function lost(shell, status)
  if status == 401 then
    shell.view, shell.overview, shell.guestboard = "signin", nil, nil
    shell.signin_reset = true
    return true
  end
  if status == 403 then
    shell.view, shell.overview, shell.guestboard = "forbidden", nil, nil
    return true
  end
  return false
end

-- Open the section (cursor nil = newest page). `later` is studio.gui_script's queue helper.
function M.open(shell, cursor, later)
  shell.guestboard = G.new()
  shell.guestboard.cursor = type(cursor) == "string" and cursor ~= "" and cursor or nil
  shell.view, shell.section = "guestboard", "guestboard"
  shell.content_scroll = 0
  shell.notice, shell.notice_bad = nil, nil
  shell.dirty = true
  if not shell.net then return end
  shell.net:request({ path = G.path(shell.guestboard.cursor), keep = true, done = later(shell, function(r)
    local g = shell.guestboard
    if not g then return end
    if not lost(shell, r.status) then G.received(g, r.status, decode(r.body)) end
    shell.dirty = true
  end) })
end

-- Hide (soft-delete) one note. The button is disabled while the request is in flight.
function M.hide(shell, id, later)
  local g = shell.guestboard
  if not g or g.busy or not shell.net or type(id) ~= "string" or id == "" then return end
  g.busy, g.notice, g.notice_bad = id, nil, nil
  shell.dirty = true
  shell.net:request({ method = "DELETE", path = "api/studio/guestboard/" .. id, keep = true, done = later(shell, function(r)
    local g2 = shell.guestboard
    if not g2 then return end
    if not lost(shell, r.status) then G.hidden(g2, id, r.status == 200) end
    shell.dirty = true
  end) })
end

-- A guest-board hit: hide / older / newest / retry. Returns false for hits this section does not own.
function M.act(shell, h, later)
  local kind, data = G.action(h)
  if kind == "hide" then M.hide(shell, data, later)
  elseif kind == "older" then M.open(shell, shell.guestboard and shell.guestboard.nextCursor or nil, later)
  elseif kind == "newest" then M.open(shell, nil, later)
  elseif kind == "retry" then M.open(shell, shell.guestboard and shell.guestboard.cursor or nil, later)
  else return false end
  return true
end

function M.state(shell) return shell.guestboard end

return M
