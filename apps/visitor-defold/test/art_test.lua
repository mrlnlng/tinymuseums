local Art = require "lua.art"

test("painting URLs join the base and the fixture's relative path", function()
  eq(Art.url("http://127.0.0.1:8080/", "pieces/piece-a.png"), "http://127.0.0.1:8080/pieces/piece-a.png")
  eq(Art.url("http://host/app", "pieces/piece-a.png"), "http://host/app/pieces/piece-a.png")
  eq(Art.url("http://host/", "/pieces/piece-a.png"), "http://host/pieces/piece-a.png")
end)

test("a painting's atlas is one frame covering the whole image", function()
  local a = Art.atlas("piece-a", "/pieces/piece-a.texturec", 821, 1160)
  eq(a.texture, "/pieces/piece-a.texturec")
  eq(a.animations[1].id, "piece-a")
  eq(a.geometries[1].vertices[6], 1160)
  eq(a.geometries[1].uvs[5], 821)
  eq(#a.geometries[1].indices, 6)
end)
