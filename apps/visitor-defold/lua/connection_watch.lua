-- Is the connection fine, slow or gone? Fed by lua/net.lua (every request's start and end) and the page's online flag;
-- main/gui/connection.gui_script shows what it says. An error page is still an answer: only silence counts. No Defold calls.
local M = {}
local mt = { __index = M }

M.OFFLINE_FLAG = 2     -- seconds the page has to say "offline"
M.LOST, M.LOST_WITHIN = 3, 30 -- this many requests in a row without an answer, within so many seconds
M.WAITING = 8          -- a request has been out this long
M.SLOW, M.QUICK = 5, 2.5 -- an answer slower / quicker than this
M.RECENT = 5           -- answers looked at; 3 slow ones make a slow connection
M.LARGE = 100000       -- a body this big takes a while on any connection
M.FORGET = 60          -- a request that never ends is let go

function M.new() return setmetatable({ state = "ok", out = {}, recent = {}, lost = 0, quick = 0 }, mt) end

function M:start(now, size)
  if (size or 0) > M.LARGE then return nil end
  local try = { at = now }
  self.out[try] = true
  return try
end

function M:finish(try, now, status)
  if not try or not self.out[try] then return end
  self.out[try] = nil
  local took = now - try.at
  if status == 0 then
    self.first_lost = self.lost > 0 and self.first_lost or now
    self.lost, self.quick = self.lost + 1, 0
    return
  end
  self.lost = 0
  self.answered = now
  self.quick = took <= M.QUICK and self.quick + 1 or 0
  table.insert(self.recent, took)
  if #self.recent > M.RECENT then table.remove(self.recent, 1) end
end

-- Returns the state now: "ok" | "slow" | "offline".
function M:update(now, online)
  if online == false then self.off_since = self.off_since or now else self.off_since = nil end
  local waiting = false
  for try in pairs(self.out) do
    if now - try.at > M.FORGET then self.out[try] = nil
    elseif now - try.at > M.WAITING then waiting = true end
  end
  local late = 0
  for _, took in ipairs(self.recent) do if took > M.SLOW then late = late + 1 end end
  local gone = self.off_since and now - self.off_since >= M.OFFLINE_FLAG
    or self.lost >= M.LOST and now - self.first_lost <= M.LOST_WITHIN

  if self.state == "offline" then
    if online ~= false and self.lost == 0 and self.answered and self.answered >= self.since then self:become("ok", now) end
  elseif gone then self:become("offline", now)
  elseif self.state == "slow" then
    if not waiting and self.quick >= 2 and self.lost == 0 then self:become("ok", now) end
  elseif waiting or late >= 3 then self:become("slow", now) end
  return self.state
end

function M:become(state, now)
  self.state, self.since, self.quick = state, now, 0
  if state == "ok" then self.recent, self.lost = {}, 0 end
end

return M
