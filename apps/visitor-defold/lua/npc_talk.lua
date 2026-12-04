-- What each NPC says when the visitor talks to them (out/npc-talk/mock.png): a talk box along the bottom
-- with an ID card, three short lines and page dots. Every face in npc_cast.lua's CAST has an entry:
-- kind "staff" (the three who work here) or "visitor" (everyone else, with a reason for the pass), and
-- nine short, plain-data lines the owner can edit. No Defold calls.
local M = {}

-- The staff: the mice and the pigeon. Everyone else visits. The cast's role stays in npc_cast.lua for
-- npc-layer jobs; a visitor's card and subtitle use the reason below.
M.STAFF = { pip = true, bram = true, percy = true }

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

  thimble = {
    kind = "visitor", reason = "here for the costume atelier",
    lines = {
      "That velvet cape in the atelier! I would mend its hem for free.",
      "I came to see the costumes up close. The stitching is so brave.",
      "A loose thread is not a flaw. It is a little invitation to mend.",
      "I always carry a needle. Museum benches have the roughest seams.",
      "The exhibition banners are beautiful. Who shortened them? Perfectly done.",
      "I am not working today. I am just admiring everyone's elbows.",
      "The gift shop has a tiny sewing kit. I bought three. For friends.",
      "Pond water and good linen do not agree. I keep my skirt well back.",
      "One day I will sit in the hall and quilt the whole afternoon away.",
    },
  },
  fig = {
    kind = "visitor", reason = "adores a good frame",
    lines = {
      "Look at that corner joint. Whoever framed this cared a great deal.",
      "A frame is a painting's coat. It should fit at the shoulders.",
      "I came for the exhibition frames, honestly. The art is a bonus.",
      "That gold leaf is applied by someone with very steady hands.",
      "The hall frames are older than they look. You can hear the wood settle.",
      "I am not here to fix anything. I am here to appreciate. Mostly.",
      "The pond painting needs a wider frame. All that sky wants room.",
      "My tea at home has gold flecks in it. Old habit. No regrets.",
      "If a frame creaks, it is usually just settling in. Or complaining.",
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
  hazel = {
    kind = "visitor", reason = "loves a good frame",
    lines = {
      "I measure twice and frame once. Today I am only measuring.",
      "A good frame should disappear. Like a good host, it just holds the room.",
      "The exhibition walls are a little shy. They need art to lean on.",
      "I keep offcuts in a basket at home. They become bookmarks, mostly.",
      "The pond painting looks damp. I hope they let it breathe a day first.",
      "Gift shop frames are small, but they still deserve proper corners.",
      "The atelier mirror has a frame too. It is very vain about it.",
      "If you see a crooked frame, tell me gently. I will hear it anyway.",
      "My ruler has a name. Do not ask. It is a private ruler.",
    },
  },
  dot = {
    kind = "visitor", reason = "reads every label",
    lines = {
      "I read every label in the exhibition. Twice, if the artist is funny.",
      "The gallery registrar would love this place. I would too, if I worked here.",
      "I keep a little notebook of titles. It is getting wonderfully long.",
      "The hall's ledger has a page for lost buttons. I want to know more.",
      "The atelier inventory must be wild. Sequins by weight, I imagine.",
      "The pond show has a guest book. I signed it for the frogs.",
      "If a painting is shy, I give it a nicer entry in my notebook.",
      "I label my own bookshelves at home. Future me is very grateful.",
      "The gift shop postcards are a good way to remember a visit.",
    },
  },
  mabel = {
    kind = "visitor", reason = "night-owl regular",
    lines = {
      "I visit after dark, when the museum is a different place entirely.",
      "The paintings whisper a bit at closing time. It is mostly the radiators.",
      "The hall at midnight feels like a held breath. A good one.",
      "I check the doors twice and the pond once. The pond checks me back.",
      "The atelier mannequins are excellent company. They never interrupt.",
      "The exhibition gets eerie at night. Beautiful eerie, mostly.",
      "I bring a flask of cocoa and a very serious torch.",
      "The gift shop window at night looks like a tiny, cosy planet.",
      "If you ever get locked in, knock three times. I will hear you.",
    },
  },
  clove = {
    kind = "visitor", reason = "gives her friends tours",
    lines = {
      "I bring my friends here and give them the tour. They love it, mostly.",
      "The hall has a flow. Follow it and you will end up somewhere good.",
      "First tip: look up. The frames are as good as the paintings.",
      "The atelier is for trying things on. I tell my friends: be twirly.",
      "The pond is out back. Take the path and leave a little time.",
      "The exhibition changes, but the bench stays. Good bench.",
      "I have a three-stop tour and one very good joke. Ask me later.",
      "If you get lost, find a window. Windows never lie about the pond.",
      "My friends keep coming back, so I must be doing something right.",
    },
  },
  nell = {
    kind = "visitor", reason = "reads every plaque",
    lines = {
      "I read every plaque in this museum. Even the tiny ones by the doors.",
      "The hall ledger goes back years. Some pages smell like the pond.",
      "The exhibition has a file of every label ever printed. I want to see it.",
      "I take notes on paper, in pencil. Ink is too sure of itself.",
      "The atelier fabric samples must be filed by colour and nerve.",
      "The pond log has weather, fish, and one very dramatic swan.",
      "I mend my own books with wheat paste and patience. Mostly patience.",
      "If you write a letter to the museum, it might outlive us both.",
      "Quiet rooms have the loudest histories. That is my theory.",
    },
  },
  miso = {
    kind = "visitor", reason = "here for the gift shop",
    lines = {
      "I came for the gift shop postcards. I collect one from every visit.",
      "The storeroom keeper here must be a genius. Everything has a shelf.",
      "The hall decorations live in boxes, I am told. Box 27 is mysterious.",
      "The exhibition crates arrive smelling of elsewhere. I love that.",
      "The atelier has more ribbon than any one museum should. Wonderful.",
      "Gift shop restocks are a little puzzle. Stickers go by the moon.",
      "The pond gear is in the blue crate. The blue crate is in the other room.",
      "I label my shelves at home in pencil. Ink is too sure of itself.",
      "Ask me for anything. I will say 'probably' and then find it.",
    },
  },
  pearl = {
    kind = "visitor", reason = "visits her favourite painting",
    lines = {
      "I come to visit my favourite painting. We have a standing appointment.",
      "The hall's big piece likes a cool wall and a wide audience.",
      "The exhibition paintings get a rest between shows. We all do.",
      "The atelier's costume portraits are surprisingly heavy. All that silk.",
      "Dust is the enemy, but a soft brush is the friend. Go gently.",
      "The pond paintings get a little blue in winter. I tell them stories.",
      "Gift shop prints are copies, but the looking is the same.",
      "If you stand very still in front of a painting, it opens a door.",
      "I have looked at the same painting for years. It still has more.",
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
