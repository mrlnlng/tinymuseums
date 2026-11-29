-- hall/components/CoinFound.tsx: the card shown when the hidden coin is found. Layout in CSS px, y down,
-- from styles/museum.css .coin-found*: a stage the screen's width, 1668:2388, centred, everything placed
-- in shares of it (font sizes in cqw, of its width). No Defold calls.
local M = {}

M.BACKGROUND = 0xf8deba
M.TITLE, M.TITLE_COLOR = "You found a coin!", 0x763719
M.CODE, M.CODE_COLOR = { 'Use "tinymuseum"', "for 2$ OFF your order" }, 0x8c593c
M.URN_ASPECT, M.URN_ALPHA = 821 / 1299, 0.45
M.COIN_ASPECT = 543 / 540
M.FADE, M.SPIN = 0.22, 0.7

function M.layout(W, H)
  local sw = W
  local sh = sw * 2388 / 1668
  local sx, sy = 0, (H - sh) / 2
  local L = { stage = { x = sx, y = sy, w = sw, h = sh } }
  local uw = 1.157 * sw
  L.urn = { x = sx + 0.165 * sw, y = sy + 0.252 * sh, w = uw, h = uw / M.URN_ASPECT }
  L.title_font = 0.097 * sw
  L.title = { x = sx, y = sy + 0.084 * sh, w = sw, h = L.title_font }       -- line-height 1
  L.code_font = 0.064 * sw
  L.code_line = 1.1 * L.code_font
  L.code = { x = sx + 0.17 * sw, y = sy + 0.176 * sh, w = sw * (1 - 0.34), h = 2 * L.code_line }
  local cw = 0.626 * sw
  L.coin = { x = sx + 0.197 * sw, y = sy + 0.305 * sh, w = cw, h = cw / M.COIN_ASPECT }
  return L
end

-- motion's spring (bounce 0.35, 0.7 s) as a damped curve: 0 -> 1 with one overshoot.
function M.spring(t)
  if t >= M.SPIN then return 1 end
  local x = t / M.SPIN
  return 1 - math.exp(-6 * x) * math.cos(1.6 * math.pi * x) * (1 - x)
end

return M
