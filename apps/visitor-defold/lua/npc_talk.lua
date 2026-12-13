-- What each NPC says when the visitor talks to them (out/npc-talk/mock.png): a talk box along the bottom
-- with an ID card, three short lines and page dots. Every face in npc_cast.lua's CAST has an entry:
-- kind "staff" (the eleven who work here) or "visitor" (everyone else, with a reason for the pass), and
-- nine short, plain-data lines the owner can edit. No Defold calls.
local M = {}

-- The staff: everyone who works here, from the bellhops to the telegram dove. Everyone else visits.
-- The cast's role stays in npc_cast.lua for npc-layer jobs; a visitor's card and subtitle use the
-- reason below.
M.STAFF = { pip = true, bram = true, percy = true, tuck = true, bun = true, sprig = true, button = true, kip = true, sorrel = true, opal = true, moss = true }

M.TALK = {
  pip = {
    kind = "staff",
    lines = {
      "Stamps are small, but they prove you were here. That counts for a lot.",
      "The hall's stamp is my favourite. It has a tiny doorway in the ink.",
      "If your card looks empty, come find me. Empty cards are just waiting.",
      "I keep the stamp pad damp and the drawers tidy. Small rituals, mostly.",
      "The atelier has the prettiest stamps. Costumes leave glitter behind.",
      "Gift shop stamps are the loudest. All those little paper bags.",
      "Exhibition stamps change with the show. I get a new one to fuss over.",
      "The pond stamp smells faintly of rain. I have no idea why. I love it.",
      "Tip for new visitors: stamp first, wander after. Then you can relax.",
    },
  },
  bram = {
    kind = "staff",
    lines = {
      "Welcome to Tiny Museum! Please, make yourself at home.",
      "Need a hand with that? Allow me.",
      "Not quite right? Just say the word, and we'll fix it in a jiffy.",
      "Five-star service, coming right up!",
      "A bellhop's work is mostly little things, done with great care.",
      "Ned and Juno keep the crew in fine spirits. I just keep the brass polished.",
      "If you need anything carried, mended, or politely lifted, I'm your bellhop.",
      "The best rooms are the ones someone has made their own. Take your time with yours.",
      "No task is too small here. A tidy corner can change a whole afternoon.",
    },
  },
  percy = {
    kind = "staff",
    lines = {
      "Special delivery! Well, all deliveries are special. But this one is *very* special.",
      "You remind me of Wally, you know. Same spark.",
      "Signed, sealed, and only slightly pecked.",
      "The hall desk has a little tray for letters. I check it twice.",
      "The pond gets the best post. Fishermen write very patient letters.",
      "I once delivered a letter to the wrong painting. It was very apologetic.",
      "The atelier orders fabric by the roll. My bag is mostly string now.",
      "The exhibition invites are my favourite. They smell like possibility.",
      "If a letter is for you, I will find you. That is the whole job.",
    },
  },
  tuck = {
    kind = "staff",
    lines = {
      "Evening welcome. The lamps are lit and the halls have gone quiet.",
      "A night bellhop mostly carries quiet things. Coats, keys, sleepy guests.",
      "The hall keeps a night-light by the desk. It makes the paintings look brave.",
      "I know every creaky board between the door and the seats.",
      "If you are here late, you are welcome. Late visitors are the calm ones.",
      "The pond is silver after dark. The frogs keep their voices down.",
      "I fold the day's programs and leave them neat for the morning.",
      "The atelier lights stay on sometimes. I leave them a little longer.",
      "A good night is when nothing needs carrying and everyone is home.",
    },
  },
  bun = {
    kind = "staff",
    lines = {
      "Welcome to the paint counter! Every colour here started as a little blob in a pot.",
      "Red and yellow make orange. Blue and yellow make green. I never get tired of it.",
      "Try mixing a few swatches! Two colours go in, one brand new colour comes out.",
      "I keep my brushes clean and my pots closed. A happy pot is a closed pot.",
      "Ochre is my name and my favourite colour. Warm like toast, soft like a sunny wall.",
      "A little paint goes a long way. A big dab makes a bold stroke!",
      "If a colour looks muddy, add a touch of white. Muddy colours just need a friend.",
      "Not sure what to paint? Pick a colour you like and see where it takes you.",
      "Some days I mix a colour so lovely I forget to sell it. Then I just look at it.",
    },
  },
  sprig = {
    kind = "staff",
    lines = {
      "Coats here, please. I keep them warm and sorted by colour.",
      "A good coat check is quiet. You hand it over, I give you a ticket.",
      "The rail gets crowded on rainy days. Everyone brings the weather in.",
      "I found a forgotten glove once. It waited by the desk for a week.",
      "The atelier rail is my favourite. So many interesting sleeves.",
      "Your ticket is the little card. Please keep it dry.",
      "I match umbrellas to owners by the way they shake them out.",
      "The hall desk has a drawer of spare buttons. I contribute.",
      "At closing I count the hangers. It is a calm sort of arithmetic.",
    },
  },
  button = {
    kind = "staff",
    lines = {
      "Tricky knot? Tiny screw? Leave it to Juno!",
      "I keep a kit in my apron: string, screws, a biscuit, and one mystery key.",
      "If it wobbles, creaks, or sticks, I can probably persuade it to behave.",
      "Ned carries the heavy things. I make sure the handles stay on.",
      "The lift is older than both of us, but it has excellent manners.",
      "A loose hinge is just a door asking for a friend.",
      "I fixed the hall clock once. It kept perfect time for a whole afternoon.",
      "There's a knack to opening a stuck drawer. Mostly patience, then a firm wiggle.",
      "Gus says five-star care. I say bring a screwdriver and a snack.",
    },
  },
  kip = {
    kind = "staff",
    lines = {
      "Welcome to the museum. The door is heavy, so let me help.",
      "I stand here most days. You see a lot of good coats go by.",
      "The door sticks in the rain. A firm, polite push does it.",
      "I keep an eye on the step. It is older than both of us.",
      "People arrive in a hurry and leave unhurried. That is the job.",
      "The hall looks best from the doorway, just before you go in.",
      "I know the regulars by their umbrellas.",
      "If the door is shut, knock. I am probably right here.",
      "A good door should feel like an invitation. This one does.",
    },
  },
  sorrel = {
    kind = "staff",
    lines = {
      "Parcel for the museum! I will leave it at the desk.",
      "Courier rule one: the address matters more than the hurry.",
      "The hall desk has a shelf for deliveries. I keep it straight.",
      "The board by the door lists where things go. Very useful.",
      "I once walked a parcel to the wrong wing. The paintings forgave me.",
      "The atelier orders arrive soft and squishy. Fabric, usually.",
      "The pond parcels are light. Fishing line and very small boots.",
      "I tie my knots twice. The first one is a draft.",
      "If a parcel is for you, I will find you. That is the pleasure.",
    },
  },
  opal = {
    kind = "staff",
    lines = {
      "Telegram! Short and sweet, that is how I like them.",
      "I carry the little papers in a satchel by the board.",
      "The hall board is where messages gather. I keep them dry.",
      "A telegram should arrive like a friendly tap on the shoulder.",
      "The painting wing is my favourite stop. Good light for reading.",
      "The desk keeps a tray for notes. I never miss it.",
      "I fly the long way round the pond. It is worth the view.",
      "If the message is good, I wait a moment to see the smile.",
      "Words travel better when they are carried gently.",
    },
  },

  moss = {
    kind = "staff",
    lines = {
      "Step right up! Today's special: a boot. Slightly used. Very rare.",
      "Got fish? I've got stamps. Let's make a trade!",
      "It was THIS big. No, bigger. You had to be there.",
      "The pond keeps its secrets. Mostly old boots, but secrets all the same.",
      "Fish are like guests. Some want to chat, some just want the quiet.",
      "If you hook something that isn't a fish, bring it over. I collect the strange ones.",
      "The big golden one's been down there for years. We have an arrangement.",
      "A full bucket is a good day. An empty one is still a day at the pond.",
      "Take your time. The water isn't going anywhere, and neither am I.",
    },
  },
}

