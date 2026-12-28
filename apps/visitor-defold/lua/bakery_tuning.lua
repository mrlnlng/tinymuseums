return {
  most = { cookie = 3, tart = 3, cake = 2 }, -- of each base in one day
  arrivals = { 6, 8 },
  short_gap = { 3, 7 },
  long_gap = { 10, 18 },
  -- Keep about this many waiting behind the one being served (by day, then on open days); a short line is
  -- topped up within `hurry` seconds.
  line = { 2, 2, 2, 2, 3, 2, 3 },
  line_after = 3,
  hurry = 4,
  back_after = 20, -- seconds before someone who walked out may come in again
  farewell = 3, -- seconds before a customer just served may come in again, and before the shop closes on them
  first_patience = 90,
  patience = { 40, 60 },
  pip_rate = 0.6,
  shop = {
    { id = "nozzle", title = "Forgiving nozzle", price = 20, day = 1,
      text = "Gives a close trace more credit." },
    { id = "pip", title = "Hire Pip", price = 45, day = 1,
      text = "Waiting customers use 60% as much patience." },
    { id = "scraper", title = "Pastry scraper", price = 35, day = 5,
      text = "Remove the last completed stroke once per pastry." },
  },
  nozzle = { plain = { 5, 16 }, wide = { 9, 24 } },
  pay = { { 4, 4 }, { 7, 8 }, { 11, 13 } },
  specials = {
    [3] = { lull = 2, gaps = { [2] = { 24, 28 }, [3] = { 3, 4 }, [4] = { 3, 4 } } },
    [4] = { gaps = { [2] = { 3, 4 } } },
    [5] = { count = 8, short_gap = { 3, 5 }, long_gap = { 7, 11 },
      pip_line = "Good to see Pip here this morning." },
    [6] = { favor_unfiled = true },
  },
  topped = 70, -- in a hundred orders after the first, how many want toppings
  designs = 5, -- on the menu each day
  topping = { 12, 34 }, -- a topping counts in full this near its place, and not at all beyond that
  toppings = 12, -- on one pastry
  -- What a wrong base or frosting, or missing toppings, takes off; and what the wrong design leaves.
  wrong = 0.2,
  wrong_design = 0.3,
  surface = 160,
  guide_step = 4,
  pointer_step = 2,
  cell = 4,
  segments = 520,
  stray_segments = 240,
}
