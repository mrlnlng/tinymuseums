-- The museum's layout: seven rooms on two floors. This file is the source: edit it by hand, nothing generates it.
-- In room units, a visitor being 164 high: `x` runs right from the room's left end, `up` is the height of a thing's
-- lower edge above the ground floor (0 when absent; what stands in a room upstairs is measured from that room's own
-- floor), `h` its painted height. Lists run from the back to the front.
-- A new room goes at the end: a room's place in the list is its place in the shared world, and saved doors go by it.
return {
  visitor = 164,
  pitch = 5000, -- from one room's left end to the next one's
  wall = 740, -- from the feet to the top of the cornice
  back = 49.5, -- how far up the picture the wall meets the floor, behind the feet: where the arches stand
  upstairs = 400, -- how far the upper floor is above the ground floor
  edge = 60, -- how near a closed wall feet may go, so that the whole visitor stays in view
  -- `floor`, `cell` { column, row } and `size` { columns, rows } place a room on the map; `tint` is its colour there only.
  rooms = {
    { id = "foyer", name = "Foyer", w = 4200, floor = 1, cell = { 0, 0 }, tint = "#fbd9cb" },
    { id = "great", name = "Great hall", w = 1880, floor = 1, cell = { 1, 0 }, tint = "#c4e2b1",
      -- Its upper floor: a place to go to on the map, but not another room.
      balcony = { id = "balcony", name = "Great hall balcony", cell = { 1, 0 }, tint = "#fdf1dc" } },
    { id = "pond", name = "Pond gallery", w = 4270, floor = 1, cell = { 1, 1 }, size = { 2, 1 }, tint = "#cbe6e2" },
    { id = "west", name = "West gallery", w = 4170, floor = 2, cell = { 1, 1 }, tint = "#cddef4" },
    { id = "east", name = "East gallery", w = 4170, floor = 2, cell = { 2, 1 }, tint = "#cddef4" },
    { id = "cafe", name = "Café & gift shop", w = 4250, floor = 1, cell = { 0, 1 }, tint = "#fbd9cb" },
    { id = "fun", name = "Fun Zone", w = 4120, floor = 2, cell = { 0, 0 }, size = { 1, 2 }, tint = "#fbd9cb" },
  },
  -- Rooms that more doors and more paintings open: on from the café's left end, and from the pond gallery's right one.
  -- The door rooms' places are kept free, so neither kind moves the other.
  annex = {
    door = { name = "Doors", w = 1700, tint = "#eadcc9", most = 8, from = "cafe" },
    art = { name = "New gallery", w = 2500, tint = "#cbe6e2", from = "pond", mounts = { 500, 1000, 1500, 2000 } },
  },
  -- Two-way openings. A front room's visitor walks up into an arch in its back wall, and comes out on a runner at the
  -- front of the back room's floor: { front room, arch x, back room, runner x }. Between left and right rooms the floor
  -- runs on. `up`: on the great hall's balcony.
  arch = { w = 200, h = 280 },
  arches = {
    { "foyer", 490, "cafe", 2470 }, { "great", 1030, "pond", 1190 }, { "great", 1248, "west", 1690, up = true },
  },
  sides = { { "foyer", "great" }, { "cafe", "pond" }, { "fun", "great" }, { "west", "east" } },
  -- Red stairs, seen from the front, by their number on the map: the foot's x in its room, and the top's in the upper
  -- one. The top stands 36 to the right of the foot.
  stairs = {
    { room = "great", foot = 1634, to = "great", top = 1670 },
    { room = "cafe", foot = 390, to = "fun", top = 348 },
    { room = "pond", foot = 3800, to = "east", top = 3950 },
  },
  stair = { half = 150 }, -- how far a stair reaches to either side of its middle
  rail = { 1513, 1790 }, -- the gap in the balcony's rail where the stair comes up
  places = {
    -- The front door: visits start here, coming in from the front edge.
    { id = "entrance", room = "foyer", x = 2030 },
    { id = "hero", room = "great", x = 480 },
    { id = "home", room = "foyer", x = 190 },
    { id = "atelier", room = "foyer", x = 750 },
    { id = "help", room = "foyer", x = 2490 },
    { id = "odyssey", room = "pond", x = 2100 },
    { id = "pond", room = "pond", x = 2780 },
    { id = "west", room = "west", x = 1500 },
    { id = "east", room = "east", x = 2240 },
    { id = "cafe", room = "cafe", x = 1570 },
    { id = "fun", room = "fun", x = 1130 },
    { id = "auction", room = "fun", x = 1626 },
    { id = "photo", room = "fun", x = 3197 },
    { id = "gift", room = "cafe", x = 3030 },
    { id = "ochre", room = "cafe", x = 3041 },
  },
  -- Signposts: the room's name on top, and under it a board for each place, pointing the way there from here.
  -- A board's words, the place (above) it leads to, and its colour (assets/signs/blade-*.png).
  posts = {
    { room = "foyer", x = 1820, to = { { "Atelier", "atelier", "pink" }, { "Café & gifts", "cafe", "yellow" }, { "Lily Pond", "pond", "green" }, { "Galleries", "west", "navy" }, { "Fun Zone", "fun", "red" } } },
    { room = "great", x = 300, to = { { "Entrance", "entrance", "red" }, { "Lily Pond", "pond", "green" }, { "Galleries", "west", "navy" } } },
    { room = "great", x = 330, balcony = true, to = { { "Fun Zone", "fun", "red" }, { "Galleries", "west", "navy" }, { "Lily Pond", "pond", "green" } } },
    { room = "pond", x = 1300, to = { { "Odyssey Dash", "odyssey", "sky" }, { "Lily Pond", "pond", "green" }, { "Café & gifts", "cafe", "yellow" }, { "Galleries", "east", "navy" }, { "Entrance", "entrance", "red" } } },
    { room = "west", x = 1810, to = { { "East gallery", "east", "navy" }, { "Lily Pond", "pond", "green" }, { "Fun Zone", "fun", "red" }, { "Café & gifts", "cafe", "yellow" } } },
    { room = "east", x = 2430, to = { { "West gallery", "west", "navy" }, { "Lily Pond", "pond", "green" }, { "Fun Zone", "fun", "red" }, { "Café & gifts", "cafe", "yellow" } } },
    { room = "cafe", x = 2580, to = { { "Gift shop", "gift", "pink" }, { "Café", "cafe", "yellow" }, { "Lily Pond", "pond", "green" }, { "Fun Zone", "fun", "red" }, { "Entrance", "entrance", "sky" } } },
    { room = "fun", x = 2530, to = { { "Photo booth", "photo", "pink" }, { "Galleries", "west", "navy" }, { "Café & gifts", "cafe", "yellow" }, { "Lily Pond", "pond", "green" } } },
  },
  -- Every painting stands on the same line, as in the web's hall: under it its paper plaque, over it its title in
  -- script, which ends below the tinsel. `up`: its lower edge; `aside`: how far beside it a visitor stops, so that
  -- they hide neither. On a phone (470 seen across) a whole one is seen from there.
  hang = { up = 152, high = 463, widest = 425, plaque = 112.5, plaque_w = 140, plaque_aspect = 400 / 811, aside = 125 },
  -- By slot index from 0: never reorder these, or the owner's collection moves about. Seen from its left unless
  -- `stand` says where; `balcony` is measured from the great hall's upper floor. The one below hangs under its boards.
  mounts = {
    { room = "pond", x = 1700 },
    { room = "west", x = 2210 },
    { room = "great", x = 680, high = 205 },
    { room = "pond", x = 320 },
    { room = "east", x = 870 },
    { room = "west", x = 320 },
    { room = "east", x = 2830 },
    { room = "great", x = 780, balcony = true },
    { room = "pond", x = 900 },
    { room = "foyer", x = 1245 },
    { room = "west", x = 900 },
    { room = "west", x = 1410 },
    { room = "cafe", x = 3960 },
    { room = "pond", x = 3250 },
    { room = "fun", x = 3830 },
    { room = "east", x = 1450 },
    { room = "east", x = 2030 },
    { room = "east", x = 3410 },
    { room = "fun", x = 2130 },
    { room = "west", x = 2790 },
    { room = "west", x = 3300 },
    { room = "west", x = 3880 },
    { room = "foyer", x = 3330 },
    { room = "east", x = 290 },
    { room = "cafe", x = 870, stand = 995 },
    { room = "foyer", x = 3910 },
  },
  fixed_painting = { id = "scenery-odyssey-painting", sprite = "scenery-odyssey-painting", room = "pond", x = 2460, up = 152, w = 327.7, h = 463 },
  -- `set_in`: a door against the wall, its foot on the wall's line; `w` is its painted width.
  wall_art = {
    { id = "member-door", sprite = "member-door", room = "foyer", x = 190, h = 251, w = 157.8, set_in = true },
    { id = "member-padlock", sprite = "member-padlock", room = "foyer", x = 187, up = 142.5, h = 44 },
    { id = "atelier-door", sprite = "atelier-door", room = "foyer", x = 750, h = 262, w = 195, set_in = true },
    { id = "atelier-sign", sprite = "atelier-sign", room = "foyer", x = 750, up = 317, h = 46 },
    { id = "entrance-door", sprite = "entrance-door", room = "foyer", x = 2130, h = 251, w = 185.3, set_in = true },
    { id = "odyssey-door", sprite = "odyssey-door", room = "pond", x = 2100, h = 284, w = 217.7, set_in = true },
    { id = "pond-forest-door", sprite = "pond-forest-door", room = "pond", x = 2780, h = 284, w = 217.7, set_in = true },
    { id = "cafe-sign", sprite = "cafe-sign", room = "cafe", x = 1660, up = 297, h = 57 },
    { id = "cafe-buy-matcha", sprite = "cafe-buy-matcha", room = "cafe", x = 1240, up = 175, h = 115 },
    { id = "cafe-menu", sprite = "cafe-menu", room = "cafe", x = 2100, up = 175, h = 115 },
    { id = "cafe-thanks-board", sprite = "cafe-thanks-board", room = "cafe", x = 2250, up = 169, h = 126 },
    { id = "guestboard-board", sprite = "guestboard-board", room = "fun", x = 820, up = 190, h = 235 }, -- its notes are drawn over the world, so they hang over every head
    { id = "gift-shop-button", sprite = "gift-shop-button", room = "cafe", x = 3030, up = 306, h = 39 },
  },
  signs = {
    { id = "visitor-center", text = "Visitor Center", room = "foyer", x = 2130, up = 316, w = 251, h = 55 },
    { id = "your-room", text = "Your Room", room = "foyer", x = 190, up = 316, w = 197, h = 50 },
    { id = "the-odyssey-dash", text = "The Odyssey Dash", room = "pond", x = 2100, up = 345, w = 273, h = 52 },
    { id = "lily-pond", text = "Lily Pond", room = "pond", x = 2780, up = 345, w = 186, h = 52 },
    { id = "fun-zone-sign", sprite = "fun-zone-sign", room = "fun", x = 1260, up = 322, w = 273, h = 61 },
    { id = "gift-shop-sign", sprite = "gift-shop-sign", room = "cafe", x = 3030, up = 352, w = 306, h = 68 },
    { id = "gift-shop-note", sprite = "gift-shop-note", room = "cafe", x = 3402, up = 155, w = 339, h = 164 },
  },
  -- Small lights on the wall, between the frames: room, x, up.
  sconces = {
    { "foyer", 615, 480 }, { "foyer", 1530, 480 }, { "foyer", 2370, 480 }, { "foyer", 2710, 480 }, { "foyer", 3620, 480 },
    { "pond", 610, 480 }, { "pond", 2100, 480 }, { "pond", 2960, 480 }, { "west", 610, 480 }, { "west", 2500, 480 }, { "west", 3590, 480 },
    { "east", 580, 480 }, { "east", 1740, 480 }, { "east", 3120, 480 }, { "cafe", 1240, 480 }, { "cafe", 2060, 480 }, { "cafe", 3610, 480 },
    { "fun", 1670, 480 }, { "fun", 2830, 480 }, { "fun", 3520, 480 },
  },
  -- What stands about has its foot `deep` up the floor, between the wall and the row people walk on, which passes in front.
  deep = 26,
  stands = {
    { id = "christmas-tree", sprite = "christmas-tree", room = "foyer", x = 2940, h = 317, deep = 30 },
    { id = "gift-left", sprite = "gift-left", room = "foyer", x = 2840, h = 68, deep = 18 },
    { id = "gift-right", sprite = "gift-right", room = "foyer", x = 3040, h = 68, deep = 18 },
    { id = "help-cat", sprite = "help-cat", room = "foyer", x = 2490, up = 85, h = 115 },
    { id = "help-center", sprite = "help-center", room = "foyer", x = 2490, h = 328 },
    { id = "atelier-column", sprite = "atelier-column", room = "foyer", x = 930, h = 115 },
    { id = "atelier-rule-book", sprite = "atelier-rule-book", room = "foyer", x = 930, up = 107, h = 77 },
    { id = "stand-0", sprite = "pedestal-1", room = "foyer", x = 1530, h = 191, stand = 0 },
    { id = "stand-1", sprite = "pedestal-3", room = "foyer", x = 3620, h = 191, stand = 1 },
    { id = "booth-stage", sprite = "booth-stage", room = "fun", x = 3197, h = 355 },
    { id = "booth-santa", sprite = "booth-santa", room = "fun", x = 3185, up = 242, h = 33 },
    { id = "booth-balloon-pink", sprite = "booth-balloon-pink", room = "fun", x = 3481, h = 230 },
    { id = "booth-balloon-yellow", sprite = "booth-balloon-yellow", room = "fun", x = 2880, up = 55, h = 230 },
    { id = "booth-table", sprite = "booth-table", room = "fun", x = 2924, h = 115 },
    { id = "booth-party", sprite = "booth-party", room = "fun", x = 2918, up = 98, h = 68 },
    { id = "booth-glasses", sprite = "booth-glasses", room = "fun", x = 2934, up = 87, h = 44 },
    { id = "booth-moustache", sprite = "booth-moustache", room = "fun", x = 2960, up = 81, h = 30 },
    { id = "booth-bow", sprite = "booth-bow", room = "fun", x = 2889, up = 57, h = 68 },
    { id = "cafe-cat-1", sprite = "cafe-cat-1", room = "cafe", x = 1932, up = 112, h = 164 },
    { id = "cafe-front", sprite = "cafe-front", room = "cafe", x = 1660, h = 262 },
    { id = "guestboard-sit-area", sprite = "guestboard-sit-area", room = "fun", x = 1290, h = 284 },
    { id = "npc-sothebys", sprite = "npc-sothebys", room = "fun", x = 1670, up = 80, h = 82 },
    { id = "sothebys-desk", sprite = "sothebys-desk", room = "fun", x = 1670, h = 131 },
    { id = "stand-2", sprite = "pedestal-2", room = "pond", x = 610, h = 191, stand = 2 },
    { id = "stand-3", sprite = "pedestal-4", room = "west", x = 610, h = 191, stand = 3 },
    { id = "stand-4", sprite = "pedestal-4", room = "west", x = 2500, h = 191, stand = 4 },
    { id = "coin", sprite = "coin", room = "pond", x = 1500, h = 33 },
    { id = "stand-5", sprite = "pedestal-5", room = "pond", x = 3550, h = 191, stand = 5 },
    { id = "stand-6", sprite = "pedestal-5", room = "east", x = 1740, h = 191, stand = 6 },
    { id = "stand-7", sprite = "pedestal-1", room = "east", x = 3120, h = 191, stand = 7 },
    { id = "stand-8", sprite = "pedestal-3", room = "east", x = 580, h = 191, stand = 8 },
    { id = "stand-9", sprite = "pedestal-2", room = "east", x = 1160, h = 191, stand = 9 },
    { id = "stand-10", sprite = "pedestal-1", room = "east", x = 3690, h = 191, stand = 10 },
    { id = "stand-11", sprite = "pedestal-2", room = "west", x = 3590, h = 191, stand = 11 },
    { id = "gift-shop", sprite = "gift-shop", room = "cafe", x = 3030, h = 301 },
    { id = "npc-ochre", sprite = "npc-ochre", room = "cafe", x = 3041, up = 120, h = 82, crop = 0.62 },
  },
  people = {
    { id = "percy", sprite = "npc-percy", room = "foyer", x = 2320, left = true, live = "fixed" },
    { id = "moss", sprite = "npc-wade", room = "pond", x = 2960, left = true, live = "fixed" },
    { id = "kip", sprite = "npc-kip", room = "foyer", walk = { 1000, 1700 }, live = "shift-B" },
    { id = "pip", sprite = "npc-pip", room = "foyer", walk = { 2680, 3200 }, live = "one-per-visit" },
    { id = "opal", sprite = "npc-opal", room = "cafe", walk = { 1360, 1890 }, live = "shift-A" },
    { id = "bram", sprite = "npc-gus", room = "fun", walk = { 920, 1580 }, live = "one-per-visit" },
    { id = "button", sprite = "npc-juno", room = "pond", walk = { 610, 1540 }, live = "one-per-visit" },
    { id = "tuck", sprite = "npc-tuck", room = "west", walk = { 2000, 3050 }, live = "shift-A" },
    { id = "sorrel", sprite = "npc-sorrel", room = "east", walk = { 620, 1900 }, live = "shift-B" },
  },
}
