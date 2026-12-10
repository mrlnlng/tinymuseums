-- The account card (docs/account-ui-redesign.md): what each screen shows, the request each button makes
-- and what each answer does. main/sheets/sheets.gui_script draws the blocks and runs the requests.
-- Signing in and making an account are passwordless: a 6-digit code emailed by POST /api/me/code is
-- checked by POST /api/me/code/verify. No Defold calls.
local Sheet = require "lua.sheet"
local M = {}

M.FAILED = "Couldn't do that \226\128\148 try again in a moment."
M.DELETE_FAILED = "That code doesn't match."
M.OFFLINE = "You seem to be offline."
M.SERVER_FAILED = "Something went wrong, try again."
M.EMAIL_INVALID = "Use a real email address."
M.AGE = "Accounts are for visitors 13 and up, so we can't make one for you today."
M.AGE_CHOOSE = "Choose your birth month and year."
M.CODE_REQUIRED = "Enter the 6-digit code."
M.CODE_WRONG = "That code doesn't match."
M.CODE_EXPIRED = "That code has expired."
M.CODE_LINK = "Send a new one"
M.RESEND_SENT = "Sent again."
M.SPAM = "Not there? Look in spam for a letter from hello@tinymuseums.com."
M.ACCOUNT_READY = "Your account is ready."
M.NEWS_UNVERIFIED = "Confirm your email first."
M.IN_BROWSER = "You'll finish in your browser, then come back here."
M.WARNING = "Some of your saved things haven't reached the server yet \226\128\148 continuing would lose them."
M.MONTHS = { "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December" }
M.NAME_ERRORS = {
  length = "Use 2\226\128\14720 characters.",
  characters = "Use letters, numbers, spaces and ' - . _ only.",
  contact = "Names can't hold web addresses or phone numbers.",
  reserved = "That name is kept for the museum \226\128\148 try another.",
  blocked = "That name isn't allowed \226\128\148 try another.",
  failed = M.FAILED,
}

