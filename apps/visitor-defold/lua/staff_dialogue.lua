-- The new staff storyline's dialogue (docs/storyline/03 Staff Storyline.md): plain data nodes and a
-- tiny state machine. A node is { speaker, text, choices }; a choice is { label, action } and actions
-- are the strings the GUI performs. Context supplies the letter, guest/member state, furniture, junk,
-- tire and quest values. No Defold calls.
local M = {}

-- Percy keeps Wally's letters. The delivery and after-reading lines are indexed by letter id
-- (docs/storyline/03 Staff Storyline.md).
local PERCY = {
  [0] = {
    delivery = "Special delivery! You must be the new owner. I'm Percy, the museum's mail pigeon.",
    after = "Every letter comes through me. Come find me anytime!",
  },
  [1] = {
    delivery = "Special delivery! Hmm, this one's sealed extra tight.",
    after = "I never read the mail, but you look curious. Go find out!",
  },
  [2] = {
    delivery = "Special delivery! Is that… glitter on the envelope?",
    after = "Have fun! I'd join you, but nothing ever fits a pigeon.",
  },
  [3] = {
    delivery = "Special delivery! Brr, this one came in with the snow.",
    after = "Good luck out there! Bundle up.",
  },
  [4] = {
    delivery = "Special delivery! Something jingles inside this one.",
    after = "Sounds like something exciting is waiting for you!",
  },
  [5] = {
    delivery = "Special delivery! Your very first letter upstairs.",
    after = "From now on, I'll keep your letters safe in your mailbox.",
  },
  [6] = {
    delivery = "Special delivery! This envelope's a little lumpy. Something's tucked inside.",
    after = "Looks like you've got something new to do. Off you go!",
  },
  [7] = {
    delivery = "Special delivery! This one smells a little like pond water.",
    after = "Good luck out there! Mind the lily pads.",
  },
  [8] = {
    delivery = "Special delivery! This one feels… important.",
    after = "I can't wait to see what comes next!",
  },
}

