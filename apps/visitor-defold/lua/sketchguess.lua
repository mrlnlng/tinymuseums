-- Sketch Guess's rules (sketchguess/lib/modes.ts, plan.ts, share.ts, focus.ts and the state in
-- components/SketchGuess.tsx): modes and reveal steps, round planning, scoring, streaks and the words on
-- the card. The GUI loads rounds and draws; this decides. No Defold calls.
local M = {}

local floor, max, min = math.floor, math.max, math.min

M.ROUNDS = 3
M.STARS_BY_STEP = { 3, 2, 1, 1 }
M.LAST_STEP = #M.STARS_BY_STEP
M.MAX_STARS = M.ROUNDS * M.STARS_BY_STEP[1]
M.STREAK_FOR_BONUS = 3
M.STEP_DRAW_S = 1.1
M.ROLL_S = 0.65
M.ROUND_SPREAD = 1000

M.MODE_ORDER = { "sketch", "zoom", "colour" }
M.DIFFICULTIES = { "easy", "medium", "hard" }
M.MODES = {
  sketch = { label = "Sketch", question = "Which painting is being drawn?", more = "Reveal more",
    steps = { easy = { 0.045, 0.11, 0.2, 1 }, medium = { 0.02, 0.06, 0.13, 1 }, hard = { 0.008, 0.022, 0.05, 1 } } },
  zoom = { label = "Zoom in", question = "Which painting is this a close-up of?", more = "Zoom out",
    steps = { easy = { 2.6, 1.8, 1.3, 1 }, medium = { 4, 2.6, 1.7, 1 }, hard = { 6, 4, 2.5, 1 } } },
  colour = { label = "Colour only", question = "Which painting has these colours?", more = "Sharpen",
    steps = { easy = { 0.03, 0.018, 0.009, 0 }, medium = { 0.05, 0.03, 0.015, 0 }, hard = { 0.08, 0.05, 0.025, 0 } } },
}
M.LEVEL_HINTS = { easy = "Plenty to go on", medium = "A fair challenge", hard = "Barely a clue" }

local function member(list, v) for _, x in ipairs(list) do if x == v then return true end end return false end
function M.is_mode(v) return member(M.MODE_ORDER, v) end
function M.is_difficulty(v) return member(M.DIFFICULTIES, v) end

-- The saved best for a mode and level, under the web's localStorage key names.
function M.best_key(mode, difficulty)
  local base = "tiny-museum:sketch-best"
  if mode ~= "sketch" then return base .. ":" .. mode .. ":" .. difficulty end
  return difficulty == "medium" and base or (base .. ":" .. difficulty)
end

local function shuffle(t, rng)
  for i = #t, 2, -1 do
    local j = floor(rng() * i) + 1
    t[i], t[j] = t[j], t[i]
  end
  return t
end

function M.random_round(rng) return floor((rng or math.random)() * M.ROUND_SPREAD) end

