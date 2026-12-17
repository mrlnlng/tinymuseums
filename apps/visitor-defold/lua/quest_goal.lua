-- The goal pill's words: the one short line for the current quest step ("Visit the paintings 1/3"),
-- read from the letters progress (lua/letters.lua) and never written back. Pure, so the native toolbar
-- (main/gui/toolbar.gui_script), the page's pill (web/engine_template.html) and the test share one answer.
local Letters = require "lua.letters"

local M = {}

-- { text, id, unread } for the active quest step, or nil when there is none to show (progress still
-- loading, no letter yet, the step is done, or the letter only sets up what comes next).
-- `id` changes with the step (the pill pops in again); `unread` is true while a letter waits unopened.
function M.goal(progress)
  if type(progress) ~= "table" or type(progress.delivered) ~= "table" then return nil end
  local letter = Letters.current_letter(progress)
  if not letter then return nil end
  local view = Letters.quest_view(progress, letter)
  if view.completed then return nil end
  local label = Letters.QUEST_LABEL[letter.condition.kind]
  if not label then return nil end
  local text = label
  if view.count and view.count > 1 then text = ("%s %d/%d"):format(label, view.done, view.count) end
  return { text = text, id = letter.id, unread = #Letters.unopened_letters(progress) > 0 }
end

-- The page's pill is told the goal through one global and a redraw call (JSON with only quotes and
-- backslashes to escape: the labels are plain words).
function M.page_js(goal)
  local value = "null"
  if goal then
    local text = goal.text:gsub("\\", "\\\\"):gsub('"', '\\"')
    value = ('{"text":"%s","id":%d,"unread":%s}'):format(text, goal.id, goal.unread and "true" or "false")
  end
  return "window.__tmQuestGoal=" .. value .. ";try{if(window.__tmQuestPillDraw)window.__tmQuestPillDraw()}catch(e){}"
end

return M
