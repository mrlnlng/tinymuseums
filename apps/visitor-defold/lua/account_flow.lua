-- The account sheet (features/account/components/AccountSheet.tsx): which card shows, its rows, the request
-- each button makes and what each answer does. main/sheets/sheets.gui_script draws the rows and runs the
-- requests. native: an installed app, whose guests sign in and sign up in the system browser (the server
-- keeps sign-in and sign-up browser only: contracts/INVENTORY.md "Installed apps"). No Defold calls.
local Sheet = require "lua.sheet"
local M = {}

M.FAILED = "Couldn't do that \226\128\148 try again in a moment."
M.PASSWORD_FAILED = "That didn't work \226\128\148 check the current password, and make the new one 8\226\128\14772 characters."
M.WEAK_PASSWORD = "That password is too common \226\128\148 try a longer one."
M.DELETE_FAILED = "That password doesn't match."
M.SIGN_IN_FAILED = "That email and password don't match."
M.EMAIL_TAKEN = "That email already has an account \226\128\148 sign in instead."
M.SIGN_UP_INVALID = "Use a real email and a password of 8\226\128\14772 characters."
M.AGE = "You need to be 13 or older to make an account. You can keep exploring as a guest."
M.AGE_CHOOSE = "Choose your birth month and year."
M.FORGOT_SENT = "If that email has an account, a reset link is on its way."
M.RESEND_SENT = "Confirmation email sent \226\128\148 check your inbox."
M.RESEND_LIMITED = "Try again in a bit."
M.NEWS_UNVERIFIED = "Confirm your email first."
M.EMAIL_CHANGED = "Check your new inbox."
M.EMAIL_PASSWORD_FAILED = "That password doesn't match."
M.EMAIL_INVALID = "Use a real email address."
M.NAME_ERRORS = {
  length = "Use 2\226\128\14720 characters.",
  characters = "Use letters, numbers, spaces and ' - . _ only.",
  contact = "Names can't hold web addresses or phone numbers.",
  reserved = "That name is kept for the museum \226\128\148 try another.",
  blocked = "That name isn't allowed \226\128\148 try another.",
  failed = M.FAILED,
}
M.IN_BROWSER = "You'll finish in your browser, then come back here."
M.WARNING = "Some of your saved things haven't reached the server yet \226\128\148 continuing would lose them."

-- The rows the newer cards need, in lua/sheet.lua's box heights.
Sheet.H.check, Sheet.H.toggle, Sheet.H.verify, Sheet.H.row = 22, 34, 20, 44

-- core presence/names.ts: a device's generated name.
M.ADJECTIVES = {
  "Velvet", "Gilded", "Tiny", "Sleepy", "Dappled", "Lacquered", "Mossy", "Rosy",
  "Quiet", "Painted", "Dusty", "Golden", "Silver", "Amber", "Ivory", "Cobalt",
  "Crimson", "Sage", "Peachy", "Minty", "Lilac", "Honey", "Plum", "Cozy",
  "Gentle", "Curious", "Dreamy", "Wandering", "Twinkly", "Glossy", "Speckled", "Marbled",
  "Inky", "Chalky", "Dewy", "Misty", "Sunny", "Breezy", "Fuzzy", "Fluffy",
  "Little", "Merry", "Jolly", "Bashful", "Humble", "Patient", "Clever", "Brave",
  "Bright", "Shy", "Sparkly", "Starry", "Moonlit", "Woven", "Pressed", "Tinted",
  "Pearly", "Rustic", "Snowy", "Toasty", "Sugared", "Polished", "Buttery", "Petite",
}
M.NOUNS = {
  "Easel", "Teacup", "Pigment", "Plinth", "Gouache", "Sketchbook", "Frame", "Palette",
  "Muse", "Canvas", "Crayon", "Pastel", "Charcoal", "Inkwell", "Quill", "Chisel",
  "Mosaic", "Fresco", "Tapestry", "Etching", "Doodle", "Portrait", "Vase", "Teapot",
  "Locket", "Ribbon", "Button", "Thimble", "Spool", "Bonnet", "Brooch", "Cameo",
  "Pedestal", "Lantern", "Postcard", "Marble", "Atelier", "Sketch", "Swatch", "Bauble",
  "Trinket", "Teaspoon", "Biscuit", "Macaron", "Croissant", "Muffin", "Bunny", "Kitten",
  "Otter", "Sparrow", "Moth", "Snail", "Hedgehog", "Duckling", "Fawn", "Mouse",
  "Owl", "Robin", "Magpie", "Squirrel", "Pinecone", "Acorn", "Clover", "Daisy",
}

