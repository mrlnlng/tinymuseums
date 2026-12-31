-- The museum's layout: twelve rooms on two floors. This file is the source: edit it by hand, nothing generates it.
-- In room units, a visitor being 164 high: `x` runs right from the room's left end, `up` is the height of a thing's
-- lower edge above the ground floor (0 when absent; what stands in a room upstairs is measured from that room's own
-- floor), `h` its painted height. Lists run from the back to the front.
-- A new room goes at the end: a room's place in the list is its place in the shared world, and saved doors go by it.
return {
  visitor = 164,
  pitch = 4000, -- from one room's left end to the next one's
  wall = 740, -- from the feet to the top of the cornice
  back = 49.5, -- how far up the picture the wall meets the floor, behind the feet: where the arches stand
  upstairs = 400, -- how far the upper floor is above the ground floor
  edge = 60, -- how near a closed wall feet may go, so that the whole visitor stays in view
  -- `floor`, `cell` { column, row } and `size` { columns, rows } place a room on the map; `tint` is its colour there only.
  rooms = {
    { id = "foyer", name = "Foyer", w = 3560, floor = 1, cell = { 0, 0 }, tint = "#fbd9cb" },
    { id = "great", name = "Great hall", w = 1700, floor = 1, cell = { 1, 0 }, tint = "#c4e2b1",
      -- Its upper floor: a place to go to on the map, but not another room.
      balcony = { id = "balcony", name = "Great hall balcony", cell = { 1, 0 }, tint = "#fdf1dc" } },
    { id = "green", name = "Green gallery", w = 1950, floor = 1, cell = { 1, 1 }, size = { 2, 1 }, tint = "#d7e6bf" },
    { id = "pond", name = "Pond bay", w = 3420, floor = 1, cell = { 1, 2 }, size = { 2, 1 }, tint = "#cbe6e2" },
    { id = "westbay", name = "West bay", w = 2760, floor = 2, cell = { 1, 1 }, tint = "#cddef4" },
    { id = "bluewest", name = "Blue west bay", w = 2560, floor = 2, cell = { 1, 2 }, tint = "#cddef4" },
    { id = "blue", name = "Blue gallery", w = 2950, floor = 2, cell = { 2, 2 }, tint = "#cddef4" },
    { id = "blueeast", name = "Blue east bay", w = 2260, floor = 2, cell = { 2, 1 }, tint = "#cddef4" },
    { id = "cafe", name = "Museum café", w = 2640, floor = 1, cell = { 0, 1 }, tint = "#fbd9cb" },
    { id = "fun", name = "Fun Zone", w = 3020, floor = 2, cell = { 0, 0 }, size = { 1, 2 }, tint = "#fbd9cb" },
    { id = "party", name = "Photo booth", w = 1620, floor = 2, cell = { 0, 2 }, tint = "#fbd9cb" },
    { id = "gift", name = "Gift shop", w = 1500, floor = 1, cell = { 0, 2 }, tint = "#fbd9cb" },
  },
  -- Rooms that more doors and more paintings open: on from the gift shop's left end, and from the pond bay's right one.
  -- The door rooms' places are kept free, so neither kind moves the other.
  annex = {
    door = { name = "Doors", w = 1700, tint = "#eadcc9", most = 8, from = "gift" },
    art = { name = "New gallery", w = 2500, tint = "#cbe6e2", from = "pond", mounts = { 500, 1000, 1500, 2000 } },
  },
  -- Two-way openings. A front room's visitor walks up into an arch in its back wall, and comes out on a runner at the
  -- front of the back room's floor: { front room, arch x, back room, runner x }. Between left and right rooms the floor
  -- runs on. `up`: on the great hall's balcony.
  arch = { w = 200, h = 280 },
  arches = {
    { "foyer", 490, "cafe", 540 }, { "cafe", 2260, "gift", 950 }, { "great", 850, "green", 700 }, { "green", 1080, "pond", 1348 },
    { "fun", 2600, "party", 1130 }, { "great", 1068, "westbay", 1320, up = true }, { "westbay", 190, "bluewest", 190 },
    { "blueeast", 1470, "blue", 1800 },
  },
  sides = { { "foyer", "great" }, { "cafe", "green" }, { "fun", "great" }, { "westbay", "blueeast" }, { "bluewest", "blue" } },
  -- Red stairs, seen from the front, by their number on the map: the foot's x in its room, and the top's in the upper
  -- one. The top stands 36 to the right of the foot.
  stairs = {
    { room = "great", foot = 1454, to = "great", top = 1490 },
    { room = "cafe", foot = 210, to = "fun", top = 348 },
    { room = "pond", foot = 2950, to = "blue", top = 2730 },
  },
  stair = { half = 150 }, -- how far a stair reaches to either side of its middle
  rail = { 1333, 1610 }, -- the gap in the balcony's rail where the stair comes up
  places = {
    -- The front door: visits start here, coming in from the front edge.
    { id = "entrance", room = "foyer", x = 1620 },
    { id = "hero", room = "great", x = 200 },
    { id = "home", room = "foyer", x = 190 },
    { id = "atelier", room = "foyer", x = 750 },
    { id = "help", room = "foyer", x = 2080 },
    { id = "green", room = "green", x = 520 },
    { id = "odyssey", room = "pond", x = 1230 },
    { id = "pond", room = "pond", x = 1910 },
    { id = "westbay", room = "westbay", x = 590 },
    { id = "bluewest", room = "bluewest", x = 540 },
    { id = "blueeast", room = "blueeast", x = 1080 },
    { id = "cafe", room = "cafe", x = 1390 },
    { id = "fun", room = "fun", x = 1130 },
    { id = "auction", room = "fun", x = 1626 },
    { id = "photo", room = "party", x = 676 },
    { id = "gift", room = "gift", x = 730 },
    { id = "ochre", room = "gift", x = 741 },
  },
  -- Every painting stands on the same line, as in the web's hall: under it its paper plaque, over it its title in
  -- script, which ends below the tinsel. `up`: its lower edge; `aside`: how far beside it a visitor stops, so that
  -- they hide neither. On a phone (470 seen across) a whole one is seen from there.
  hang = { up = 152, high = 463, widest = 425, plaque = 112.5, plaque_w = 140, plaque_aspect = 400 / 811, aside = 125 },
  -- By slot index from 0: never reorder these, or the owner's collection moves about. Seen from its left unless
  -- `stand` says where; `balcony` is measured from the great hall's upper floor. The one below hangs under its boards.
  mounts = {
    { room = "pond", x = 820 },
    { room = "bluewest", x = 540 },
    { room = "great", x = 500, high = 205 },
    { room = "green", x = 520 },
    { room = "blueeast", x = 1080 },
    { room = "westbay", x = 590 },
    { room = "blue", x = 1660 },
    { room = "great", x = 600, balcony = true },
    { room = "green", x = 1480 },
    { room = "foyer", x = 1245 },
    { room = "westbay", x = 1170 },
    { room = "westbay", x = 1740 },
    { room = "pond", x = 300 },
    { room = "pond", x = 2400 },
    { room = "westbay", x = 2250 },
    { room = "blue", x = 500 },
    { room = "blue", x = 1080 },
    { room = "blue", x = 2240 },
    { room = "fun", x = 2130 },
    { room = "bluewest", x = 1050 },
    { room = "bluewest", x = 1560 },
    { room = "bluewest", x = 2070 },
    { room = "foyer", x = 2920 },
    { room = "blueeast", x = 500 },
    { room = "cafe", x = 690, stand = 815 },
    { room = "blueeast", x = 1950 },
  },
  fixed_painting = { id = "scenery-odyssey-painting", sprite = "scenery-odyssey-painting", room = "pond", x = 1590, up = 152, w = 327.7, h = 463 },
  -- `set_in`: a door against the wall, its foot on the wall's line; `w` is its painted width.
  wall_art = {
    { id = "member-door", sprite = "member-door", room = "foyer", x = 190, h = 251, w = 157.8, set_in = true },
    { id = "member-padlock", sprite = "member-padlock", room = "foyer", x = 187, up = 142.5, h = 44 },
    { id = "atelier-door", sprite = "atelier-door", room = "foyer", x = 750, h = 262, w = 195, set_in = true },
    { id = "atelier-sign", sprite = "atelier-sign", room = "foyer", x = 750, up = 317, h = 46 },
    { id = "entrance-door", sprite = "entrance-door", room = "foyer", x = 1720, h = 251, w = 185.3, set_in = true },
    { id = "odyssey-door", sprite = "odyssey-door", room = "pond", x = 1230, h = 284, w = 217.7, set_in = true },
    { id = "pond-forest-door", sprite = "pond-forest-door", room = "pond", x = 1910, h = 284, w = 217.7, set_in = true },
    { id = "cafe-sign", sprite = "cafe-sign", room = "cafe", x = 1480, up = 297, h = 57 },
    { id = "cafe-buy-matcha", sprite = "cafe-buy-matcha", room = "cafe", x = 1060, up = 175, h = 115 },
    { id = "cafe-menu", sprite = "cafe-menu", room = "cafe", x = 1920, up = 175, h = 115 },
    { id = "cafe-thanks-board", sprite = "cafe-thanks-board", room = "cafe", x = 2070, up = 169, h = 126 },
    { id = "guestboard-board", sprite = "guestboard-board", room = "fun", x = 820, up = 190, h = 235 }, -- its notes are drawn over the world, so they hang over every head
    { id = "gift-shop-button", sprite = "gift-shop-button", room = "gift", x = 730, up = 306, h = 39 },
  },
  signs = {
    { id = "visitor-center", text = "Visitor Center", room = "foyer", x = 1720, up = 316, w = 251, h = 55 },
    { id = "your-room", text = "Your Room", room = "foyer", x = 190, up = 316, w = 197, h = 50 },
    { id = "the-odyssey-dash", text = "The Odyssey Dash", room = "pond", x = 1230, up = 345, w = 273, h = 52 },
    { id = "lily-pond", text = "Lily Pond", room = "pond", x = 1910, up = 345, w = 186, h = 52 },
    { id = "fun-zone-sign", sprite = "fun-zone-sign", room = "fun", x = 1260, up = 322, w = 273, h = 61 },
    { id = "gift-shop-sign", sprite = "gift-shop-sign", room = "gift", x = 730, up = 352, w = 306, h = 68 },
    { id = "gift-shop-note", sprite = "gift-shop-note", room = "gift", x = 1102, up = 155, w = 339, h = 164 },
  },
  -- Small lights on the wall, between the frames: room, x, up.
  sconces = {
    { "great", 240, 480, balcony = true }, { "foyer", 1530, 480 }, { "foyer", 2300, 480 }, { "foyer", 615, 480 }, { "foyer", 3420, 480 }, { "westbay", 2620, 480 },
    { "party", 360, 480 }, { "party", 990, 480 }, { "green", 830, 480 }, { "green", 1800, 480 }, { "pond", 1230, 480 },
    { "pond", 2090, 480 }, { "blue", 790, 480 }, { "blue", 1950, 480 }, { "blueeast", 790, 480 }, { "blueeast", 1470, 480 },
    { "gift", 330, 480 }, { "cafe", 1060, 480 }, { "cafe", 1880, 480 }, { "fun", 1500, 480 }, { "fun", 2600, 480 },
  },
  -- What stands about has its foot `deep` up the floor, between the wall and the row people walk on, which passes in front.
  deep = 26,
  stands = {
    { id = "christmas-tree", sprite = "christmas-tree", room = "foyer", x = 2530, h = 317, deep = 30 },
    { id = "gift-left", sprite = "gift-left", room = "foyer", x = 2430, h = 68, deep = 18 },
    { id = "gift-right", sprite = "gift-right", room = "foyer", x = 2630, h = 68, deep = 18 },
    { id = "help-cat", sprite = "help-cat", room = "foyer", x = 2080, up = 85, h = 115 },
    { id = "help-center", sprite = "help-center", room = "foyer", x = 2080, h = 328 },
    { id = "signpost", sprite = "signpost", room = "foyer", x = 2300, h = 148, text = "To Exhibition" },
    { id = "atelier-column", sprite = "atelier-column", room = "foyer", x = 930, h = 115 },
    { id = "atelier-rule-book", sprite = "atelier-rule-book", room = "foyer", x = 930, up = 107, h = 77 },
    { id = "stand-0", sprite = "pedestal-1", room = "foyer", x = 1530, h = 191, stand = 0 },
    { id = "stand-1", sprite = "pedestal-3", room = "foyer", x = 3210, h = 191, stand = 1 },
    { id = "booth-stage", sprite = "booth-stage", room = "party", x = 676, h = 355 },
    { id = "booth-santa", sprite = "booth-santa", room = "party", x = 664, up = 242, h = 33 },
    { id = "booth-balloon-pink", sprite = "booth-balloon-pink", room = "party", x = 960, h = 230 },
    { id = "booth-balloon-yellow", sprite = "booth-balloon-yellow", room = "party", x = 359, up = 55, h = 230 },
    { id = "booth-table", sprite = "booth-table", room = "party", x = 403, h = 115 },
    { id = "booth-party", sprite = "booth-party", room = "party", x = 397, up = 98, h = 68 },
    { id = "booth-glasses", sprite = "booth-glasses", room = "party", x = 413, up = 87, h = 44 },
    { id = "booth-moustache", sprite = "booth-moustache", room = "party", x = 439, up = 81, h = 30 },
    { id = "booth-bow", sprite = "booth-bow", room = "party", x = 368, up = 57, h = 68 },
    { id = "cafe-cat-1", sprite = "cafe-cat-1", room = "cafe", x = 1752, up = 112, h = 164 },
    { id = "cafe-front", sprite = "cafe-front", room = "cafe", x = 1480, h = 262 },
    { id = "guestboard-sit-area", sprite = "guestboard-sit-area", room = "fun", x = 1290, h = 284 },
    { id = "npc-sothebys", sprite = "npc-sothebys", room = "fun", x = 1670, up = 80, h = 82 },
    { id = "sothebys-desk", sprite = "sothebys-desk", room = "fun", x = 1670, h = 131 },
    { id = "stand-2", sprite = "pedestal-2", room = "green", x = 830, h = 191, stand = 2 },
    { id = "stand-3", sprite = "pedestal-4", room = "westbay", x = 880, h = 191, stand = 3 },
    { id = "stand-4", sprite = "pedestal-4", room = "westbay", x = 1455, h = 191, stand = 4 },
    { id = "coin", sprite = "coin", room = "pond", x = 560, h = 33 },
    { id = "stand-5", sprite = "pedestal-5", room = "pond", x = 2700, h = 191, stand = 5 },
    { id = "stand-6", sprite = "pedestal-5", room = "blue", x = 790, h = 191, stand = 6 },
    { id = "stand-7", sprite = "pedestal-1", room = "blue", x = 1370, h = 191, stand = 7 },
    { id = "stand-8", sprite = "pedestal-3", room = "blueeast", x = 790, h = 191, stand = 8 },
    { id = "stand-9", sprite = "pedestal-2", room = "blueeast", x = 1660, h = 191, stand = 9 },
    { id = "stand-10", sprite = "pedestal-1", room = "blue", x = 1950, h = 191, stand = 10 },
    { id = "stand-11", sprite = "pedestal-2", room = "blue", x = 60, h = 191, stand = 11 },
    { id = "gift-shop", sprite = "gift-shop", room = "gift", x = 730, h = 301 },
    { id = "npc-ochre", sprite = "npc-ochre", room = "gift", x = 741, up = 120, h = 82, crop = 0.62 },
  },
  people = {
    { id = "percy", sprite = "npc-percy", room = "foyer", x = 1910, left = true, live = "fixed" },
    { id = "moss", sprite = "npc-wade", room = "pond", x = 2090, left = true, live = "fixed" },
    { id = "kip", sprite = "npc-kip", room = "foyer", walk = { 1000, 1570 }, live = "shift-B" },
    { id = "pip", sprite = "npc-pip", room = "foyer", walk = { 2250, 2760 }, live = "one-per-visit" },
    { id = "opal", sprite = "npc-opal", room = "cafe", walk = { 1180, 1710 }, live = "shift-A" },
    { id = "bram", sprite = "npc-gus", room = "fun", walk = { 920, 1580 }, live = "one-per-visit" },
    { id = "button", sprite = "npc-juno", room = "green", walk = { 300, 1340 }, live = "one-per-visit" },
    { id = "tuck", sprite = "npc-tuck", room = "blue", walk = { 380, 1500 }, live = "shift-A" },
    { id = "sorrel", sprite = "npc-sorrel", room = "blueeast", walk = { 620, 1700 }, live = "shift-B" },
  },
}
