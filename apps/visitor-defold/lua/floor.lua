-- Ports apps/web/src/features/rooms/floor.ts: a walkable floor (an outline with optional holes) in floor
-- units, points { x, d }. contains, nearest_inside, slide (one step, sliding along the edge it hits) and
-- find_path (shortest route round the boundary). No Defold calls.
local M = {}

local EPS, NUDGE, VERTEX_NUDGE, HIT_EPS, CROSS_EPS = 1e-9, 1e-4, 1e-3, 1e-7, 1e-12

local function clone(p) return { x = p.x, d = p.d } end
local function dist_sq(a, b) local dx, dd = b.x - a.x, b.d - a.d return dx * dx + dd * dd end
local function cross(a, b, c) return (b.x - a.x) * (c.d - a.d) - (b.d - a.d) * (c.x - a.x) end
local function cross_vec(u, v) return u.x * v.d - u.d * v.x end
local function dot(u, v) return u.x * v.x + u.d * v.d end
local function hypot(a, b) return math.sqrt(a * a + b * b) end

local function edges_of(area)
  if area._edges then return area._edges end
  local edges = {}
  local function add(poly, hole)
    for i = 1, #poly do edges[#edges + 1] = { a = poly[i], b = poly[i % #poly + 1], poly = poly, index = i, hole = hole } end
  end
  add(area.outline, false)
  for _, h in ipairs(area.holes or {}) do add(h, true) end
  area._edges = edges
  return edges
end

local function on_segment(a, b, p)
  local dx, dd = b.x - a.x, b.d - a.d
  local len_sq = dx * dx + dd * dd
  if len_sq <= EPS * EPS then return dist_sq(a, p) <= EPS * EPS end
  if math.abs(cross(a, b, p)) > EPS * math.sqrt(len_sq) then return false end
  local along = (p.x - a.x) * dx + (p.d - a.d) * dd
  return along >= -EPS and along <= len_sq + EPS
end

local function in_polygon(poly, p)
  if #poly < 3 then return "outside" end
  local inside = false
  local j = #poly
  for i = 1, #poly do
    local a, b = poly[j], poly[i]
    if on_segment(a, b, p) then return "boundary" end
    if (a.d > p.d) ~= (b.d > p.d) then
      local x = a.x + (p.d - a.d) * (b.x - a.x) / (b.d - a.d)
      if p.x < x then inside = not inside end
    end
    j = i
  end
  return inside and "inside" or "outside"
end

function M.contains(area, p)
  if in_polygon(area.outline, p) == "outside" then return false end
  for _, h in ipairs(area.holes or {}) do if in_polygon(h, p) == "inside" then return false end end
  return true
end
local contains = M.contains

local function closest_on_segment(a, b, p)
  local dx, dd = b.x - a.x, b.d - a.d
  local len_sq = dx * dx + dd * dd
  if len_sq <= EPS * EPS then return clone(a) end
  local t = math.max(0, math.min(1, ((p.x - a.x) * dx + (p.d - a.d) * dd) / len_sq))
  return { x = a.x + dx * t, d = a.d + dd * t }
end

