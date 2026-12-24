-- Which full-screen overlays are open (the viewer, CoinFound, the guest board, a sheet, the games...), so a
-- room can stand still under them as the web's Museum.tsx isSuspended does. Each overlay calls set(name,
-- on) when it opens and closes; modules are shared across collections ([script] shared_state). No Defold calls.
local M = { open = {} }

function M.set(name, on) M.open[name] = on and true or nil end

function M.any()
  return next(M.open) ~= nil
end

-- The HUD's own settings panel (main/gui/hud.gui_script) is chrome, not a full-screen overlay: the web's
-- isSuspended does not include it, so walking keeps its state and this does not feed any(). The page's
-- sideways-phone joystick reads it to hide while the panel is open.
function M.set_hud_panel(on) M.hud_panel = on and true or nil end

-- Chrome panels that cover the room without suspending the walk state: the chat sheet. lua/joystick.lua
-- hides the joystick while it is open (the owner's "any panel/overlay" rule); it does not feed any(),
-- which would also freeze the room behind it. The minimap is persistent chrome, not a modal panel, so
-- it keeps the joystick up.
function M.set_chat(on) M.chat = on and true or nil end

-- The personal room's decorations drawer: chrome along the bottom (the room keeps running under it),
-- so it does not feed any(); the toolbar stands down while it is open (main/presence/chat.lua).
function M.set_decor(on) M.decor = on and true or nil end

-- M.toolbar_dim: the atelier's checkout keeps the toolbar up, darkened (1) or with only the backpack lit (2).

-- The pond: the fishing view's modal cards (wager picker, catch card, keepsake) and the pond's full-screen
-- sheets (bait shop, fish journal, trade, rules) cover the stage down to the bottom edge, so the toolbar
-- stands down under them (main/presence/chat.lua). The open fishing view itself keeps the bar.
function M.set_pond_fish_modal(on) M.pond_fish_modal = on and true or nil end
function M.set_pond_panel(on) M.pond_panel = on and true or nil end

return M