function M.name_from_seed(seed)
  return M.ADJECTIVES[seed % 64 + 1] .. " " .. M.NOUNS[math.floor(seed / 64) % 64 + 1]
end

local function field(placeholder, opts)
  local f = { text = "", placeholder = placeholder }
  for k, v in pairs(opts or {}) do f[k] = v end
  return f
end

-- seed: this device's name seed (nil until presence makes one). alone: the presence save's Walk alone.
-- home: opened by the house while signed out (HomeSignIn.tsx): the room notice before the sign-in form.
function M.new(native, mode, seed, alone, home)
  return {
    native = native, mode = mode or "sign-in", view = "menu", member = nil, loading = true, seed = seed,
    walk_alone = alone == true, home = home == true, from_home = home == true,
    name = nil, busy = false, error = nil, notice = nil, balance = nil, pending = nil, pending_writes = 0,
    news_opt_in = false,
    fields = {
      email = field("Email", { keyboard = "email", autocomplete = "email", max = 320 }),
      password = field("Password", { secret = true, max = 128 }),
      name = field("Your name in the museum", { max = 40 }),
      current = field("Current password", { secret = true, max = 128 }),
      next = field("New password", { secret = true, max = 128 }),
      delete = field("Your password", { secret = true, max = 128 }),
      new_email = field("New email", { keyboard = "email", autocomplete = "email", max = 320 }),
      email_password = field("Your password", { secret = true, max = 128 }),
      month = field("Birth month (1\226\128\14712)", { keyboard = "number", max = 2 }),
      year = field("Birth year", { keyboard = "number", max = 4 }),
    },
  }
end

local function note(text) return { kind = "note", text = text } end
local function btn(label, action, style, disabled) return { label = label, action = action, style = style or "pink", disabled = disabled } end
local function walk(s) return { kind = "walk", text = "Walk alone", alone = s.walk_alone, action = "walk_alone" } end

local function legal()
  return { kind = "note", legal = true,
    text = "By making an account you agree to our Privacy and Terms.",
    runs = {
      { text = "By making an account you agree to our ", font = "body" },
      { text = "Privacy", font = "body", action = "privacy" },
      { text = " and ", font = "body" },
      { text = "Terms", font = "body", action = "terms" },
      { text = ".", font = "body" },
    } }
end

local function name_note(s, guest)
  local name = guest and s.seed and M.name_from_seed(s.seed) or s.name
  if not name then return nil end
  -- AccountSheet draws the name in <strong>, so it is split out and drawn bold.
  return { kind = "note_name", prefix = "In the museum you're ", name = name,
    suffix = guest and ". With an account you can choose your own name." or "." }
end

