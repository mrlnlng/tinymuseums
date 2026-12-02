-- lua/blur.lua: reference counting by owner, the web CSS radii, and the phone no-op.
package.path = "./?.lua;" .. package.path
local Blur = require "lua.blur"

local function fresh(phone, radius)
  Blur._reset()
  local posts = {}
  Blur._post = function(payload) posts[#posts + 1] = payload end
  Blur._live = function() return { phone = phone, css_w = 1920, css_h = 1080 } end
  return posts
end

local function last(posts) return posts[#posts] end

test("blur on posts the atelier radius", function()
  local posts = fresh(false)
  eq(Blur.on("atelier"), true)
  eq(#posts, 1)
  eq(last(posts).on, true)
  eq(last(posts).radius, 6)
  eq(Blur.active(), "atelier")
end)

test("blur follows the web pond radii", function()
  local posts = fresh(false)
  Blur.on("pond")
  eq(last(posts).radius, 2)
  Blur.on("pond-rules")
  eq(last(posts).radius, 3)
  Blur.off("pond-rules")
  eq(last(posts).radius, 2)
  Blur.on("lab")
  eq(last(posts).radius, 2)
end)

test("blur is reference-counted per owner", function()
  local posts = fresh(false)
  Blur.on("atelier")
  Blur.on("atelier")
  eq(Blur.count("atelier"), 2)
  eq(#posts, 1, "the second on for the same owner must not re-post")
  Blur.off("atelier")
  eq(Blur.count("atelier"), 1)
  eq(Blur.active(), "atelier")
  Blur.off("atelier")
  eq(Blur.active(), nil)
  eq(last(posts).on, false)
  eq(Blur.off("atelier"), false)
end)

test("the latest active owner supplies the radius", function()
  local posts = fresh(false)
  Blur.on("pond")
  Blur.on("atelier")
  eq(last(posts).radius, 6)
  Blur.off("atelier")
  eq(last(posts).radius, 2)
  eq(Blur.active(), "pond")
end)

test("a phone-like window is a desktop-only no-op", function()
  local posts = fresh(true)
  eq(Blur.on("atelier"), false)
  eq(Blur.count("atelier"), 0)
  eq(#posts, 0)
  eq(Blur.active(), nil)
end)

test("an unknown owner uses the smallest web radius", function()
  local posts = fresh(false)
  Blur.on("some-new-sheet")
  eq(last(posts).radius, 2)
end)

test("an explicit radius overrides the owner default", function()
  local posts = fresh(false)
  Blur.on("atelier", 4)
  eq(last(posts).radius, 4)
  eq(Blur.radius("atelier"), 4)
end)
