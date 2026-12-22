-- Defold draws only the glyphs a .font names AND its font file holds: a character missing from either is
-- dropped, where the browser would draw it from a fallback font. Holds every GUI font's character set to
-- its file's cmap, and every character the game's copy uses to the ui, body and title character sets.
local function read(path)
  local f = assert(io.open(path, "rb"), path)
  local s = f:read("*a"); f:close(); return s
end

local function u16(s, i) return s:byte(i) * 256 + s:byte(i + 1) end
local function u32(s, i) return u16(s, i) * 65536 + u16(s, i + 2) end

-- The code points a TrueType/OpenType file maps (cmap formats 4 and 12).
local function cmap_of(path)
  local s, have = read(path), {}
  local cmap
  for t = 0, u16(s, 5) - 1 do
    local rec = 13 + t * 16
    if s:sub(rec, rec + 3) == "cmap" then cmap = u32(s, rec + 8) + 1 end
  end
  assert(cmap, path .. " has no cmap")
  for i = 0, u16(s, cmap + 2) - 1 do
    local sub = cmap + u32(s, cmap + 4 + i * 8 + 4)
    local format = u16(s, sub)
    if format == 4 then
      local segs = u16(s, sub + 6) / 2
      local ends, starts, deltas, offsets = sub + 14, sub + 16 + segs * 2, sub + 16 + segs * 4, sub + 16 + segs * 6
      for k = 0, segs - 1 do
        local e, st = u16(s, ends + k * 2), u16(s, starts + k * 2)
        local delta, ro = u16(s, deltas + k * 2), u16(s, offsets + k * 2)
        for c = st, e do
          local g
          if ro == 0 then g = (c + delta) % 65536
          else
            local at = offsets + k * 2 + ro + (c - st) * 2
            g = u16(s, at); if g ~= 0 then g = (g + delta) % 65536 end
          end
          if g ~= 0 and c ~= 0xFFFF then have[c] = true end
        end
      end
    elseif format == 12 then
      for k = 0, u32(s, sub + 12) - 1 do
        local g = sub + 16 + k * 12
        for c = u32(s, g), u32(s, g + 4) do have[c] = true end
      end
    end
  end
  return have
end

local function codepoints(text)
  local out = {}
  for ch in text:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
    local b, c = ch:byte(1), 0
    if b < 128 then c = b
    elseif b < 224 then c = (b - 192) * 64 + ch:byte(2) - 128
    elseif b < 240 then c = ((b - 224) * 64 + ch:byte(2) - 128) * 64 + ch:byte(3) - 128
    else c = (((b - 240) * 64 + ch:byte(2) - 128) * 64 + ch:byte(3) - 128) * 64 + ch:byte(4) - 128 end
    out[#out + 1] = { c, ch }
  end
  return out
end

local function characters(font)
  local spec = read(font)
  local list = assert(spec:match('\ncharacters: "(.-)"\n'), font .. " names no characters")
  local set = {}
  for _, cp in ipairs(codepoints((list:gsub("\\(.)", "%1")))) do set[cp[1]] = true end
  return set, spec:match('font: "/(.-)"')
end

-- main/sheets/ belongs to the sheets stream; its ui.font is still plain Inspiratiq.
local FONTS = { "main/gui/ui.font", "main/gui/body.font", "main/gui/title.font", "main/gui/note.font", "main/gui/note-bold.font",
  "main/gui/viewer-body.font", "main/signs/sign.font" }
for _, font in ipairs(FONTS) do
  test("font " .. font .. ": its file holds every character it names", function()
    local set, file = characters(font)
    local have = cmap_of(file)
    local missing = {}
    for c in pairs(set) do if not have[c] then missing[#missing + 1] = ("U+%04X"):format(c) end end
    table.sort(missing)
    eq(table.concat(missing, " "), "", file .. " lacks")
  end)
end

-- The copy: string literals in lua/ and main/ (comments stripped) and the .gui files' text. Emoji are
-- npcs.atlas badges, and these symbols no game font has: their modules fold or draw them (pondpanels.lua
-- FOLD and its "arrow", fishing.gui_script FOLD, sketchguess.lua's star row).
local SPRITES = { [0xFE0F] = true, [0x2192] = true, [0x221E] = true, [0x2605] = true, [0x265B] = true,
  [0x25AB] = true, [0x2B50] = true }
local function drawn_as_text(c) return not (SPRITES[c] or c >= 0x1F000 or (c >= 0x2700 and c < 0x27C0)) end

local function copy_chars()
  local files = {}
  local p = io.popen("find lua main -name '*.lua' -o -name '*.script' -o -name '*.gui_script' -o -name '*.gui'")
  for f in p:lines() do files[#files + 1] = f end
  p:close()
  local used = {}
  for _, f in ipairs(files) do
    for line in read(f):gmatch("[^\n]+") do
      local text = {}
      if f:match("%.gui$") then
        text[1] = line:match('^%s*text: "(.*)"$')
      else
        -- Strip a comment that starts outside quotes, then keep what is quoted.
        local i, q, code = 1, nil, {}
        while i <= #line do
          local c = line:sub(i, i)
          if q then
            if c == "\\" then code[#code + 1] = line:sub(i, i + 1); i = i + 1
            else if c == q then q = nil end; code[#code + 1] = c end
          elseif line:sub(i, i + 1) == "--" then break
          else if c == '"' or c == "'" then q = c end; code[#code + 1] = c end
          i = i + 1
        end
        local s = table.concat(code)
        -- A painting's description is only drawn by the viewer, in its own font (checked below).
        s = s:gsub('description = "[^"]*"', "")
        for a in s:gmatch('"([^"]*)"') do text[#text + 1] = a end
        for a in s:gmatch("'([^']*)'") do text[#text + 1] = a end
      end
      for _, t in ipairs(text) do
        for _, cp in ipairs(codepoints(t)) do
          if cp[1] > 126 and drawn_as_text(cp[1]) then used[cp[1]] = used[cp[1]] or f end
        end
      end
    end
  end
  return used
end

test("the viewer's font names every character of the sailing painting's description", function()
  local set = characters("main/gui/viewer-body.font")
  for _, cp in ipairs(codepoints(require("lua.hall").ODYSSEY_PAINTING.description)) do
    ok(cp[1] == 10 or set[cp[1]], cp[2])
  end
end)

local used = copy_chars()
for _, font in ipairs({ "main/gui/ui.font", "main/gui/body.font", "main/gui/title.font" }) do
  test("font " .. font .. ": names every character the game's copy uses", function()
    local set = characters(font)
    local missing = {}
    for c, f in pairs(used) do if not set[c] then missing[#missing + 1] = ("U+%04X (%s)"):format(c, f) end end
    table.sort(missing)
    eq(table.concat(missing, " "), "", font .. " lacks")
  end)
end

test("the copy survey finds the web's punctuation", function()
  for _, c in ipairs({ 0x2026, 0x2014, 0x2019, 0x00B7 }) do ok(used[c], ("U+%04X in the copy"):format(c)) end
end)
