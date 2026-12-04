-- The AdminTools overlay (apps/web/src/shared/components/AdminTools.tsx): its three rows, labels,
-- disabled states, two-tap confirmations, notes and the reply shapes its calls answer with.
-- main/gui/hud.gui_script draws it and sends the requests; no Defold calls here.
local M = {}

M.STAMPS = 1000 -- ADMIN_STAMPS in apps/web/src/shared/lib/admin-mode.ts
M.STAMPS_TEXT = string.format("%d,%03d", math.floor(M.STAMPS / 1000), M.STAMPS % 1000)
M.OFF_KEY = "tm_admin_off" -- the browser's own switch, shared with the web page

-- The three server-backed admin actions. The web's store.ts sends exactly these.
M.REQ = {
  unlock = { method = "POST", path = "api/wallet/admin" },
  closet = { method = "POST", path = "api/rooms/closet" },
  undo = { method = "DELETE", path = "api/wallet/admin" },
}

M.NOTE_OFF = "You are playing as anyone else would."
M.NOTE_CONFIRM = "Takes back everything unlocked and the admin stamps, and starts your room over in the closet."
M.NOTE_GUEST = "Sign in first; everything is added to your account."
M.NOTE_DONE = "Everything is yours. Find it in Decorate and the wardrobe."
M.NOTE_ERROR = "That did not work just now."
M.NOTE_DEFAULT = "Every room item, wallpaper, costume and character, free. Spend the stamps knocking your room through."

M.LABEL_UNLOCK = "Unlock everything + " .. M.STAMPS_TEXT .. " stamps"

-- AdminTools.tsx's "Open the studio" anchor is `/studio`, whose page applies the owner check. The game
-- Studio is /museum/studio and needs the artist cookie; an installed app has none, so it opens the web
-- page instead. Join the site base with exactly one slash: a configured base such as
-- http://localhost:3000 has no trailing one.
function M.studio_url(base)
  if type(base) ~= "string" or base == "" then return nil end
  return (base:gsub("/+$", "")) .. "/studio"
end

function M.new()
  return { state = "idle", closet = "idle", leaving = "idle", view = 0, off = false }
end

-- Opening the panel is a new AdminTools mount on the web: SettingsMenu only renders it while open
-- (`{isOpen ? <div className="settings-panel"> ... <AdminTools /> : null}`), so a half-finished
-- confirmation, an "Everything is yours" note and an error label must not survive a close and reopen.
-- view also lets an answer asked for before the reopen leave the fresh panel alone.
function M.reopen(a)
  a.view = (a.view or 0) + 1
  a.state, a.closet, a.leaving = "idle", "idle", "idle"
end

-- AdminTools.tsx's rows for the state it is in: labels, disabled and the two-tap confirm, and the note.
function M.rows(a, member)
  if a.off then return { { id = "on", label = "Turn admin mode back on" } }, M.NOTE_OFF end
  local note = a.leaving == "confirm" and M.NOTE_CONFIRM
    or not member and M.NOTE_GUEST
    or a.state == "done" and M.NOTE_DONE
    or a.state == "error" and M.NOTE_ERROR
    or M.NOTE_DEFAULT
  local again = { working = "Starting over…", confirm = "Tap again: your room resets", error = "That did not work; try again" }
  local leave = { working = "Turning off…", confirm = "Tap again: unlocks and room reset", error = "That did not work; try again" }
  return {
    { id = "studio", label = "Open the studio" },
    { id = "unlock", label = a.state == "working" and "Unlocking…" or M.LABEL_UNLOCK,
      disabled = not member or a.state == "working" },
    { id = "closet", label = again[a.closet] or "Start over in the closet",
      disabled = not member or a.closet == "working", confirming = a.closet == "confirm" },
    { id = "leave", label = leave[a.leaving] or "Turn off admin mode",
      disabled = a.leaving == "working", confirming = a.leaving == "confirm" },
  }, note
end

local function string_array(t)
  if type(t) ~= "table" then return false end
  for _, v in ipairs(t) do if type(v) ~= "string" then return false end end
  return true
end

local function number_map(t)
  if type(t) ~= "table" then return false end
  for _, v in pairs(t) do if type(v) ~= "number" then return false end end
  return true
end

-- store.ts isBuyReply: the wallet body unlockEverything/undoAdminUnlock must answer with.
function M.wallet_reply(body)
  return type(body) == "table"
    and type(body.balance) == "number"
    and string_array(body.items)
    and number_map(body.bait)
end

-- startOverInCloset: { slug } with a string slug, or nil.
function M.closet_reply(body)
  if type(body) == "table" and type(body.slug) == "string" then return body.slug end
  return nil
end

return M