-- The session's place in each NPC's lines: each talk shows the next three, and the one after that
-- starts three further on. Nine lines each means a visitor hears every line before any repeats.
local cursor = {}

-- The three lines this talk shows, and the point the next talk starts from. A completed or dismissed
-- talk still counts as a talk: it is the visit that rotates, not the number of taps.
function M.pick(id)
  local talk = M.TALK[id]
  if not talk then error("Unknown NPC talk: " .. tostring(id)) end
  local n = #talk.lines
  local at = (cursor[id] or 0) % n
  local out = {}
  for i = 0, 2 do out[i + 1] = talk.lines[(at + i) % n + 1] end
  cursor[id] = (at + 3) % n
  return out
end

-- The card's kind, subtitle and lines (for the GUI and tests).
function M.card(id)
  local talk = M.TALK[id]
  if not talk then error("Unknown NPC talk: " .. tostring(id)) end
  if talk.kind == "staff" then return "staff" end
  return "visitor", talk.reason or "visiting"
end

function M.staff(id) return M.STAFF[id] == true end

-- The stub's four-digit number: stable per NPC for every visit.
function M.number(id)
  local n = 0
  for i = 1, #id do n = (n * 31 + id:byte(i)) % 10000 end
  return string.format("%04d", n)
end

local MONTHS = { "JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC" }
-- The pass's "ADMIT ONE · DEC 3": today's date, as the mock prints it.
function M.date(when)
  local t = os.date("*t", when)
  return MONTHS[t.month] .. " " .. t.day
end

function M.reset() cursor = {} end

return M
