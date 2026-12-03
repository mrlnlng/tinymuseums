-- The GUI pass order in main/render/blur.render_script: the coin toast, the sheets and the turn
-- prompt sit above the atelier closet on the web (z 55, 60 and 3000 over .closet-view's 40), so they
-- need a material tag the render script draws after the close-up's sharp pass. Without it the toast
-- is drawn into the blur target (desktop) or under the closet (phones).
package.path = "./?.lua;" .. package.path

local function read(path)
  local f = assert(io.open(path, "rb"), path)
  local s = f:read("*a")
  f:close()
  return s
end

local function material_tags(gui_path)
  local material = read(gui_path):match('material:%s*"([^"]+)"')
  ok(material, gui_path .. " has no material")
  local tags = read("." .. material):match('tags:%s*"([^"]+)"')
  return tags or "", material
end

test("gui order: the toast, sheets and turn prompt use the pass above the close-up", function()
  for _, gui in ipairs({ "main/gui/economy.gui", "main/sheets/sheets.gui", "main/gui/turn.gui" }) do
    local tags, material = material_tags(gui)
    eq(tags, "gui_over", gui .. " uses " .. material)
  end
end)

test("gui order: the render script draws gui_over after the close-up's gui_front", function()
  local rs = read("main/render/blur.render_script")
  ok(rs:find('create_predicates("tile", "gui", "gui_front", "gui_over"', 1, true),
    "the gui_over predicate is not created")
  local front = rs:find("draw_gui_pass(self, state, self.predicates.gui_front", 1, true)
  local over = rs:find("draw_gui_pass(self, state, self.predicates.gui_over", 1, true)
  ok(front and over and front < over, "gui_over must be drawn after gui_front")
end)

test("gui stencil: the blur target carries a stencil and the chrome pass tests it", function()
  local rs = read("main/render/blur.render_script")
  ok(rs:find("[graphics.BUFFER_TYPE_STENCIL_BIT]", 1, true), "the blur target has no stencil buffer")
  ok(rs:find("TEXTURE_FORMAT_STENCIL", 1, true), "the blur target's stencil has no format")
  -- The minimap clips its layer with CLIPPING_MODE_STENCIL, so the chrome must be drawn with the
  -- stencil test on inside the target (before this was false, and the plan leaked outside the window).
  ok(rs:find("local function draw_gui_back(self, state)\n    draw_gui_pass(self, state, self.predicates.gui, true)", 1, true),
    "draw_gui_back does not draw the chrome with the stencil test enabled")
end)

-- Text nodes draw with their font's material, tagged "gui" (the first pass): in a gui_over or gui_front
-- scene that puts every label under its own card. Each text node must take its pass's font material.
test("gui order: text in the gui_over and gui_front scenes uses a matching font material", function()
  for _, s in ipairs({ { "main/gui/economy", "over_text", "gui_over" }, { "main/sheets/sheets", "over_text", "gui_over" },
      { "main/gui/turn", "over_text", "gui_over" }, { "main/atelier/atelier", "front_text", "gui_front" } }) do
    local name, mat, tag = s[1], s[2], s[3]
    local gui = read(name .. ".gui")
    local material = gui:match('materials%s*{%s*name:%s*"' .. mat .. '"%s*material:%s*"([^"]+)"')
    ok(material, name .. ".gui does not register the " .. mat .. " material")
    local m = read("." .. material)
    eq(m:match('tags:%s*"([^"]+)"'), tag, material)
    ok(m:find("font-df.fp", 1, true), material .. " is not a font shader")
    local script, nodes, set = read(name .. ".gui_script"), 0, 0
    for _ in script:gmatch("gui%.new_text_node%(") do nodes = nodes + 1 end
    for _ in script:gmatch('gui%.set_material%([%w_.]+, "' .. mat .. '"%)') do set = set + 1 end
    ok(nodes > 0 and set == nodes, ("%s: %d text nodes, %d over_text"):format(name, nodes, set))
  end
end)