-- The server answers round k with painting k mod pool, so distinct residues are distinct paintings.
-- opts: { first, avoid = { [residue] = true }, rng }.
function M.plan(pool, count, opts)
  opts = opts or {}
  local rng, avoid = opts.rng or math.random, opts.avoid or {}
  local rounds, used = {}, {}
  if opts.first then rounds[1] = opts.first; used[opts.first % pool] = true end
  local fresh, seen = {}, {}
  for r = 0, pool - 1 do
    if not used[r] then
      if avoid[r] then seen[#seen + 1] = r else fresh[#fresh + 1] = r end
    end
  end
  shuffle(fresh, rng); shuffle(seen, rng)
  local variants = max(1, floor(M.ROUND_SPREAD / pool))
  for _, list in ipairs({ fresh, seen }) do
    for _, r in ipairs(list) do
      if #rounds >= count then break end
      rounds[#rounds + 1] = r + pool * floor(rng() * variants)
    end
  end
  return rounds
end

-- A zoomed clue lands on detail: one of the busiest third of the inner 4x4 cells of a 6x6 grid.
-- ink(x, y) gives a pixel's ink (0..255); step samples every step-th pixel, which is plenty to rank cells.
function M.pick_focus(ink, w, h, rng, step)
  step = step or 1
  local G, cells = 6, {}
  for gy = 1, G - 2 do
    for gx = 1, G - 2 do
      local x0, x1 = floor(gx * w / G), floor((gx + 1) * w / G)
      local y0, y1 = floor(gy * h / G), floor((gy + 1) * h / G)
      local weight = 0
      for y = y0, y1 - 1, step do for x = x0, x1 - 1, step do weight = weight + ink(x, y) end end
      cells[#cells + 1] = { x = (gx + 0.5) / G, y = (gy + 0.5) / G, weight = weight }
    end
  end
  local inked = {}
  for _, c in ipairs(cells) do if c.weight > 0 then inked[#inked + 1] = c end end
  table.sort(inked, function(a, b) return a.weight > b.weight end)
  local pool = #inked > 0 and inked or cells
  local n = max(1, math.ceil(#pool / 3))
  local c = pool[floor((rng or math.random)() * n) + 1]
  return { x = c.x, y = c.y }
end

-- A CSS cubic-bezier(x1, y1, x2, y2) timing function: t in [0, 1] to progress (x solved by bisection).
function M.bezier(x1, y1, x2, y2)
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  return function(t)
    if t <= 0 then return 0 elseif t >= 1 then return 1 end
    local lo, hi = 0, 1
    for _ = 1, 30 do
      local mid = (lo + hi) / 2
      if at(x1, x2, mid) < t then lo = mid else hi = mid end
    end
    return at(y1, y2, (lo + hi) / 2)
  end
end
-- .sketchbook-clue: transform 1.1s cubic-bezier(0.22, 1, 0.36, 1), filter 1.1s ease.
M.CLUE_S = 1.1
M.ZOOM_EASE = M.bezier(0.22, 1, 0.36, 1)
M.BLUR_EASE = M.bezier(0.25, 0.1, 0.25, 1)

-- share.ts shareResult on the web build: the system share sheet, else the clipboard. Async, so it leaves
-- "shared" | "cancelled" | "copied" | "failed" in window.__tmShare for the game to poll.
function M.share_js(text)
  local quoted = ("%q"):format(text):gsub("\\\n", "\\n")
  return ("window.__tmShare='';(async function(t){try{if(typeof navigator.share==='function'&&(!navigator.canShare||"
    .. "navigator.canShare({text:t})!==false)){try{await navigator.share({text:t});window.__tmShare='shared';return}"
    .. "catch(e){if(e&&e.name==='AbortError'){window.__tmShare='cancelled';return}}}"
    .. "await navigator.clipboard.writeText(t);window.__tmShare='copied'}catch(e){window.__tmShare='failed'}})(%s)"):format(quoted)
end

function M.share_text(brand, mode, difficulty, scores, bonus, url)
  local earned, parts = 0, {}
  for i, s in ipairs(scores) do
    earned = earned + s
    parts[i] = ("⭐"):rep(s) .. ("▫️"):rep(max(0, M.STARS_BY_STEP[1] - s))
  end
  local streak = bonus > 0 and (" +%d streak %s"):format(bonus, bonus == 1 and "bonus" or "bonuses") or ""
  return table.concat({
    "Guess the Painting at " .. brand,
    M.MODES[mode].label .. " · " .. difficulty,
    table.concat(parts, " "),
    ("%d/%d stars%s"):format(earned, #scores * M.STARS_BY_STEP[1], streak),
    url,
  }, "\n")
end

-- The game. Phases: choosing, loading, guessing, answered, error, done. Actions return events for the
-- GUI: { sound }, { load = round }, { save = key, value }, { quest }, { earn = { game, score } }.
local Game = {}
Game.__index = Game

-- saved: { mode, difficulty, best_streak, best = function(key) }; first: a round number already asked for.
function M.new(saved, rng, first)
  saved = saved or {}
  local g = setmetatable({
    mode = M.is_mode(saved.mode) and saved.mode or "sketch",
    difficulty = M.is_difficulty(saved.difficulty) and saved.difficulty or "medium",
    best_of = saved.best or function() return 0 end,
    best_streak = saved.best_streak or 0, best = 0,
    rng = rng or math.random, phase = "choosing", started = false,
    round_index = 1, step = 1, scores = {}, bonus = 0, streak = 0, pool = 0,
  }, Game)
  g.plan = { first or M.random_round(g.rng) }
  return g
end

function Game:round() return self.plan[self.round_index] end

function Game:earned()
  local n = 0
  for _, s in ipairs(self.scores) do n = n + s end
  return n
end
function Game:total() return self:earned() + self.bonus end

function Game:set_mode(mode)
  if self.phase ~= "choosing" or not M.is_mode(mode) then return {} end
  self.mode = mode
  return { { sound = "select" } }
end

function Game:start(level, mode)
  self.difficulty, self.mode = level, mode or self.mode
  self.started = true
  return self:load({ { save = "tiny-museum:sketch-difficulty", value = level }, { save = "tiny-museum:sketch-mode", value = self.mode },
    { track = "sketch_start" } })
end

function Game:load(ev)
  ev = ev or {}
  self.phase, self.picked, self.loaded, self.step = "loading", nil, nil, 1
  ev[#ev + 1] = { load = self:round() }
  return ev
end

-- dto: the GET /api/sketch answer for the round asked for (and its ink is ready to draw).
function Game:loaded(round, dto)
  if self.phase ~= "loading" or round ~= self:round() then return {} end
  self.pool = dto.poolSize
  if #self.plan < M.ROUNDS then self.plan = M.plan(dto.poolSize, M.ROUNDS, { first = dto.round, rng = self.rng }) end
  self.loaded = dto
  self.phase = "guessing"
  return {}
end

function Game:failed(round)
  if self.phase ~= "loading" or round ~= self:round() then return {} end
  self.phase = "error"
  return { { sound = "error" } }
end

function Game:retry() return self.phase == "error" and self:load() or {} end

-- The clue's value for the step on show: strokes drawn, magnification or blur.
function Game:clue() return M.MODES[self.mode].steps[self.difficulty][self.step] end

function Game:reveal_more()
  if self.phase ~= "guessing" then return {} end
  self.step = min(M.LAST_STEP, self.step + 1)
  return { { sound = "click" } }
end

function Game:choose(piece_id)
  if self.phase ~= "guessing" or not self.loaded then return {} end
  local correct = piece_id == self.loaded.answer.pieceId
  self.streak = correct and self.streak + 1 or 0
  if self.streak > (self.run or 0) then self.run = self.streak end
  local milestone = correct and self.streak % M.STREAK_FOR_BONUS == 0
  self.picked = piece_id
  self.scores[#self.scores + 1] = correct and M.STARS_BY_STEP[self.step] or 0
  self.earned_bonus = milestone
  if milestone then self.bonus = self.bonus + 1 end
  local ev = { { sound = milestone and "level-up" or (correct and "success" or "failure") } }
  if self.streak > self.best_streak then
    self.best_streak = self.streak
    ev[#ev + 1] = { save = "tiny-museum:sketch-streak", value = self.streak }
  end
  self.phase = "answered"
  return ev
end

function Game:next()
  if self.phase ~= "answered" then return {} end
  if self.round_index < M.ROUNDS then
    self.round_index = self.round_index + 1
    return self:load()
  end
  local key, total = M.best_key(self.mode, self.difficulty), self:total()
  self.best = max(self.best_of(key), total)
  self.phase = "done"
  local ev = { { quest = "finish-minigame" }, { track = "sketch_finish" }, { earn = { game = "sketch", score = total } } }
  if total > self.best_of(key) then ev[#ev + 1] = { save = key, value = total } end
  return ev
end

-- The longest streak not yet sent to the top 10, once; nil when there is none.
function Game:take_run()
  local run = self.run
  self.run = nil
  return run
end

function Game:play_again()
  local avoid = {}
  if self.pool > 0 then for _, r in ipairs(self.plan) do avoid[r % self.pool] = true end end
  self.plan = self.pool > 0 and M.plan(self.pool, M.ROUNDS, { avoid = avoid, rng = self.rng }) or { M.random_round(self.rng) }
  self.round_index, self.scores, self.bonus, self.started = 1, {}, 0, false
  self.phase, self.loaded, self.picked, self.step = "choosing", nil, nil, 1
  return {}
end

-- What the card says.
function Game:heading()
  if self.phase == "done" then return "Finished" end
  if self.phase == "choosing" then return "Guess the painting" end
  return ("Round %d of %d"):format(self.round_index, M.ROUNDS)
end

function Game:message()
  local spec = M.MODES[self.mode]
  if self.phase ~= "answered" or not self.loaded then return spec.question end
  local last = self.scores[#self.scores] or 0
  if last == 0 then return ("It was %s by %s"):format(self.loaded.answer.title, self.loaded.answer.artistName) end
  if self.earned_bonus then return ("%d in a row! Bonus star"):format(self.streak) end
  return ("Yes! %d %s"):format(last, last == 1 and "star" or "stars")
end

-- BunnyArtist's mood; drawing: the sketch is still being drawn in.
function Game:mood(drawing)
  if self.phase == "guessing" then return (self.mode == "sketch" and drawing) and "drawing" or "idle" end
  if self.phase == "answered" then return (self.scores[#self.scores] or 0) > 0 and "cheering" or "sad" end
  if self.phase == "done" then return self:total() >= M.MAX_STARS / 2 and "cheering" or "idle" end
  return "idle"
end

-- A choice's look once answered: right, wrong (the pick) or faded.
function Game:choice_state(piece_id)
  if self.phase ~= "answered" then return nil end
  if piece_id == self.loaded.answer.pieceId then return "right" end
  return piece_id == self.picked and "wrong" or "faded"
end

return M
