-- Text fields over the game, for any panel (the guest board, chat, ...). On the web build they are the
-- page's own <input>/<textarea> laid over the canvas (the phone's keyboard, IME and paste): this module
-- writes the JavaScript the caller hands to html5.run. In an installed app the caller shows
-- gui.show_keyboard and feeds Defold's text input through edit(). No Defold calls.
--   group: an id prefix ("tm-gb"); each field is { id, tag = "input" | "textarea", max, placeholder?,
--   label?, autocomplete? }; the page element of field "message" in group "tm-gb" is #tm-gb-message.
local Sheet = require "lua.sheet"

local M = {}

-- A JS string literal (%q's escaped newline as \n).
local function q(s) return (string.format("%q", tostring(s)):gsub("\\\n", "\\n")) end

-- Creates the fields (once) and lays them over the canvas: boxes[id] = { x, y, w, h, px, line_height,
-- color, weight } in CSS px from the canvas's top left. reset empties them; focus names the one to focus.
function M.place_js(group, fields, boxes, reset, focus)
  local out = { "(function(){var c=document.getElementById('canvas').getBoundingClientRect();window.__tmKey=window.__tmKey||{};",
    "function f(id,tag){var e=document.getElementById(id);if(!e){e=document.createElement(tag);e.id=id;",
    "e.style.cssText='position:fixed;margin:0;padding:0;border:0;background:transparent;outline:none;resize:none;z-index:10;'+",
    "'font-family:\"Noto Sans\",system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;';",
    "e.addEventListener('keydown',function(ev){ev.stopPropagation();if(ev.key==='Escape'){window.__tmKey[", q(group), "]='escape'}",
    "else if(ev.key==='Enter'&&e.tagName==='INPUT'){ev.preventDefault();window.__tmKey[", q(group), "]='submit'}});",
    "e.addEventListener('keyup',function(ev){ev.stopPropagation()});e.addEventListener('keypress',function(ev){ev.stopPropagation()});",
    "document.body.appendChild(e)}return e}",
    "function at(e,b){e.style.left=(c.left+b[0])+'px';e.style.top=(c.top+b[1])+'px';e.style.width=b[2]+'px';",
    "e.style.height=b[3]+'px';e.style.fontSize=b[4]+'px';e.style.lineHeight=b[5];e.style.color=b[6];e.style.fontWeight=b[7];e.style.display='block'}",
  }
  local css = {}
  for _, fd in ipairs(fields) do
    local id = group .. "-" .. fd.id
    local b = boxes[fd.id]
    out[#out + 1] = ("(function(){var e=f(%s,%s);e.maxLength=%d;e.placeholder=%s;e.setAttribute('aria-label',%s);"):format(
      q(id), q(fd.tag or "input"), fd.max or 524288, q(fd.placeholder or ""), q(fd.label or fd.placeholder or fd.id))
    if fd.autocomplete then out[#out + 1] = ("e.autocomplete=%s;"):format(q(fd.autocomplete)) end
    out[#out + 1] = ("at(e,[%.2f,%.2f,%.2f,%.2f,%.2f,%s,%s,%s]);"):format(b.x, b.y, b.w, b.h, b.px, q(b.line_height or "1.2"),
      q(b.color or "#000"), q(b.weight or "400"))
    if reset then out[#out + 1] = "e.value='';" end
    if focus == fd.id then out[#out + 1] = "e.focus();" end
    out[#out + 1] = "})();"
    css[#css + 1] = "#" .. id .. "::placeholder"
  end
  local style = group .. "-style"
  out[#out + 1] = ("if(!document.getElementById(%s)){var s=document.createElement('style');s.id=%s;s.textContent=%s;document.head.appendChild(s)}"):format(
    q(style), q(style), q(table.concat(css, ",") .. "{color:inherit;opacity:.4}"))
  out[#out + 1] = "})()"
  return table.concat(out)
end

-- Puts the fields away; the keys go back to the game (its canvas).
function M.hide_js(group, fields)
  local ids = {}
  for _, fd in ipairs(fields) do ids[#ids + 1] = q(group .. "-" .. fd.id) end
  return "[" .. table.concat(ids, ",") .. "].forEach(function(id){var e=document.getElementById(id);if(e&&e.style.display!=='none'){"
    .. "e.blur();e.style.display='none';var c=document.getElementById('canvas');if(c)c.focus()}})"
end

-- The fields' values and the last key ("escape" | "submit" | ""), as JSON [v1, v2, ..., key]; the key is
-- taken (cleared) by reading it.
function M.read_js(group, fields)
  local parts = {}
  for _, fd in ipairs(fields) do parts[#parts + 1] = ("(document.getElementById(%s)||{}).value||''"):format(q(group .. "-" .. fd.id)) end
  return ("(function(){var k=(window.__tmKey||{})[%s]||'';if(window.__tmKey)window.__tmKey[%s]='';return JSON.stringify([%s,k])})()"):format(
    q(group), q(group), table.concat(parts, ","))
end

-- Decoded read_js: { [id] = value }, key; nil when the page answered nothing usable.
function M.parse_read(fields, v)
  if type(v) ~= "table" then return nil end
  local values = {}
  for i, fd in ipairs(fields) do values[fd.id] = type(v[i]) == "string" and v[i] or "" end
  return values, v[#fields + 1] or ""
end

-- While the panel is open, Escape anywhere on the page (a field, the canvas, the page) is the panel's,
-- read through read_js; the engine's own "back" is then left alone so it never counts twice.
function M.escape_js(group, open)
  return ("window.__tmKey=window.__tmKey||{};window.__tmOpen=window.__tmOpen||{};if(!window.__tmEsc){window.__tmEsc=1;"
    .. "document.addEventListener('keydown',function(ev){if(ev.key!=='Escape')return;for(var g in window.__tmOpen)"
    .. "if(window.__tmOpen[g]&&!window.__tmKey[g])window.__tmKey[g]='escape'},true)}window.__tmOpen[%s]=%s"):format(q(group), open and "true" or "false")
end

-- An installed app's typing into value: kind is "text" (with typed), "backspace" or "enter". Returns the
-- new value and true when Enter submits (a one-line field); a multiline field takes Enter as a newline.
function M.edit(value, kind, typed, max, multiline)
  if kind == "text" then return Sheet.type(value, typed or "", max), false end
  if kind == "backspace" then return Sheet.backspace(value), false end
  if kind == "enter" then
    if multiline then return Sheet.chars(value) < (max or math.huge) and value .. "\n" or value, false end
    return value, true
  end
  return value, false
end

return M