local function signed_area(poly)
  local sum = 0
  for i = 1, #poly do
    local a, b = poly[i], poly[i % #poly + 1]
    sum = sum + a.x * b.d - b.x * a.d
  end
  return sum / 2
end

local function vertex_direction(poly, index, hole)
  local area = signed_area(poly)
  if math.abs(area) <= EPS then return nil end
  local n = #poly
  local prev, cur, nxt = poly[(index - 2) % n + 1], poly[index], poly[index % n + 1]
  local ix, id = cur.x - prev.x, cur.d - prev.d
  local ox, od = nxt.x - cur.x, nxt.d - cur.d
  local il, ol = hypot(ix, id), hypot(ox, od)
  if il <= EPS or ol <= EPS then return nil end
  local o = area > 0 and 1 or -1
  local nx = (-id / il + -od / ol) * o
  local nd = (ix / il + ox / ol) * o
  local len = hypot(nx, nd)
  if len <= EPS then
    nx, nd = (-id / il) * o, (ix / il) * o
    len = hypot(nx, nd)
  end
  if len <= EPS then return nil end
  nx, nd = nx / len, nd / len
  if hole then nx, nd = -nx, -nd end
  return { x = nx, d = nd }
end

function M.nearest_inside(area, p)
  if contains(area, p) then return clone(p) end
  local best, best_d, fallback, fallback_d = nil, math.huge, nil, math.huge
  for _, e in ipairs(edges_of(area)) do
    local q = closest_on_segment(e.a, e.b, p)
    local dist = dist_sq(q, p)
    if dist < fallback_d then fallback_d, fallback = dist, q end
    local dx, dd = e.b.x - e.a.x, e.b.d - e.a.d
    local len = hypot(dx, dd)
    if len <= EPS then
      if contains(area, q) and dist < best_d then best_d, best = dist, clone(q) end
    else
      local nx, nd = -dd / len, dx / len
      local cands = { { x = q.x + nx * NUDGE, d = q.d + nd * NUDGE }, { x = q.x - nx * NUDGE, d = q.d - nd * NUDGE } }
      if dist_sq(q, e.a) <= EPS * EPS then
        local dir = vertex_direction(e.poly, e.index, e.hole)
        if dir then cands[#cands + 1] = { x = q.x + dir.x * NUDGE, d = q.d + dir.d * NUDGE } end
      end
      if dist_sq(q, e.b) <= EPS * EPS then
        local dir = vertex_direction(e.poly, e.index % #e.poly + 1, e.hole)
        if dir then cands[#cands + 1] = { x = q.x + dir.x * NUDGE, d = q.d + dir.d * NUDGE } end
      end
      for _, c in ipairs(cands) do
        if contains(area, c) and dist < best_d then best_d, best = dist, c end
      end
    end
  end
  if best then return best end
  if fallback and contains(area, fallback) then return clone(fallback) end
  return clone(p)
end

local function hit_param(p, q, a, b)
  local r = { x = q.x - p.x, d = q.d - p.d }
  local s = { x = b.x - a.x, d = b.d - a.d }
  local qp = { x = a.x - p.x, d = a.d - p.d }
  local denom = cross_vec(r, s)
  if math.abs(denom) <= CROSS_EPS then
    if math.abs(cross_vec(qp, r)) > EPS then return nil end
    local rr = dot(r, r)
    if rr <= EPS * EPS then return on_segment(a, b, p) and 0 or nil end
    local t0 = dot(qp, r) / rr
    local t1 = dot({ x = b.x - p.x, d = b.d - p.d }, r) / rr
    if t0 > t1 then t0, t1 = t1, t0 end
    local lo, hi = math.max(0, t0), math.min(1, t1)
    if lo <= hi + EPS then return math.max(0, math.min(1, lo)) end
    return nil
  end
  local t = cross_vec(qp, s) / denom
  local u = cross_vec(qp, r) / denom
  if t < -EPS or t > 1 + EPS or u < -EPS or u > 1 + EPS then return nil end
  return math.max(0, math.min(1, t))
end

local function proper_crossing(a, b, c, d)
  local o1, o2, o3, o4 = cross(a, b, c), cross(a, b, d), cross(c, d, a), cross(c, d, b)
  if math.abs(o1) <= CROSS_EPS or math.abs(o2) <= CROSS_EPS then return false end
  if math.abs(o3) <= CROSS_EPS or math.abs(o4) <= CROSS_EPS then return false end
  return (o1 > 0) ~= (o2 > 0) and (o3 > 0) ~= (o4 > 0)
end

local function line_of_sight(area, a, b)
  if not contains(area, { x = (a.x + b.x) / 2, d = (a.d + b.d) / 2 }) then return false end
  for _, e in ipairs(edges_of(area)) do
    if proper_crossing(a, b, e.a, e.b) then return false end
  end
  return true
end

function M.slide(area, from, to)
  local start, finish = clone(from), clone(to)
  if dist_sq(start, finish) <= EPS * EPS then return start end
  if contains(area, finish) and line_of_sight(area, start, finish) then return finish end
  local mx, md = finish.x - start.x, finish.d - start.d
  local total = hypot(mx, md)
  local hit_t, hit_edge = math.huge, nil
  for _, e in ipairs(edges_of(area)) do
    local t = hit_param(start, finish, e.a, e.b)
    if t and t > HIT_EPS and t < hit_t then hit_t, hit_edge = t, e end
  end
  local hit, backoff
  if hit_edge then
    hit = { x = start.x + mx * hit_t, d = start.d + md * hit_t }
    backoff = math.min(NUDGE, hit_t * total)
  else
    hit, backoff = start, 0
    for _, e in ipairs(edges_of(area)) do
      if on_segment(e.a, e.b, start) then hit_edge = e break end
    end
    if not hit_edge then return start end
  end
  local backed = backoff > 0 and { x = hit.x - mx / total * backoff, d = hit.d - md / total * backoff } or clone(hit)
  local ex, ed = hit_edge.b.x - hit_edge.a.x, hit_edge.b.d - hit_edge.a.d
  local elen = hypot(ex, ed)
  if elen <= EPS then return contains(area, backed) and backed or start end
  local ux, ud = ex / elen, ed / elen
  local projected = (finish.x - hit.x) * ux + (finish.d - hit.d) * ud
  local result = { x = backed.x + ux * projected, d = backed.d + ud * projected }
  if contains(area, result) and line_of_sight(area, backed, result) then return result end
  return contains(area, backed) and backed or start
end

local function path_nodes(area, start, goal)
  local nodes = { clone(start), clone(goal) }
  local function add(poly, hole)
    for i = 1, #poly do
      local dir = vertex_direction(poly, i, hole)
      if dir then
        local n = { x = poly[i].x + dir.x * VERTEX_NUDGE, d = poly[i].d + dir.d * VERTEX_NUDGE }
        if contains(area, n) then nodes[#nodes + 1] = n end
      end
    end
  end
  add(area.outline, false)
  for _, h in ipairs(area.holes or {}) do add(h, true) end
  return nodes
end

local function shortest(area, nodes)
  local n = #nodes
  local dist, prev, used = {}, {}, {}
  for i = 1, n do dist[i], prev[i] = math.huge, -1 end
  dist[1] = 0
  for _ = 1, n do
    local cur, best = -1, math.huge
    for i = 1, n do if not used[i] and dist[i] < best then best, cur = dist[i], i end end
    if cur == -1 or cur == 2 then break end
    used[cur] = true
    for nx = 1, n do
      if nx ~= cur and not used[nx] then
        local w = math.sqrt(dist_sq(nodes[cur], nodes[nx]))
        if dist[cur] + w < dist[nx] and line_of_sight(area, nodes[cur], nodes[nx]) then
          dist[nx], prev[nx] = dist[cur] + w, cur
        end
      end
    end
  end
  if dist[2] == math.huge then return {} end
  local rev = {}
  local node = 2
  while node ~= -1 do rev[#rev + 1] = clone(nodes[node]); node = prev[node] end
  local out = {}
  for i = #rev - 1, 1, -1 do out[#out + 1] = rev[i] end
  return out
end

function M.find_path(area, from, to)
  local start, goal = M.nearest_inside(area, from), M.nearest_inside(area, to)
  if line_of_sight(area, start, goal) then return { clone(goal) } end
  return shortest(area, path_nodes(area, start, goal))
end

return M
