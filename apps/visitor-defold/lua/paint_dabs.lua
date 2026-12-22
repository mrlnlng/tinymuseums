-- The palette panel on the painting screen: round dabs of color in a grid that scrolls by whole rows, a "+" last.
local M = {}
M.CELL = 44
M.DAB = 32

function M.shape(w, h, count)
  local cols = math.max(1, math.floor(w / M.CELL))
  local rows = math.max(1, math.floor(h / M.CELL))
  local total = math.ceil((count + 1) / cols)
  return cols, rows, math.max(0, total - rows)
end

-- count colors plus the "+" (index count + 1) in a w x h box; cells = the visible { x, y, w, h, index }.
function M.layout(w, h, count, scroll)
  local cols, rows, max_scroll = M.shape(w, h, count)
  scroll = math.max(0, math.min(max_scroll, scroll or 0))
  local cells, x0 = {}, (w - cols * M.CELL) / 2
  for index = scroll * cols + 1, math.min(count + 1, (scroll + rows) * cols) do
    local at = index - 1 - scroll * cols
    cells[#cells + 1] = { x = x0 + (at % cols) * M.CELL, y = math.floor(at / cols) * M.CELL, w = M.CELL, h = M.CELL, index = index }
  end
  return { cells = cells, cols = cols, rows = rows, scroll = scroll, max_scroll = max_scroll }
end

-- The scroll nearest to `scroll` that shows dab `index`.
function M.reveal(index, w, h, count, scroll)
  local cols, rows, max_scroll = M.shape(w, h, count)
  local row = math.floor((index - 1) / cols)
  return math.max(0, math.min(max_scroll, math.max(row - rows + 1, math.min(row, scroll or 0))))
end

return M