-- "Too many tries — try again in 30 s." (the server's retryAfterSeconds).
function M.limited(seconds)
  seconds = tonumber(seconds) or 30
  return ("Too many tries \226\128\148 try again in %d s."):format(math.max(1, seconds))
end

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

-- seed: this device's name seed (nil until presence makes one). alone: the presence save's Walk alone
-- (now the settings sheet's, kept here so the flow's callers do not change). home: opened by the house
-- while signed out. opts.nudge: screen 1 with its first sentence (the once-per-device nudge).
function M.new(native, mode, seed, alone, home, opts)
  opts = opts or {}
  local view = "welcome"
  if home == true then view = "home"
  elseif mode == "sign-in" then view = "signin"
  elseif mode == "create" then view = "birthday" end
  return {
    native = native, mode = mode or "welcome", view = view, form = nil, member = nil, loading = true, seed = seed,
    walk_alone = alone == true, home = home == true, from_home = home == true, nudge = opts.nudge == true,
    name = nil, busy = false, busy_kind = nil, error = nil, notice = nil, errors = {}, balance = nil, pending = nil,
    pending_writes = 0, news_opt_in = false, resend_until = 0, deleted = false, purpose = nil, email = nil,
    verify_code = nil,
    name_loading = false, name_failed = false, name_dirty = false, year_top = nil,
    fields = {
      email = field("you@example.com", { keyboard = "email", autocomplete = "email", max = 320 }),
      code = field("6-digit code", { keyboard = "number", autocomplete = "one-time-code", max = 12 }),
      name = field("Your name in the museum", { max = 40 }),
      delete = field("6-digit code", { keyboard = "number", autocomplete = "one-time-code", max = 12 }),
      month = field("Month", { keyboard = "number", max = 2 }),
      year = field("Year", { keyboard = "number", max = 4 }),
    },
  }
end

local function title(text, size, fixed) return { kind = "title", text = text, size = size, fixed = fixed } end
local function note(text, size, align) return { kind = "note", text = text, size = size or 16, align = align or "center" } end
local function note_runs(runs, size, align) return { kind = "note_runs", runs = runs, size = size or 16, align = align or "center" } end
local function small(text, align) return { kind = "note", text = text, size = 13, align = align or "center" } end
local function error(text, align) return { kind = "error", text = text, size = 14, align = align or "center" } end
local function button(label, action, style, disabled) return { kind = "button", label = label, action = action, style = style or "pink", disabled = disabled } end
local function link(text, action, opts)
  local it = { kind = "link", text = text, action = action }
  for k, v in pairs(opts or {}) do it[k] = v end
  return it
end
local function progress(text, step, fixed) return { kind = "progress", text = text, step = step, fixed = fixed } end

local ELLIPSIS = "\226\128\166"
-- The submit button's label while its request is in flight: the card says what it is doing instead of
-- only fading the button (the UX review's "Loading" item).
local function action_label(s, action, normal)
  if not s.busy then return normal end
  if s.busy_kind == "verify" then return "Checking" .. ELLIPSIS end
  if s.busy_kind == "delete" then return "Deleting" .. ELLIPSIS end
  if s.busy_kind == "delete_code" then return "Sending a code" .. ELLIPSIS end
  if s.busy_kind == "send" then return "Sending" .. ELLIPSIS end
  if action == "sign_out" then return "Signing out" .. ELLIPSIS end
  if action == "export" then return "Preparing" .. ELLIPSIS end
  if s.view == "name" and action == "submit" then return "Saving" .. ELLIPSIS end
  return normal
end

-- The wheel's years: every year this rule can allow (the server checks the birthday itself).
function M.birth_years(today)
  today = today or os.date("*t")
  local out = {}
  for y = 1900, today.year do out[#out + 1] = y end
  return out
end

-- Where the year wheel starts: ~2010 in the middle, so a new player scrolls only a little.
M.WHEEL_ROWS = 5
function M.year_top(years, year)
  years = years or M.birth_years()
  if year then
    for i, y in ipairs(years) do
      if y == year then return math.max(1, math.min(#years - M.WHEEL_ROWS + 1, i - math.floor(M.WHEEL_ROWS / 2))) end
    end
  end
  local at = 1
  for i, y in ipairs(years) do if y == 2010 then at = i end end
  return math.max(1, math.min(#years - M.WHEEL_ROWS + 1, at - math.floor(M.WHEEL_ROWS / 2)))
end

-- Dragging the wheel: the whole rows the finger has moved since `anchor` (toward zero, so short
-- touch moves add up instead of being dropped each event), and where the next count starts.
-- A finger moving down gives positive rows. Before this a drag counted each event on its own and
-- floored it: moves down of under a row never turned the wheel, and every move up turned it a row.
function M.wheel_rows(anchor, y, pitch)
  local d = (y - anchor) / pitch
  local rows = d >= 0 and math.floor(d) or -math.floor(-d)
  return rows, anchor + rows * pitch
end

-- The wheel's top row after the finger moved `rows` (down shows earlier years), kept in range.
function M.wheel_top(top, rows, count)
  return math.max(1, math.min(count - M.WHEEL_ROWS + 1, (top or 1) - rows))
end

-- A flick keeps the wheel turning and slowing, as a phone's own lists do, so far-off years are one
-- or two flicks away. Speeds in sheet px per second; DECAY is per second (distance ~ speed / DECAY).
M.FLING_MIN, M.FLING_MAX, M.FLING_DECAY, M.FLING_STOP = 250, 3000, 4, 40
M.FLING_WINDOW, M.FLING_STALE = 0.1, 0.08

-- The release speed from a drag's samples ({ t = seconds, y = px }, oldest first), or nil when the
-- finger had stopped before letting go, moved too slowly, or all its moves fell in one frame.
function M.fling_speed(samples, now)
  local last = samples[#samples]
  if not last or now - last.t > M.FLING_STALE then return nil end
  local first
  for _, p in ipairs(samples) do
    if p.t >= now - M.FLING_WINDOW then first = p; break end
  end
  if not first or last.t <= first.t then return nil end
  local v = (last.y - first.y) / (last.t - first.t)
  if math.abs(v) < M.FLING_MIN then return nil end
  return math.max(-M.FLING_MAX, math.min(M.FLING_MAX, v))
end

function M.fling_new(v) return { v = v, pos = 0, anchor = 0 } end

-- One frame of a flick: the rows it turns this frame, and whether it is still going.
function M.fling_step(f, dt, pitch)
  f.pos = f.pos + f.v * dt
  f.v = f.v * math.exp(-M.FLING_DECAY * dt)
  local rows
  rows, f.anchor = M.wheel_rows(f.anchor, f.pos, pitch)
  return rows, math.abs(f.v) >= M.FLING_STOP
end

function M.resend_left(s)
  return math.max(0, (s.resend_until or 0) - os.time())
end

-- The card checks the fields it can before asking the server, so the line says what is wrong with the
-- field the player is editing (the server keeps its own check).
function M.email_ok(email)
  return type(email) == "string" and email:match("^[^@%s]+@[^@%s]+%.[^@%s]+$") ~= nil
end

-- A code is six digits; pasting "123 456" or "123-456" keeps the digits. Extra digits past the sixth
-- are dropped, so the field never holds more than the code it is for.
function M.code_digits(text)
  if type(text) ~= "string" then return "" end
  return (text:gsub("%D", ""):sub(1, 6))
end

-- A code is verified at most once: an answered or in-flight code stays in verify_code, so a redraw
-- that still sees six digits cannot auto-submit it again (the answer clears it when the field clears).
function M.code_ready(s)
  return s.view == "code" and M.code_digits(s.fields.code.text) == s.fields.code.text
    and #s.fields.code.text == 6 and s.verify_code ~= s.fields.code.text
    and s.verify_retry ~= s.fields.code.text
end

local function field_item(f, name, label, opts)
  opts = opts or {}
  return { kind = "field", field = f, name = name, label = label, placeholder = opts.placeholder or f.placeholder,
    eye = opts.eye == true, picker = opts.picker == true, error = opts.error, error_link = opts.error_link,
    error_action = opts.error_action }
end

local function email_text(s)
  if s.member and s.member.email ~= "" then return s.member.email end
  if s.email and s.email ~= "" then return s.email end
  return Sheet.trim(s.fields.email.text)
end

local function member_line(s)
  local parts = {}
  local since = M.member_since(s.member and s.member.memberSince)
  if since then parts[#parts + 1] = "Member since " .. since end
  if type(s.balance) == "number" then
    parts[#parts + 1] = s.balance == 1 and "1 stamp" or (s.balance .. " stamps")
  end
  return #parts > 0 and table.concat(parts, " \194\183 ") or nil
end

local function pass(s)
  return { kind = "pass", name = s.name or "Your name", line = member_line(s),
    confirmed = s.member and s.member.emailVerified == true, action = "view_name" }
end

local function row(title_text, desc, action)
  return { kind = "row", title = title_text, desc = desc, action = action }
end

local function toggle_row(title_text, desc, on, action, disabled)
  return { kind = "toggle_row", title = title_text, desc = desc, on = on, action = action, disabled = disabled }
end

local function email_card(s)
  local status = s.member.emailVerified and "Confirmed" or "Not confirmed yet"
  return { kind = "cardbox", label = "Email", value = s.member.email, status = status, ok = s.member.emailVerified == true }
end

local function legal()
  return { kind = "note_runs", size = 13, runs = {
    { text = "By making an account you agree to our ", font = "body" },
    { text = "Terms", font = "body", action = "terms" },
    { text = " and ", font = "body" },
    { text = "Privacy Policy", font = "body", action = "privacy" },
    { text = ".", font = "body" },
  }, legal = true }
end

-- The signed-out screens -------------------------------------------------------------------------------

local function home_items(s)
  return {
    title("Sign in to get your own room", 30, true),
    note("Your room is a cozy corner of the museum for the things you collect. Sign in or make an account to open it.", 16),
    button("Open account", "open_account", "pink"),
    link("Back to the museum", "close"),
  }
end

local function welcome_items(s)
  local body = (s.nudge and "You've made something lovely. " or "")
    .. "Make an account so your room, stamps and photos are waiting for you next time, on any device."
  return {
    title("Keep your museum", 30, true),
    note(body, 16),
    { kind = "stack", gap = 12, items = {
      button("Make an account", "begin_create", "pink"),
      button("I already have one", "sign_in", "quiet"),
    } },
    link("Not now, keep exploring", "close"),
  }
end

local function birthday_items(s)
  local month = tonumber(Sheet.trim(s.fields.month.text))
  local year = tonumber(Sheet.trim(s.fields.year.text))
  local years = M.birth_years()
  s.year_top = s.year_top or M.year_top(years, year)
  s.year_top = math.max(1, math.min(#years - M.WHEEL_ROWS + 1, s.year_top))
  local items = {
    progress("Step 1 of 2", 1, true),
    title("When's your birthday?", 26, true),
    note("Just the month and year.", 16),
    { kind = "month_chips", month = month, h = 112 },
    { kind = "year_wheel", years = years, top = s.year_top, year = year, rows = M.WHEEL_ROWS, row_h = 32, gap = 2, h = 168 },
  }
  if s.errors.pickers then items[#items + 1] = error(s.errors.pickers) end
  items[#items + 1] = button("Next", "birthday_next", "pink", s.busy or not (month and year))
  return items
end

local function too_young_items()
  return {
    title("Explore as a guest", 30, true),
    note("Accounts are for visitors 13 and up, so we can't make one for you today.", 16),
    note("You can still wander the halls, look at the art and sit by the pond. Your character stays on this device.", 15, "center"),
    button("Back to the museum", "close", "pink"),
  }
end

local function details_items(s)
  local items = { progress("Step 2 of 2", 2, true), title("Your email", 26, true) }
  if s.native then
    items[#items + 1] = note(M.IN_BROWSER, 16)
    items[#items + 1] = button("Continue in browser", "submit", "pink")
    return items
  end
  items[#items + 1] = field_item(s.fields.email, "email", "Email", { error = s.errors.email })
  items[#items + 1] = { kind = "check", text = "Email me museum news now and then", checked = s.news_opt_in, action = "toggle_news_opt_in" }
  items[#items + 1] = button(action_label(s, "submit", "Email me a code"), "submit", "pink", s.busy)
  if s.error then items[#items + 1] = error(s.error) end
  items[#items + 1] = legal()
  return items
end

local function signin_items(s)
  local items = { title("Welcome back", 30, true) }
  if s.native then
    items[#items + 1] = note(M.IN_BROWSER, 16)
    items[#items + 1] = button("Continue in browser", "submit", "pink", s.busy)
  else
    items[#items + 1] = field_item(s.fields.email, "email", "Email", { error = s.errors.email })
    items[#items + 1] = button(action_label(s, "submit", "Email me a code"), "submit", "pink", s.busy)
    if s.error then items[#items + 1] = error(s.error) end
  end
  items[#items + 1] = note_runs({
    { text = "New here? ", font = "body" },
    { text = "Make an account", font = "body", action = "switch_mode" },
  }, 15)
  return items
end

local function code_items(s)
  local left = M.resend_left(s)
  local resend_text = s.busy and ("Sending" .. ELLIPSIS) or (left > 0 and ("Send a new code in %d s"):format(left) or "Send a new code")
  local expired = s.errors.code == M.CODE_EXPIRED
  local items = {
    title("Enter your code", 30, true),
    note_runs({
      { text = "Sent to ", font = "body" },
      { text = email_text(s), font = "body" },
      { text = " \194\183 ", font = "body" },
      { text = "Change", font = "body", action = "change_email_step" },
    }, 16),
    field_item(s.fields.code, "code", "6-digit code", {
      error = s.errors.code, error_link = expired and M.CODE_LINK or nil, error_action = "resend",
    }),
    button(action_label(s, "submit", "Continue"), "submit", "pink", s.busy),
    { kind = "linkrow", links = { link(resend_text, "resend", { disabled = s.busy or left > 0 }) } },
  }
  if s.notice then items[#items + 1] = small(s.notice) end
  if s.error then items[#items + 1] = error(s.error) end
  items[#items + 1] = small(M.SPAM)
  return items
end

-- The member's screens ---------------------------------------------------------------------------------

local function menu_items(s)
  local items = { title("Your account", 28, true) }
  -- A success note lives just under the title, where it is visible without scrolling (the UX review:
  -- "success note can be below the fold").
  if s.notice then items[#items + 1] = note(s.notice, 14) end
  items[#items + 1] = pass(s)
  items[#items + 1] = { kind = "stack", gap = 10, items = {
    row("Email", s.member.email, "open_details"),
    row("Emails from us", "Museum news is " .. (s.member.news and "on" or "off"), "open_emails"),
    row("Your data", "Download or delete", "open_data"),
  } }
  if s.error then items[#items + 1] = error(s.error) end
  items[#items + 1] = button(action_label(s, "sign_out", "Sign out"), "sign_out", "quiet", s.busy)
  return items
end

local function account_details_items(s)
  local items = { title("Your email", 26, true), email_card(s) }
  items[#items + 1] = note("Your sign-in codes come to this address.", 14)
  if s.notice then items[#items + 1] = note(s.notice, 14) end
  if s.error then items[#items + 1] = error(s.error) end
  return items
end

local function emails_items(s)
  local items = {
    title("Emails from us", 26, true),
    toggle_row("Museum news", "New artists and seasonal events, a few times a year.", s.member.news, "toggle_news", s.busy),
  }
  if s.errors.news then items[#items + 1] = error(s.errors.news, "left") end
  items[#items + 1] = small("Important letters, like your sign-in codes, always come. They aren't news, so they don't need a switch.", "left")
  return items
end

local function data_items(s)
  local items = {
    title("Your data", 26, true),
    { kind = "stack", gap = 10, items = {
      row("Download my data", "A copy of everything we keep, as a file", "export"),
      row("Privacy policy", "What we keep and why", "privacy"),
    } },
    { kind = "divider" },
    button("Delete my account", "view_delete", "quiet_danger", s.busy),
  }
  if s.notice then items[#items + 1] = note(s.notice, 14) end
  if s.error then items[#items + 1] = error(s.error) end
  return items
end

local function delete_items(s)
  local left = M.resend_left(s)
  local resend_text = s.busy and ("Sending" .. ELLIPSIS) or (left > 0 and ("Send a new code in %d s"):format(left) or "Send a new code")
  local expired = s.errors.delete == M.CODE_EXPIRED
  local items = {
    title("Delete your account?", 26, true),
    note("This takes away, for good:", 15, "left"),
    { kind = "bullets", items = { "your room and decorations", "your stamps, fish and photos", "your name and email" } },
    note("It can't be undone. We'll email a 6-digit delete code to " .. email_text(s) .. ".", 14, "left"),
    field_item(s.fields.delete, "delete", "Enter the delete code", {
      error = s.errors.delete, error_link = expired and M.CODE_LINK or nil, error_action = "resend_delete",
    }),
    { kind = "linkrow", links = { link(resend_text, "resend_delete", { disabled = s.busy or left > 0 }) } },
    { kind = "actions", gap = 10, buttons = {
      button("Keep it", "back_data", "quiet", s.busy),
      button(action_label(s, "submit", "Delete"), "submit", "danger", s.busy),
    } },
  }
  if s.notice then items[#items + 1] = small(s.notice) end
  if s.error then items[#items + 1] = error(s.error) end
  return items
end

local function deleted_items()
  return {
    title("Your account is deleted", 26, true),
    note("Thanks for visiting. You can keep exploring as a guest any time.", 16),
    button("Back to the museum", "close", "pink"),
  }
end

local function name_items(s)
  -- Until the name read answers, do not show the generated default under the saved name: a neutral
  -- waiting card is better than a value a fast player can type over (bug 7 / UX 11).
  if s.name_loading then
    return {
      title("Your name", 28, true),
      note("Loading your name" .. ELLIPSIS, 16),
    }
  end
  local items = {
    title("Your name", 28, true),
    field_item(s.fields.name, "name", "Your name", { error = s.errors.name }),
    small(s.name_failed and "We couldn't check your saved name. You can type one." or "The name other visitors will see."),
    link("Pick a name for me", "reroll", { disabled = s.busy }),
    { kind = "actions", gap = 10, buttons = {
      button("Cancel", "menu", "quiet", s.busy),
      button(action_label(s, "submit", "Save"), "submit", "pink", s.busy),
    } },
  }
  if s.notice then items[#items + 1] = note(s.notice, 13) end
  return items
end

-- The card's blocks for sheet.layout_account, top to bottom. Buttons carry the action they send to M.act.
function M.items(s)
  if s.loading then
    return { title("Your account", 28, true), { kind = "spinner", text = "Checking who you are" .. ELLIPSIS, h = 34 } }
  end
  if s.pending then
    return {
      title("Not saved yet", 28, true),
      note(M.WARNING, 16),
      { kind = "stack", gap = 10, items = {
        button("Continue anyway", "continue_pending", "pink"), button("Cancel", "cancel_pending", "quiet"),
      } },
    }
  end
  if s.view == "deleted" then return deleted_items() end
  if not s.member then
    if s.view == "code" then return code_items(s) end
    if s.view == "home" then return home_items(s) end
    if s.view == "birthday" then return birthday_items(s) end
    if s.view == "too_young" then return too_young_items() end
    if s.view == "details" then return details_items(s) end
    if s.view == "signin" then return signin_items(s) end
    return welcome_items(s)
  end
  if s.view == "name" then return name_items(s) end
  if s.view == "account_details" then return account_details_items(s) end
  if s.view == "emails" then return emails_items(s) end
  if s.view == "data" then return data_items(s) end
  if s.view == "delete" then return delete_items(s) end
  return menu_items(s)
end

-- The peek over the card and the round buttons in its top corners. back/close are M.act actions.
function M.chrome(s)
  if s.loading or s.pending then return { close = true } end
  if s.view == "deleted" then return { peek = "bunny" } end
  if s.member then
    if s.view == "delete" then return { back = "back_data" } end
    if s.view == "account_details" or s.view == "emails" or s.view == "data" or s.view == "name" then
      return { back = "menu", close = true }
    end
    return { close = true }
  end
  if s.view == "welcome" then return { peek = "bunny", close = true } end
  if s.view == "birthday" then return { peek = "cat", back = "back_welcome" } end
  if s.view == "too_young" then return { peek = "bunny" } end
  if s.view == "details" then return { peek = "cat", back = "back_birthday" } end
  if s.view == "code" then return { peek = "percy", close = true } end
  if s.view == "signin" then return { peek = "cat", close = true } end
  if s.view == "home" then return { peek = "cat", close = true } end
  return { close = true }
end

-- The fields of the card showing, in tab order.
function M.fields(s)
  local out = {}
  local function walk(list)
    for _, it in ipairs(list) do
      if it.kind == "field" then out[#out + 1] = it.field end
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

local function clear_message(s) s.error, s.notice, s.errors = nil, nil, {} end
local function clear_errors(s) s.error, s.errors = nil, {} end

-- The warning only covers saved things still in flight or queued (main/sheets asks Net.pending_writes()).
function M.set_pending(s, n) s.pending_writes = n or 0 end

function M.resend_ready(s) return os.time() >= (s.resend_until or 0) end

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

-- "2026-12-08" -> "December 2026"; nil when the server left it out or it is not a date.
function M.member_since(iso)
  if type(iso) ~= "string" then return nil end
  local y, m = iso:match("^(%d%d%d%d)%-(%d%d)")
  m = tonumber(m)
  if not y or not m or m < 1 or m > 12 then return nil end
  return M.MONTHS[m] .. " " .. y
end

local function sign_out_request(s)
  if s.native then return { sign_out = true } end
  return { kind = "sign_out", request = { method = "POST", path = "api/me/sign-out", body = "{}" } }
end

local function delete_request(s)
  local code = M.code_digits(s.fields.delete.text)
  return { kind = "delete", request = { method = "POST", path = "api/me/delete", body = ('{"code":%s}'):format(json_string(code)) } }
end

local function code_request(s)
  local body
  if s.purpose == "sign_up" then
    body = ('{"email":%s,"purpose":"sign_up","adult":true,"news":%s}'):format(
      json_string(s.email or ""), s.news_opt_in and "true" or "false")
  elseif s.purpose == "delete" then
    body = '{"purpose":"delete"}'
  else
    body = ('{"email":%s,"purpose":"sign_in"}'):format(json_string(s.email or ""))
  end
  return { method = "POST", path = "api/me/code", body = body }
end

local function set_view(s, view)
  s.view = view
  clear_message(s)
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

  local picked_month = tonumber(action:match("^month_(%d+)$"))
  if picked_month and picked_month >= 1 and picked_month <= 12 then
    F.month.text = tostring(picked_month)
    s.errors.pickers = nil
    return nil
  end
  local picked_year = tonumber(action:match("^year_(%d+)$"))
  if picked_year then
    F.year.text = tostring(picked_year)
    s.errors.pickers = nil
    return nil
  end

  if action == "begin_create" then
    s.mode = "create"; set_view(s, "birthday")
  elseif action == "sign_in" or action == "back_to_signin" then
    s.mode = "sign-in"; set_view(s, "signin")
  elseif action == "switch_mode" then
    s.nudge = false; set_view(s, "welcome")
  elseif action == "back_welcome" then
    set_view(s, "welcome")
  elseif action == "back_birthday" then
    set_view(s, "birthday")
  elseif action == "open_account" then
    s.home, s.mode = false, "sign-in"; set_view(s, "signin")
  elseif action == "birthday_next" or (action == "submit" and not s.member and s.view == "birthday") then
    local blocked = M.age_blocked(Sheet.trim(F.month.text), Sheet.trim(F.year.text))
    if blocked == nil then s.errors.pickers = M.AGE_CHOOSE; return nil end
    -- The birth date is only used for this check: it is not kept and not sent.
    if blocked then
      s.view, F.month.text, F.year.text = "too_young", "", ""
      s.errors = {}
      return nil
    end
    set_view(s, "details")
  elseif action == "change_email_step" then
    clear_message(s)
    F.code.text, s.verify_code = "", nil
    F.email.text = email_text(s)
    s.view = s.purpose == "sign_up" and "details" or "signin"
  elseif action == "menu" or action == "back_menu" then
    set_view(s, "menu")
  elseif action == "open_details" then
    s.form = nil; set_view(s, "account_details")
  elseif action == "open_emails" then
    s.form = nil; set_view(s, "emails")
  elseif action == "open_data" then
    s.form = nil; set_view(s, "data")
  elseif action == "back_data" then
    set_view(s, "data")
  elseif action == "view_delete" then
    clear_message(s); F.delete.text = ""
    s.form = nil; s.view = "delete"
    s.busy, s.busy_kind = true, "delete_code"
    return { kind = "delete_code", request = code_request({ purpose = "delete" }) }
  elseif action == "view_name" then
    s.form = nil; s.name_dirty = false
    if not s.name_loading then F.name.text = s.name or "" end
    set_view(s, "name")
  elseif action == "toggle_news_opt_in" then
    s.news_opt_in = not s.news_opt_in
  elseif action == "resend" then
    if not M.resend_ready(s) then return nil end
    clear_message(s)
    F.code.text, s.verify_code = "", nil
    s.busy, s.busy_kind = true, "send"
    return { kind = "resend_code", request = code_request(s) }
  elseif action == "resend_delete" then
    if not M.resend_ready(s) then return nil end
    clear_message(s)
    s.busy, s.busy_kind = true, "delete_code"
    return { kind = "delete_code", request = code_request({ purpose = "delete" }) }
  elseif action == "toggle_news" then
    clear_errors(s)
    s.busy = true
    local on = not s.member.news
    return { kind = "news", request = { method = "PUT", path = "api/me/news", body = ('{"on":%s}'):format(on and "true" or "false") } }
  elseif action == "sign_out" then
    clear_errors(s)
    if (s.pending_writes or 0) > 0 then s.pending = { kind = "sign_out" }; return nil end
    if not s.native then s.busy, s.busy_kind = true, "sign_out" end
    return sign_out_request(s)
  elseif action == "cancel_pending" then
    s.pending = nil
  elseif action == "continue_pending" then
    local p = s.pending
    s.pending = nil
    if not p then return nil end
    s.busy = true
    if p.kind == "sign_out" then s.busy_kind = "sign_out"; return sign_out_request(s) end
    s.busy_kind = "delete"; return delete_request(s)
  elseif action == "export" then
    clear_errors(s)
    s.busy = true
    return { kind = "export", request = { method = "GET", path = "api/me/export" } }
  elseif action == "reroll" then
    s.busy, s.busy_kind = true, "name"; clear_errors(s)
    return { kind = "name", request = { method = "PUT", path = "api/me/name", body = ('{"seed":%d}'):format(random_seed) } }
  elseif action == "submit" then
    clear_errors(s)
    if not s.member then
      if s.native then return { browser = s.view == "details" and "create" or "sign-in" } end
      if s.view == "details" or s.view == "signin" then
        local email = Sheet.trim(F.email.text)
        if not M.email_ok(email) then s.errors.email = M.EMAIL_INVALID; return nil end
        s.email = email
        s.purpose = s.view == "details" and "sign_up" or "sign_in"
        s.verify_code = nil
        s.busy, s.busy_kind = true, "send"
        return { kind = "send_code", request = code_request(s) }
      end
      if s.view == "code" then
        local code = M.code_digits(F.code.text)
        if #code ~= 6 then s.errors.code = M.CODE_REQUIRED; return nil end
        -- One verify per code: the sixth digit's auto-submit and Enter can arrive close together, and
        -- a failed network retry keeps the same six digits in the field.
        if s.verify_code == code then return nil end
        s.verify_code = code
        s.busy, s.busy_kind = true, "verify"
        local body = ('{"email":%s,"code":%s}'):format(json_string(email_text(s)), json_string(code))
        return { kind = "verify", request = { method = "POST", path = "api/me/code/verify", body = body } }
      end
      s.busy = false
    elseif s.view == "name" then
      s.busy, s.busy_kind = true, "name"
      return { kind = "name", request = { method = "PUT", path = "api/me/name", body = ('{"name":%s}'):format(json_string(Sheet.trim(F.name.text))) } }
    elseif s.view == "delete" then
      local code = M.code_digits(F.delete.text)
      if #code ~= 6 then s.errors.delete = M.CODE_REQUIRED; return nil end
      if (s.pending_writes or 0) > 0 then s.pending = { kind = "delete" }; s.busy = false; return nil end
      s.busy, s.busy_kind = true, "delete"
      return delete_request(s)
    end
    s.busy = false
  end
  return nil
end

-- The member as GET /api/me answers it ({ member: { id, email, emailVerified, news, memberSince } | null }).
function M.set_member(s, me)
  s.loading = false
  local m = type(me) == "table" and type(me.member) == "table" and me.member or nil
  local was = s.member
  s.member = (m and type(m.id) == "string") and {
    id = m.id,
    email = type(m.email) == "string" and m.email or "",
    emailVerified = m.emailVerified == true,
    news = m.news == true,
    memberSince = type(m.memberSince) == "string" and m.memberSince or nil,
  } or nil
  if was and not s.member then
    -- Signed out (here or elsewhere), or deleted: the guest sign-in, or the goodbye card.
    s.mode, s.form, s.error, s.notice, s.errors, s.name, s.busy, s.busy_kind, s.just_signed_up = "sign-in", nil, nil, nil, {}, nil, false, nil, nil
    s.purpose, s.email = nil, nil
    s.name_loading, s.name_failed, s.name_dirty = false, false, false
    s.view = s.deleted and "deleted" or "signin"
  elseif not was and s.member then
    s.busy, s.busy_kind, s.error, s.errors, s.form = false, nil, nil, {}, nil
    s.name, s.name_dirty, s.name_failed = nil, false, false
    s.purpose, s.email = nil, nil
    if s.just_signed_up then
      s.view, s.notice = "menu", M.ACCOUNT_READY
      s.just_signed_up = nil
    else
      s.mode, s.view, s.notice = "sign-in", "menu", nil
    end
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
  s.busy, s.busy_kind = false, nil
  local F = s.fields
  local err = type(body) == "table" and body.error or nil
  if kind == "name_read" then
    s.name_loading = false
    if status == 200 and type(body) == "table" and type(body.name) == "string" then
      s.name = body.name
      -- A late read must not overwrite what the player has already typed.
      if not s.name_dirty then F.name.text = body.name end
    else
      s.name_failed = true
      if s.name == nil then s.name = M.name_from_seed(s.seed or 0); if not s.name_dirty then F.name.text = s.name end end
    end
    return nil
  end
  local function retry_message()
    return status == 0 and M.OFFLINE or M.SERVER_FAILED
  end
  if status == 0 or status >= 500 then
    local message = retry_message()
    if kind == "send_code" then s.errors.email = message
    elseif kind == "verify" or kind == "resend_code" then
      s.errors.code = message
      -- The Verify button may resend these digits; the sixth-digit auto-submit may not (offline loop).
      if kind == "verify" then s.verify_retry, s.verify_code = s.verify_code, nil end
    elseif kind == "delete" then s.errors.delete = message
    else s.error = message end
    return "error"
  end
  if kind == "send_code" then
    if status == 200 then
      s.resend_until = os.time() + (tonumber(type(body) == "table" and body.resendAfterSeconds) or 30)
      F.code.text, s.verify_code = "", nil
      s.view, s.notice = "code", nil
      return "confirm"
    end
    if status == 429 or err == "limited" then
      local wait = tonumber(type(body) == "table" and body.retryAfterSeconds) or 30
      s.errors.email, s.resend_until = M.limited(wait), os.time() + wait
    elseif err == "age" then s.error = M.AGE
    elseif err == "invalid" then s.errors.email = M.EMAIL_INVALID
    else s.errors.email = M.FAILED end
    return "error"
  elseif kind == "verify" then
    if status == 200 then
      F.code.text, s.verify_code = "", nil
      s.just_signed_up = type(body) == "table" and body.created == true
      -- The route answers the member itself; use it so a slow answer does not need a second /api/me.
      local me = type(body) == "table" and (type(body.member) == "table" and body or type(body.id) == "string" and { member = body } or nil)
      if me then M.set_member(s, me); s.member_from_answer = true end
      return "member_changed"
    end
    local wait = tonumber(type(body) == "table" and body.retryAfterSeconds)
    if err == "wrong_code" then
      local left = tonumber(type(body) == "table" and body.attemptsLeft)
      if left and left > 1 then s.errors.code = ("%s %d tries left."):format(M.CODE_WRONG, left)
      elseif left == 1 then s.errors.code = M.CODE_WRONG .. " 1 try left."
      else s.errors.code = M.CODE_WRONG end
    elseif err == "expired" then s.errors.code = M.CODE_EXPIRED
    elseif status == 429 or err == "limited" then
      s.errors.code, s.resend_until = M.limited(wait or 30), os.time() + (wait or 30)
    else s.errors.code = M.FAILED end
    F.code.text, s.verify_code = "", nil
    return "error"
  elseif kind == "resend_code" then
    if status == 200 then
      s.resend_until = os.time() + (tonumber(type(body) == "table" and body.resendAfterSeconds) or 30)
      F.code.text, s.verify_code = "", nil
      s.notice = M.RESEND_SENT
      return "confirm"
    end
    if status == 429 or err == "limited" then
      local wait = tonumber(type(body) == "table" and body.retryAfterSeconds) or 30
      s.errors.code, s.resend_until = M.limited(wait), os.time() + wait
    else s.errors.code = M.FAILED end
    return "error"
  elseif kind == "delete_code" then
    if status == 200 then
      s.resend_until = os.time() + (tonumber(type(body) == "table" and body.resendAfterSeconds) or 30)
      s.notice = "We sent a 6-digit delete code to " .. email_text(s) .. "."
      return "confirm"
    end
    if status == 429 or err == "limited" then
      local wait = tonumber(type(body) == "table" and body.retryAfterSeconds) or 30
      s.error, s.resend_until = M.limited(wait), os.time() + wait
    else s.error = M.FAILED end
    return "error"
  elseif kind == "news" then
    if status == 200 and type(body) == "table" then s.member.news = body.news == true; return "confirm" end
    s.errors.news = status == 409 and M.NEWS_UNVERIFIED or M.FAILED
    return "error"
  elseif kind == "name" then
    if status == 200 and type(body) == "table" and type(body.name) == "string" then
      s.name, s.view, s.notice, s.name_dirty = body.name, "menu", "Name saved.", false
      return "confirm"
    end
    s.errors.name = M.NAME_ERRORS[err] or M.FAILED
    return "error"
  elseif kind == "delete" then
    if status == 204 or status == 200 then
      F.delete.text = ""; s.deleted = true
      return "member_changed"
    end
    if status == 401 then s.deleted = true; return "member_changed" end
    if status == 429 or err == "limited" then
      local wait = tonumber(type(body) == "table" and body.retryAfterSeconds) or 30
      s.errors.delete, s.resend_until = M.limited(wait), os.time() + wait
    elseif err == "expired" then
      s.errors.delete = M.CODE_EXPIRED
    elseif err == "invalid" or err == "bad_credentials" then
      s.errors.delete = M.DELETE_FAILED
    else
      s.errors.delete = M.DELETE_FAILED
    end
    F.delete.text = ""
    return "error"
  elseif kind == "sign_out" then
    return "member_changed"
  elseif kind == "export" then
    if status == 200 then return "confirm" end
    s.error = M.FAILED; return "error"
  end
  return nil
end

M.trim = Sheet.trim
M.ELLIPSIS = ELLIPSIS
return M
