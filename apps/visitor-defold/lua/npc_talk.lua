-- What each NPC says when the visitor talks to them (out/npc-talk/mock.png): a talk box along the bottom
-- with an ID card, three short lines and page dots. Every face in npc_cast.lua's CAST has an entry:
-- kind "staff" (the ten who work here) or "visitor" (everyone else, with a reason for the pass), and
-- nine short, plain-data lines the owner can edit. No Defold calls.
local M = {}

-- The staff: everyone who works here, from the bellhops to the telegram dove. Everyone else visits.
-- The cast's role stays in npc_cast.lua for npc-layer jobs; a visitor's card and subtitle use the
-- reason below.
M.STAFF = { pip = true, bram = true, percy = true, tuck = true, bun = true, sprig = true, button = true, kip = true, sorrel = true, opal = true }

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
      "Welcome in! Mind the tree. It is very proud of its ornaments.",
      "Bellhop rule one: carry gently, greet warmly, never rush a guest.",
      "The hall looks grand, but the best bits are the small ones. Look low.",
      "I once carried a whole exhibition upstairs in one afternoon. Do not tell.",
      "The pond path is muddy past the second bench. Wear the good boots.",
      "If a door looks closed, it is probably just being shy. Try the handle.",
      "The gift shop has a bell. Please ring it. It makes the shopkeeper smile.",
      "Atelier fittings run long because everyone wants one more twirl.",
      "I keep a spare umbrella by the desk. It has been borrowed forty times.",
    },
  },
  percy = {
    kind = "staff",
    lines = {
      "Post for the museum! Mostly bills, but sometimes a lovely card.",
      "The hall desk has a little tray for letters. I check it twice.",
      "The pond gets the best post. Fishermen write very patient letters.",
      "I once delivered a letter to the wrong painting. It was very apologetic.",
      "The atelier orders fabric by the roll. My bag is mostly string now.",
      "The exhibition invites are my favourite. They smell like possibility.",
      "Gift shop orders are small and cheerful. Stickers, mostly.",
      "If a letter is for you, I will find you. That is the whole job.",
      "I walk the same route every day. It still surprises me.",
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
      "Need a hand with that bag? I can take it as far as the desk.",
      "Every bag has a story. Most of them are about souvenirs.",
      "I stack them light on top, heavy at the bottom. Like a good cake.",
      "The hall steps are gentle. It is the front step that bites.",
      "I once carried a hatbox that turned out to be full of postcards.",
      "The desk keeps a neat row of labels. I like a tidy arrival.",
      "If your case is heavy, we can sit a moment. The bench is right there.",
      "The pond path is no place for wheels. I learned that kindly.",
      "I always check the handles twice. Then I check them again.",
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
      "Going up? The lift is small but it knows every floor.",
      "I press the button, you watch the doors. We make a good team.",
      "The board by the lift lists the day's rooms. I keep it tidy.",
      "The doors close slowly on purpose. No one likes a rushed arrival.",
      "I have ridden this lift more times than I can count. It never complains.",
      "Between floors there is a little quiet. I like that part.",
      "The old brass button is warm in the afternoon. Sun through the glass.",
      "If the lift is busy, the stairs are lovely. Just slower.",
      "I say good morning to everyone. Some of them even answer.",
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
    kind = "visitor", reason = "here for the lily pond",
    lines = {
      "I come every Thursday to sketch the lilies. They never hold still.",
      "The pond is quiet in the morning. The frogs are the loud ones.",
      "I brought the wrong pencil today. Soft when I wanted sharp.",
      "Have you seen the pond out back? The light there is worth the walk.",
      "The exhibition has a painting of a pond. It is almost right.",
      "I sit on the third bench and draw until my tea goes cold.",
      "There is a heron who visits. We have an understanding.",
      "The hall is lovely, but the lily pads have more to say.",
      "If you find a green pencil by the bench, it is probably mine.",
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