local function push(list, item) if item then list[#list + 1] = item end end

-- The card's rows for sheet.layout, top to bottom. Buttons carry the action they send to M.act.
function M.items(s)
  local F, items = s.fields, {}
  if s.loading then
    push(items, { kind = "title", text = "Your account" })
    return items
  end
  if s.pending then
    -- AccountSheet's DIRTY_WARNING card before a sign-out or delete with writes still out.
    push(items, { kind = "title", text = "Not saved yet" })
    push(items, note(M.WARNING))
    push(items, { kind = "actions", buttons = { btn("Cancel", "cancel_pending", "quiet"), btn("Continue anyway", "continue_pending", "pink") } })
    return items
  end
  if not s.member then
    local create = s.mode == "create"
    if s.view == "forgot" then
      push(items, { kind = "title", text = "Reset your password" })
      push(items, note("Enter the email you signed up with. If it has an account, we'll send a reset link."))
      push(items, { kind = "input", field = F.email, name = "email" })
      if s.notice then push(items, note(s.notice)) end
      if s.error then push(items, { kind = "error", text = s.error }) end
      push(items, { kind = "actions", buttons = { btn("Cancel", "sign_in", "quiet", s.busy), btn("Send reset link", "submit", "pink", s.busy) } })
      push(items, { kind = "switch", text = "Back to sign in", action = "sign_in", in_form = true })
      return items
    end
    if s.view == "too_young" then
      push(items, { kind = "title", text = "You can keep exploring as a guest" })
      push(items, note("You don't need an account to wander the halls, look at the art or sit by the pond. Your character and name stay on this device."))
      push(items, { kind = "actions", buttons = { btn("Back to the museum", "close", "pink") } })
      return items
    end
    if s.home and not create then
      -- HomeSignIn.tsx "home": the room notice, then the sign-in form.
      push(items, { kind = "title", text = "Sign in to get your own room" })
      push(items, note("Your room is a cozy corner of the museum for the things you collect. Sign in or make an account to open it."))
      push(items, { kind = "actions", buttons = { btn("Open account", "open_account", "pink") } })
      push(items, { kind = "switch", text = "Back to the museum", action = "close" })
      return items
    end
    push(items, { kind = "title", text = create and "Create account" or "Sign in" })
    push(items, name_note(s, true))
    -- AccountSheet: sign-in only, and not the browser hand-off an installed app shows.
    if not create and not s.native then push(items, walk(s)) end
    if s.native then
      push(items, note(M.IN_BROWSER))
    else
      push(items, { kind = "input", field = F.email, name = "email" })
      push(items, { kind = "input", field = F.password, name = "password" })
      if create then
        push(items, { kind = "row", gap = 10, ratio = { 0.62, 0.38 }, items = {
          { kind = "input", field = F.month, name = "month" },
          { kind = "input", field = F.year, name = "year" },
        } })
        push(items, { kind = "check", text = "Email me museum news", checked = s.news_opt_in, action = "toggle_news_opt_in" })
        push(items, legal())
      end
    end
    if s.error then push(items, { kind = "error", text = s.error }) end
    push(items, { kind = "actions", buttons = { btn("Close", "close", "quiet"), btn(create and "Create account" or "Sign in", "submit", "pink", s.busy) } })
    if not create and not s.native then push(items, { kind = "switch", text = "Forgot password?", action = "view_forgot", in_form = true }) end
    -- The card is the web's <form> here, so the switch keeps form > .account-switch's 4 px below.
    push(items, { kind = "switch", text = create and "Have an account? Sign in" or "New here? Create account", action = "switch_mode", in_form = true })
    return items
  end
  push(items, { kind = "title", text = "Your account" })
  if s.member.email ~= "" then push(items, { kind = "email", text = s.member.email }) end
  -- Purse.tsx: a member's stamp balance, when the wallet knows it.
  if type(s.balance) == "number" then push(items, { kind = "purse", balance = s.balance }) end
  push(items, name_note(s, false))
  if s.view == "menu" then push(items, walk(s)) end
  if s.notice then push(items, note(s.notice)) end
  if s.error then push(items, { kind = "error", text = s.error }) end
  local busy = s.busy
  if s.view == "menu" then
    if s.member.emailVerified ~= true then
      push(items, { kind = "verify", text = "Confirm your email", link = "Send again", action = "resend", disabled = busy })
    end
    push(items, { kind = "toggle", text = "Museum news emails", on = s.member.news, action = "toggle_news", disabled = busy })
    push(items, { kind = "stack", items = {
      { kind = "button", button = btn("Change name", "view_name", "quiet", busy or s.name == nil) },
      { kind = "button", button = btn("Change password", "view_password", "quiet", busy) },
      { kind = "button", button = btn("Change email", "view_email", "quiet", busy) },
      -- Owner decision 2026-11-29: the Defold player adds an export the web does not have.
      { kind = "button", button = btn("Export my data", "export", "quiet", busy) },
      { kind = "button", button = btn("Sign out", "sign_out", "quiet", busy) },
      { kind = "button", button = btn("Delete account", "view_delete", "danger", busy) },
      { kind = "switch", text = "Close", action = "close" },
    } })
  elseif s.view == "name" then
    push(items, { kind = "form", items = {
      { kind = "input", field = F.name, name = "name" },
      note("The name other visitors will see."),
      { kind = "switch", text = "Pick a name for me", action = "reroll", disabled = busy },
      { kind = "actions", buttons = { btn("Cancel", "menu", "quiet", busy), btn("Save", "submit", "pink", busy) } },
    } })
  elseif s.view == "password" then
    push(items, { kind = "form", items = {
      { kind = "input", field = F.current, name = "current" },
      { kind = "input", field = F.next, name = "next" },
      { kind = "actions", buttons = { btn("Cancel", "menu", "quiet", busy), btn("Save", "submit", "pink", busy) } },
    } })
  elseif s.view == "email" then
    push(items, { kind = "form", items = {
      { kind = "input", field = F.new_email, name = "new_email" },
      { kind = "input", field = F.email_password, name = "email_password" },
      note("Your current email stays until you confirm the new one."),
      { kind = "actions", buttons = { btn("Cancel", "menu", "quiet", busy), btn("Change email", "submit", "pink", busy) } },
    } })
  else
    push(items, { kind = "form", items = {
      note("This permanently deletes your account and everything saved to it. We'll send a confirmation email to your address."),
      { kind = "input", field = F.delete, name = "delete" },
      { kind = "actions", buttons = { btn("Cancel", "menu", "quiet", busy), btn("Delete account", "submit", "danger", busy) } },
    } })
  end
  return items
end

-- The fields of the card showing, in tab order.
function M.fields(s)
  local out = {}
  local function walk(list)
    for _, it in ipairs(list) do
      if it.kind == "input" then out[#out + 1] = it.field end
      if it.items then walk(it.items) end
    end
  end
  walk(M.items(s))
  return out
end

local function json_string(s)
  return '"' .. s:gsub('[%c"\\]', function(c)
    local named = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }
    return named[c] or ("\\u%04x"):format(c:byte())
  end) .. '"'
end
M.json_string = json_string

local function clear_message(s) s.error = nil end

-- The warning only covers saved things still in flight or queued (main/sheets asks Net.pending_writes()).
function M.set_pending(s, n) s.pending_writes = n or 0 end

-- Whether a birth month and year make the player under 13 today, or nil when they are not a date.
-- Only the month is known, so a 13th birthday later this month still counts as under 13.
function M.age_blocked(month, year, today)
  month, year = tonumber(month), tonumber(year)
  today = today or os.date("*t")
  if not month or not year or month % 1 ~= 0 or year % 1 ~= 0 or month < 1 or month > 12 or year < 1900 or year > today.year then return nil end
  local years = today.year - year
  if years < 13 then return true end
  if years == 13 and today.month <= month then return true end
  return false
end

local function sign_out_request(s)
  if s.native then return { sign_out = true } end
  return { kind = "sign_out", request = { method = "POST", path = "api/me/sign-out", body = "{}" } }
end

local function delete_request(s)
  return { kind = "delete", request = { method = "POST", path = "api/me/delete", body = ('{"password":%s}'):format(json_string(s.fields.delete.text)) } }
end

-- A button's action. Returns what the sheet must do: nil (redrawn), { close = true }, { link = "/privacy" },
-- { browser = "sign-in" | "create" } for a native guest, { sign_out = true } for a native member
-- (main/account/account.script), or { request = { method, path, body }, kind } to send and hand back to M.answer.
function M.act(s, action, random_seed)
  local F = s.fields
  if action == "close" then return { close = true } end
  if action == "privacy" then return { link = "/privacy" } end
  if action == "terms" then return { link = "/terms" } end
  if s.busy then return nil end
  if action == "switch_mode" then
    s.mode = s.mode == "create" and "sign-in" or "create"; clear_message(s); s.notice = nil
    F.month.text, F.year.text, s.news_opt_in = "", "", false
  elseif action == "open_account" then
    s.home = false
    s.mode = "sign-in"
    clear_message(s)
  elseif action == "walk_alone" then
    s.walk_alone = not s.walk_alone
    return { alone = s.walk_alone }
  elseif action == "menu" then
    s.view = "menu"; clear_message(s)
  elseif action == "sign_in" then
    s.view, s.mode = "menu", "sign-in"; clear_message(s); s.notice = nil
  elseif action == "view_forgot" then
    s.view = "forgot"; clear_message(s); s.notice = nil
  elseif action == "view_name" then
    s.view = "name"; F.name.text = s.name or ""; clear_message(s); s.notice = nil
  elseif action == "view_password" then
    s.view = "password"; clear_message(s); s.notice = nil
  elseif action == "view_email" then
    s.view = "email"; F.email_password.text = ""; clear_message(s); s.notice = nil
  elseif action == "view_delete" then
    s.view = "delete"; clear_message(s); s.notice = nil
  elseif action == "toggle_news_opt_in" then
    s.news_opt_in = not s.news_opt_in
  elseif action == "resend" then
    clear_message(s)
    s.busy, s.notice = true, nil
    return { kind = "resend", request = { method = "POST", path = "api/me/verify/resend" } }
  elseif action == "toggle_news" then
    clear_message(s)
    s.busy, s.notice = true, nil
    local on = not s.member.news
    return { kind = "news", request = { method = "PUT", path = "api/me/news", body = ('{"on":%s}'):format(on and "true" or "false") } }
  elseif action == "sign_out" then
    clear_message(s)
    if (s.pending_writes or 0) > 0 then s.pending = { kind = "sign_out" }; return nil end
    if not s.native then s.busy = true end
    return sign_out_request(s)
  elseif action == "cancel_pending" then
    s.pending = nil
  elseif action == "continue_pending" then
    local p = s.pending
    s.pending = nil
    if not p then return nil end
    s.busy = true
    if p.kind == "sign_out" then return sign_out_request(s) end
    return delete_request(s)
  elseif action == "export" then
    clear_message(s)
    s.busy = true
    s.notice = nil
    return { kind = "export", request = { method = "GET", path = "api/me/export" } }
  elseif action == "reroll" then
    s.busy = true; clear_message(s)
    return { kind = "name", request = { method = "PUT", path = "api/me/name", body = ('{"seed":%d}'):format(random_seed) } }
  elseif action == "submit" then
    clear_message(s)
    if not s.member then
      if s.native then return { browser = s.mode } end
      if s.view == "forgot" then
        s.busy = true
        return { kind = "forgot", request = { method = "POST", path = "api/me/password/forgot",
          body = ('{"email":%s}'):format(json_string(Sheet.trim(F.email.text))) } }
      end
      if s.mode == "create" then
        local blocked = M.age_blocked(Sheet.trim(F.month.text), Sheet.trim(F.year.text))
        if blocked == nil then s.error = M.AGE_CHOOSE; return nil end
        -- The birth date is only used for this check: it is not kept and not sent.
        if blocked then
          s.view, s.error, s.notice = "too_young", nil, nil
          F.month.text, F.year.text = "", ""
          return nil
        end
        s.busy = true
        local body = ('{"email":%s,"password":%s,"adult":true,"news":%s}'):format(
          json_string(F.email.text), json_string(F.password.text), s.news_opt_in and "true" or "false")
        return { kind = "sign_up", request = { method = "POST", path = "api/me/sign-up", body = body } }
      end
      s.busy = true
      local body = ('{"email":%s,"password":%s}'):format(json_string(F.email.text), json_string(F.password.text))
      return { kind = "sign_in", request = { method = "POST", path = "api/me/sign-in", body = body } }
    end
    s.busy = true
    if s.view == "name" then
      return { kind = "name", request = { method = "PUT", path = "api/me/name", body = ('{"name":%s}'):format(json_string(F.name.text)) } }
    elseif s.view == "password" then
      return { kind = "password", request = { method = "POST", path = "api/me/password",
        body = ('{"current":%s,"next":%s}'):format(json_string(F.current.text), json_string(F.next.text)) } }
    elseif s.view == "email" then
      return { kind = "email", request = { method = "POST", path = "api/me/email",
        body = ('{"email":%s,"password":%s}'):format(json_string(Sheet.trim(F.new_email.text)), json_string(F.email_password.text)) } }
    elseif s.view == "delete" then
      if (s.pending_writes or 0) > 0 then s.pending = { kind = "delete" }; s.busy = false; return nil end
      return delete_request(s)
    end
    s.busy = false
  end
  return nil
end

-- The member as GET /api/me answers it ({ member: { id, email, emailVerified, news } | null }); body already decoded.
function M.set_member(s, me)
  s.loading = false
  local m = type(me) == "table" and type(me.member) == "table" and me.member or nil
  local was = s.member
  s.member = (m and type(m.id) == "string") and {
    id = m.id,
    email = type(m.email) == "string" and m.email or "",
    emailVerified = m.emailVerified == true,
    news = m.news == true,
  } or nil
  if was and not s.member then
    -- Signed out (here or elsewhere): back to the sign-in card, as the web's sheet does.
    s.mode, s.view, s.error, s.notice, s.name, s.busy = "sign-in", "menu", nil, nil, nil, false
  end
end

-- The body for reading the member's name (PUT /api/me/name { device }).
function M.name_read_body(s)
  return s.seed and ('{"device":%d}'):format(s.seed) or '{"device":null}'
end

-- An answer to a request M.act asked for. status 0: no answer. body: decoded JSON or nil. Returns
-- "member_changed" when the session changed (the sheet reloads who this is and tells the rooms),
-- "refresh" when only the member's state should be read again, or "confirm" / "error" for the sound.
function M.answer(s, kind, status, body)
  s.busy = false
  local F = s.fields
  local err = type(body) == "table" and body.error or nil
  if kind == "name_read" then
    if status == 200 and type(body) == "table" and type(body.name) == "string" then s.name = body.name end
    return nil
  end
  if status == 0 or status >= 500 then s.error = M.FAILED; return "error" end
  if kind == "sign_in" then
    if status == 200 then F.password.text = ""; return "member_changed" end
    s.error = M.SIGN_IN_FAILED; return "error"
  elseif kind == "sign_up" then
    if status == 200 then F.password.text, F.month.text, F.year.text = "", "", ""; return "member_changed" end
    s.error = err == "email_taken" and M.EMAIL_TAKEN or err == "weak_password" and M.WEAK_PASSWORD
      or err == "age" and M.AGE or M.SIGN_UP_INVALID
    return "error"
  elseif kind == "forgot" then
    s.notice = M.FORGOT_SENT
    return "confirm"
  elseif kind == "resend" then
    if status == 204 or status == 200 then s.notice = M.RESEND_SENT; return "confirm" end
    if status == 429 then s.error = M.RESEND_LIMITED; return "error" end
    if status == 409 then return "refresh" end
    s.error = M.FAILED; return "error"
  elseif kind == "news" then
    if status == 200 and type(body) == "table" then s.member.news = body.news == true; return "confirm" end
    s.error = status == 409 and M.NEWS_UNVERIFIED or M.FAILED; return "error"
  elseif kind == "email" then
    if status == 202 or status == 200 then
      s.view, s.notice = "menu", M.EMAIL_CHANGED
      F.email_password.text, F.new_email.text = "", ""
      return "confirm"
    end
    s.error = err == "email_taken" and M.EMAIL_TAKEN or err == "bad_credentials" and M.EMAIL_PASSWORD_FAILED
      or err == "invalid" and M.EMAIL_INVALID or M.FAILED
    return "error"
  elseif kind == "name" then
    if status == 200 and type(body) == "table" and type(body.name) == "string" then
      s.name = body.name; s.view = "menu"; s.notice = "Name saved."; return "confirm"
    end
    s.error = M.NAME_ERRORS[err] or M.FAILED; return "error"
  elseif kind == "password" then
    if status == 204 or status == 200 then
      s.view = "menu"; F.current.text = ""; F.next.text = ""; s.notice = "Password changed."; return "confirm"
    end
    s.error = err == "weak_password" and M.WEAK_PASSWORD or M.PASSWORD_FAILED; return "error"
  elseif kind == "delete" then
    if status == 204 or status == 200 then F.delete.text = ""; return "member_changed" end
    if status == 401 then return "member_changed" end
    s.error = M.DELETE_FAILED; return "error"
  elseif kind == "sign_out" then
    return "member_changed"
  elseif kind == "export" then
    if status == 200 then return "confirm" end
    s.error = M.FAILED; return "error"
  end
  return nil
end

M.trim = Sheet.trim
return M
