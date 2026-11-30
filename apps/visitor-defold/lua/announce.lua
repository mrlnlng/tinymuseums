-- What the web player announces in polite live regions: the atelier's keep stamps, its loading curtain
-- and a door guide's lines (AtelierKeeps.tsx:236, AtelierLoading.tsx:17, GuideTalk.tsx:49, PondLoading.tsx).
-- On html5 the text goes into one off-screen role="status" region; native has no screen reader here, so
-- the same text is only printed. No Defold calls, so it runs under plain LuaJIT.
local M = {}

M.KEPT = "Kept"
M.SIGN_IN = "Sign in to keep what you're wearing."
M.LOADING = {
  atelier = { title = "The Costume Atelier", note = "Threading the needle" },
  leaving = { title = "Tiny Museum", note = "Back to the collection" },
  pond = { title = "Monets Lily Pond", note = "Following the forest path to the water…" },
}

function M.kept()
  return M.KEPT
end

function M.sign_in()
  return M.SIGN_IN
end

-- room: "atelier" or "pond"; leaving: the atelier's way back (AtelierLoading leaving).
function M.loading(room, leaving)
  if leaving then return M.LOADING.leaving.title, M.LOADING.leaving.note end
  local at = M.LOADING[room] or M.LOADING.atelier
  return at.title, at.note
end

-- The curtain's two lines read as one status, as its role="status" container does on the web.
function M.loading_text(room, leaving)
  local title, note = M.loading(room, leaving)
  return title .. " " .. note
end

-- GuideTalk's line, in order (one line at a time; the card's live region follows the page).
function M.guide(line)
  return line or ""
end

-- One off-screen region for the page. The inline style is the web's .sr-only box.
local REGION = "(function(){var d=document.getElementById('tm-status');if(!d){d=document.createElement('div');" ..
  "d.id='tm-status';d.setAttribute('role','status');d.setAttribute('aria-live','polite');" ..
  "d.setAttribute('aria-atomic','true');d.style.cssText='position:absolute;width:1px;height:1px;margin:-1px;" ..
  "padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0';document.body.appendChild(d)}return d})()"

-- The JavaScript that replaces the region's text with `text` ("" clears it).
function M.script(text)
  return "(function(){var d=" .. REGION .. ";d.textContent=" .. string.format("%q", text or "") .. "})()"
end

return M