-- The two answers to [Let's go!] and [Later]. A guest has no mailbox, so Later must not mention one.
M.PERCY_LETS_GO = "Wonderful! I'll fly ahead and show you the way."
M.PERCY_LATER = "No problem. It'll be waiting in your mailbox."
M.PERCY_LATER_GUEST = "No problem. Come find me when you're ready."

local GUS_WELCOME = "Welcome back! (bows politely) How may I help you today?"
local GUS_BUILT = "Ned! Juno! We have a {furniture} order! (tiny hammering) Ta-da! Built with five-star care. I do hope it's just what you wanted."
local GUS_HELD = "Of course. I'll hold your order until you're ready."
local GUS_HELP = "Right this way! {quest_label}"
local GUS_HI = "Always a pleasure. Enjoy the museum!"

local NED = "I carried a whole button today. By myself. Small but mighty!"
local JUNO = "Tricky knot? Tiny screw? Leave it to Juno!"

local WADE_WELCOME = "Well hey there, friend! Come to fish, or come to trade?"
local WADE_FISH = "Grab a rod! Oh, and if you see a big golden fish down there… that one's mine."
local WADE_TRADE = "Got some fish for me? I'll trade you stamps for them!"
local WADE_EMPTY = "No worries. Come back when your bucket's full!"
local WADE_TRADED = "Pleasure doing business! Here are your stamps."
local WADE_BYE = "See ya, friend! Don't let the big one get away."
local WADE_TIRE = "Whoa… is that a tire? (looks around) Shh. I know just the thing. (hands over a tire swing) Don't tell anyone where you got it!"

-- Static nodes. A choice's `next` is private to this state machine; returned nodes never expose it.
-- A node with no choices is a closing line: the GUI shows it, then ends the talk.
local NODES = {
  gus_start = {
    speaker = "Gus",
    text = GUS_WELCOME,
    choices = {
      { label = "Build furniture", action = "open_shop" },
      { label = "Help with a task", action = "route_quest", next = "gus_help" },
      { label = "Just saying hi", next = "gus_hi" },
    },
  },
  gus_help = {
    speaker = "Gus",
    text = GUS_HELP,
    choices = {},
  },
  gus_hi = {
    speaker = "Gus",
    text = GUS_HI,
    choices = {},
  },
  gus_built = {
    speaker = "Gus",
    text = GUS_BUILT,
    choices = {},
  },
  gus_held = {
    speaker = "Gus",
    text = GUS_HELD,
    choices = {},
  },
  ned_start = {
    speaker = "Ned",
    text = NED,
    choices = {
      { label = "Bye", action = "close" },
    },
  },
  juno_start = {
    speaker = "Juno",
    text = JUNO,
    choices = {
      { label = "Bye", action = "close" },
    },
  },
  wade_start = {
    speaker = "Wade",
    text = WADE_WELCOME,
    choices = {
      { label = "Fish", action = "open_fishing", next = "wade_fish" },
      { label = "Trade", action = "open_trade", next = "wade_trade" },
      { label = "Bye", next = "wade_bye" },
    },
  },
  wade_fish = {
    speaker = "Wade",
    text = WADE_FISH,
    choices = {},
  },
  wade_empty = {
    speaker = "Wade",
    text = WADE_EMPTY,
    choices = {},
  },
  wade_traded = {
    speaker = "Wade",
    text = WADE_TRADED,
    choices = {},
  },
  wade_bye = {
    speaker = "Wade",
    text = WADE_BYE,
    choices = {},
  },
  wade_tire = {
    speaker = "Wade",
    text = WADE_TIRE,
    choices = {},
  },
}

for id = 0, 8 do
  NODES["percy_after_" .. id] = {
    speaker = "Percy",
    text = PERCY[id].after,
    choices = {
      { label = "Let's go!", action = "route_quest", next = "percy_lets_go" },
      { label = "Later", next = "percy_later" },
    },
  }
end

-- A node whose text or choices depend on the context: Percy's letter, Gus's quest, Wade's junk.
local BUILDERS = {
  percy_start = function(ctx)
    if ctx and ctx.note_id then
      return {
        speaker = "Percy",
        text = require("lua.art_notes").DELIVERY,
        choices = { { label = "Tap the envelope to open", action = "open_note", next = "percy_later" } },
      }
    end
    local id = M.letter_id(ctx)
    return {
      speaker = "Percy",
      text = PERCY[id].delivery,
      choices = {
        { label = "Tap the envelope to open", action = "open_letter", next = "percy_after_" .. id },
      },
    }
  end,

  percy_lets_go = function()
    return { speaker = "Percy", text = M.PERCY_LETS_GO, choices = {} }
  end,

  percy_later = function(ctx)
    -- Callers pass guest = true / false (or member = true). With no account information, letters 0-4
    -- are the demo (no mailbox yet) and letters 5-8 can only arrive for an account holder.
    local explicit = ctx and (ctx.guest == false or ctx.member == true or ctx.signed_in == true or ctx.account == true)
    local member = explicit or (not (ctx and ctx.guest == true) and M.letter_id(ctx) >= 5)
    return { speaker = "Percy", text = member and M.PERCY_LATER or M.PERCY_LATER_GUEST, choices = {} }
  end,

  wade_trade = function(ctx)
    local junk = ctx.junk or {}
    if #junk == 0 and not ctx.has_tire then return NODES.wade_empty end
    local choices = {}
    for _, item in ipairs(junk) do
      choices[#choices + 1] = {
        label = "Trade " .. tostring(item.label),
        action = "trade_junk:" .. tostring(item.id),
        next = "wade_traded",
      }
    end
    if ctx.has_tire then
      choices[#choices + 1] = { label = "Trade old tire", action = "trade_tire", next = "wade_tire" }
    end
    choices[#choices + 1] = { label = "No thanks", next = "wade_empty" }
    return {
      speaker = "Wade",
      text = WADE_TRADE,
      choices = choices,
    }
  end,
}

local STARTS = {
  percy = "percy_start",
  gus = "gus_start",
  ned = "ned_start",
  juno = "juno_start",
  wade = "wade_start",
}

-- The private transition data for each returned node: which choices it had and where each leads.
local NEXT = setmetatable({}, { __mode = "k" })

local function fill(text, ctx)
  local out = text:gsub("{([%w_]+)}", function(key)
    local value = ctx and ctx[key]
    if type(value) == "string" or type(value) == "number" then return tostring(value) end
    return ""
  end)
  return (out:gsub("%s+$", ""))
end

local function render(id, ctx)
  local template = BUILDERS[id] and BUILDERS[id](ctx) or NODES[id]
  if not template then error("Unknown dialogue node: " .. tostring(id)) end
  local node = {
    speaker = template.speaker,
    text = fill(template.text, ctx),
    choices = {},
  }
  local links = {}
  for i, choice in ipairs(template.choices or {}) do
    node.choices[i] = { label = fill(choice.label, ctx) }
    if choice.action then node.choices[i].action = choice.action end
    links[i] = { next = choice.next }
  end
  NEXT[node] = links
  return node
end

-- Percy's letter id: the caller's letter, or the first one when it has not been chosen.
function M.letter_id(ctx)
  local id = ctx and ctx.letter_id
  if id == nil then return 0 end
  id = tonumber(id)
  if not id or id ~= math.floor(id) or not PERCY[id] then
    error("Unknown letter id: " .. tostring(ctx and ctx.letter_id))
  end
  return id
end

function M.start(npc_id, ctx)
  ctx = ctx or {}
  local id = STARTS[npc_id]
  if not id then error("Unknown NPC dialogue: " .. tostring(npc_id)) end
  return render(id, ctx)
end

function M.choose(node, choice_index, ctx)
  local links = NEXT[node]
  if not links then error("Not a staff dialogue node") end
  local link = links[choice_index]
  if not link or not link.next then return nil end
  return render(link.next, ctx or {})
end

-- The lines after the shop closes: a purchase gets Gus's build line, no purchase gets his hold line.
function M.gus_built(furniture_label)
  return render("gus_built", { furniture = furniture_label or "furniture" })
end

function M.gus_held()
  return render("gus_held", {})
end

-- Wade's trade-panel outcomes, also used when the panel hands back to his talk box.
function M.wade_empty() return render("wade_empty", {}) end
function M.wade_traded() return render("wade_traded", {}) end
function M.wade_tire() return render("wade_tire", {}) end
function M.wade_trade(ctx) return render("wade_trade", ctx or {}) end

M.PERCY = PERCY

return M
