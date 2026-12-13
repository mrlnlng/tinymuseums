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

-- Creates the fields (once) in the game's frame and lays them over the canvas: boxes[id] = { x, y, w, h, px, line_height,
-- color, weight } in the 390x844 design card's units, x from its left and y down from its top (the
-- direction every layout in the game uses). The page's window is the frame canvas, so every length
-- goes through window.__tmScreen (published by web/engine_template.html: the same fit/css_scale as
-- lua/screen.lua) and the canvas's page offset. The element list is kept so a resize re-places the
-- fields from their design rects. reset empties them; focus names the one to focus.
function M.place_js(group, fields, boxes, reset, focus)
  local out = { "(function(){window.__tmKey=window.__tmKey||{};window.__tmFields=window.__tmFields||{};",
    -- The fields live in the game's own frame (#app-container), placed from the canvas's offset in it.
    -- iPhone Safari pans the page when its keyboard opens and then does not move position:fixed fields
    -- and the canvas's page rect by the same amount (the email showed ~100 px above its box): inside the
    -- frame the field and the canvas always move together. A page without the frame keeps the old
    -- page-fixed fields.
    "function host(){return document.getElementById('app-container')||document.body}",
    "function f(id,tag,group){var h=host(),e=document.getElementById(id);if(!e){e=document.createElement(tag);e.id=id;",
    "e.style.cssText='margin:0;padding:0;border:0;background:transparent;outline:none;resize:none;z-index:10;'+",
    "'font-family:\"Sniglet\",ui-rounded,system-ui,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;';",
    "e.addEventListener('keydown',function(ev){ev.stopPropagation();if(ev.key==='Escape'){window.__tmKey[", q(group), "]='escape'}",
    "else if(ev.key==='Tab'&&window.__tmFieldTabOn){ev.preventDefault();window.__tmFieldTab=(ev.shiftKey?'-':'+')+e.id}",
    "else if(ev.key==='Enter'&&e.tagName==='INPUT'){ev.preventDefault();window.__tmKey[", q(group), "]='submit'}});",
    "e.addEventListener('keyup',function(ev){ev.stopPropagation()});e.addEventListener('keypress',function(ev){ev.stopPropagation()});",
    "}if(e.parentNode!==h)h.appendChild(e);e.style.position=h===document.body?'fixed':'absolute';return e}",
    -- Every length in a box is a GUI design unit, and __tmScreen.scale is design units per CSS px:
    -- divide each by it. A px line-height is one too; a unitless line-height (1.2) or "normal" is a
    -- multiple of the font size and scales with it already.
    "function tmCss(b){var f=window.__tmScreen;if(!f)return b;var p=f.toCss(b[0],844-b[1]),s=f.scale,lh=b[5];",
    "if(typeof lh==='number')lh=lh/s;else if(typeof lh==='string'&&/px$/.test(lh))lh=(parseFloat(lh)/s)+'px';",
    "return [p[0],p[1],b[2]/s,b[3]/s,b[4]/s,lh,b[6],b[7]]}",
    -- Inside the frame the offset is the canvas's rect less the frame's (both read now, in the same
    -- coordinates, so any page pan cancels out).
    "function at(e,b){var q=tmCss(b),c=document.getElementById('canvas').getBoundingClientRect(),h=e.parentNode,ox=0,oy=0;",
    "if(h&&h!==document.body&&h.getBoundingClientRect){var r=h.getBoundingClientRect();ox=r.left+h.clientLeft;oy=r.top+h.clientTop}",
    "e.style.left=(c.left-ox+q[0])+'px';e.style.top=(c.top-oy+q[1])+'px';e.style.width=q[2]+'px';",
    "e.style.height=q[3]+'px';e.style.fontSize=q[4]+'px';e.style.lineHeight=(typeof q[5]==='number'?q[5]+'px':q[5]);",
    "e.style.color=q[6];e.style.fontWeight=q[7];e.style.display='block'}",
  }
  local css = {}
  local els, specs = {}, {}
  local function js_value(v)
    if type(v) == "number" then return ("%.4f"):format(v) end
    return q(v)
  end
  for _, fd in ipairs(fields) do
    local id = group .. "-" .. fd.id
    local b = boxes[fd.id]
    local line_height = b.line_height or (b.px * 1.2)
    local box = ("[%.2f,%.2f,%.2f,%.2f,%.2f,%s,%s,%s]"):format(b.x, b.y, b.w, b.h, b.px, js_value(line_height),
      q(b.color or "#000"), q(b.weight or "400"))
    out[#out + 1] = ("(function(){var e=f(%s,%s,%s);e.maxLength=%d;e.placeholder=%s;e.setAttribute('aria-label',%s);"):format(
      q(id), q(fd.tag or "input"), q(group), fd.max or 524288, q(fd.placeholder or ""), q(fd.label or fd.placeholder or fd.id))
    if fd.password then out[#out + 1] = "e.type='password';"
    elseif fd.keyboard == "email" then
      out[#out + 1] = "e.type='email';e.setAttribute('inputmode','email');e.setAttribute('autocapitalize','none');"
        .. "e.setAttribute('autocorrect','off');e.spellcheck=false;"
    elseif fd.keyboard == "number" then
      out[#out + 1] = "e.setAttribute('data-kb','number');e.pattern='[0-9]*';e.setAttribute('inputmode','numeric');"
    end
    if fd.autocomplete then out[#out + 1] = ("e.autocomplete=%s;"):format(q(fd.autocomplete)) end
    -- A one-time code may arrive by paste or autofill with spaces or dashes ("123 456", "123-456"):
    -- keep the digits and never more than six, while the element still accepts a 12-char paste.
    if fd.digits or fd.autocomplete == "one-time-code" then
      out[#out + 1] = "function n(){var v=e.value.replace(/\\D/g,'').slice(0,6);if(v!==e.value)e.value=v}"
      out[#out + 1] = "e.addEventListener('input',n);e.addEventListener('change',n);"
    end
    out[#out + 1] = ("at(e,%s);"):format(box)
    -- A redraw must not disturb the field being typed in: assigning an equal value moves the caret
    -- to the end on some browsers, and re-focusing can drop a phone keyboard.
    if reset then out[#out + 1] = "if(e.value!=='')e.value='';" end
    if fd.value ~= nil then out[#out + 1] = ("var v=%s;if(e.value!==v)e.value=v;"):format(q(fd.value)) end
    if focus == fd.id then out[#out + 1] = "if(document.activeElement!==e)e.focus();" end
    out[#out + 1] = "})();"
    css[#css + 1] = "#" .. id .. "::placeholder"
    els[#els + 1] = ("%s:document.getElementById(%s)"):format(q(fd.id), q(id))
    specs[#specs + 1] = ("%s:%s"):format(q(fd.id), box)
  end
  -- Re-place every visible field from its GUI rect after a resize (the frame publishes new
  -- __tmScreen dimensions), without changing which groups are showing.
  out[#out + 1] = ("window.__tmFields[%s]={els:{%s},boxes:{%s}};"):format(q(group), table.concat(els, ","), table.concat(specs, ","))
  out[#out + 1] = "if(!window.__tmFieldLay){window.__tmFieldLay=function(){for(var g in window.__tmFields){var t=window.__tmFields[g];for(var k in t.boxes)if(t.els[k]&&t.els[k].style.display!=='none')at(t.els[k],t.boxes[k])}};window.addEventListener('resize',function(){window.__tmFieldLay()},false)}"
  out[#out + 1] = "window.__tmFieldLay();"
  local style = group .. "-style"
  -- The web leaves ::placeholder alone, so the browser's own grey (rgb(117, 117, 117)) applies; inherit
  -- plus .4 made the cream card show a much paler brown than the web (H2-38). 6b6b6b is 5.1:1 on the
  -- card (the UX review measured #757575 at 4.39:1).
  out[#out + 1] = ("if(!document.getElementById(%s)){var s=document.createElement('style');s.id=%s;s.textContent=%s;document.head.appendChild(s)}"):format(
    q(style), q(style), q(table.concat(css, ",") .. "{color:#6b6b6b;opacity:1}"))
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

-- Hides every field of a group without moving the page's focus (the cards change field by field).
function M.hide_group_js(group)
  return ("[].forEach.call(document.querySelectorAll('[id^=%s]'),function(e){e.style.display='none'})"):format(q(group .. "-"))
end

-- Hides only the group's fields that are not in keep_ids (the field ids still drawn), without
-- blurring anything: a field leaving the view is put away, a field being typed in stays mounted.
function M.hide_others_js(group, keep_ids)
  local keep = {}
  for _, id in ipairs(keep_ids) do keep[#keep + 1] = q(id) end
  return ("[].forEach.call(document.querySelectorAll('[id^=%s]'),function(e){"
    .. "if((e.tagName==='INPUT'||e.tagName==='TEXTAREA')&&[%s].indexOf(e.id)<0)e.style.display='none'})"):format(
    q(group .. "-"), table.concat(keep, ","))
end

-- The fields' values and the last key ("escape" | "submit" | ""), as JSON [v1, v2, ..., key]; the key is
-- taken (cleared) by reading it.
function M.read_js(group, fields)
  local parts = {}
  for _, fd in ipairs(fields) do parts[#parts + 1] = ("(document.getElementById(%s)||{}).value||''"):format(q(group .. "-" .. fd.id)) end
  -- With no fields (a card that is showing a sent/closed state) the answer is just [key], not [,key]:
  -- parse_read takes the key at #fields + 1.
  local values = #parts > 0 and ("[" .. table.concat(parts, ",") .. ",k]") or "[k]"
  return ("(function(){var k=(window.__tmKey||{})[%s]||'';if(window.__tmKey)window.__tmKey[%s]='';return JSON.stringify(%s)})()"):format(
    q(group), q(group), values)
end

-- Decoded read_js: { [id] = value }, key; nil when the page answered nothing usable.
function M.parse_read(fields, v)
  if type(v) ~= "table" then return nil end
  local values = {}
  for i, fd in ipairs(fields) do values[fd.id] = type(v[i]) == "string" and v[i] or "" end
  return values, v[#fields + 1] or ""
end

-- While the panel is open, Escape anywhere on the page (a field, the canvas, the page) is the panel's,
-- read through read_js; the engine's own "back" is then left alone so it never counts twice. Opening or
-- closing clears a key left from before.
function M.escape_js(group, open)
  return ("window.__tmKey=window.__tmKey||{};window.__tmOpen=window.__tmOpen||{};if(!window.__tmEsc){window.__tmEsc=1;"
    .. "document.addEventListener('keydown',function(ev){if(ev.key!=='Escape')return;for(var g in window.__tmOpen)"
    .. "if(window.__tmOpen[g]&&!window.__tmKey[g])window.__tmKey[g]='escape'},true)}window.__tmOpen[%s]=%s;window.__tmKey[%s]=''"):format(
    q(group), open and "true" or "false", q(group))
end

-- A screen that walks its own Tab order through canvas controls and page fields (the Studio) turns this
-- on: Tab in a field then stays in the page's field and is noted as "+<element id>" ("-" with Shift),
-- for take_tab_js, instead of the browser moving the focus in the page's own element order.
function M.tab_js(on)
  return "window.__tmFieldTabOn=" .. (on and "true" or "false") .. ";window.__tmFieldTab=''"
end

-- "<tab>|<id of the focused page element>", the Tab taken (cleared) by reading it.
function M.take_tab_js()
  return "(function(){var t=window.__tmFieldTab||'';window.__tmFieldTab='';var a=document.activeElement;return t+'|'+(a&&a.id||'')})()"
end

function M.focus_js(id)
  return ("(function(){var e=document.getElementById(%s);if(e)e.focus()})()"):format(q(id))
end

-- Gives the keys back to the game: the field loses the focus and the canvas takes it.
function M.blur_js()
  return "(function(){var a=document.activeElement;if(a&&a.id!=='canvas'&&a.blur)a.blur();var c=document.getElementById('canvas');if(c)c.focus()})()"
end

-- A field's characters, a cursor (1 = before the first, #chars + 1 = after the last) and the editing
-- helpers the installed-app fields use. HTML5's page inputs move their own caret.
local function chars(s)
  local out = {}
  for ch in s:gmatch("[^\128-\191][\128-\191]*") do out[#out + 1] = ch end
  return out
end
M.chars = chars

local function clamp_cursor(n, count) return math.max(1, math.min(count + 1, n)) end

function M.insert(text, cursor, typed, max)
  typed = (typed or ""):gsub("[%z\1-\31\127]", "")
  local list, add = chars(text), chars(typed)
  cursor = clamp_cursor(cursor or #list + 1, #list)
  if max then
    local room = max - #list
    if room <= 0 then return text, cursor end
    while #add > room do add[#add] = nil end
  end
  for i, ch in ipairs(add) do table.insert(list, cursor + i - 1, ch) end
  return table.concat(list), cursor + #add
end

function M.move(text, cursor, dir)
  local count = #chars(text)
  cursor = clamp_cursor(cursor or count + 1, count)
  if dir == "left" then cursor = cursor - 1
  elseif dir == "right" then cursor = cursor + 1
  elseif dir == "home" then cursor = 1
  elseif dir == "end" then cursor = count + 1 end
  return clamp_cursor(cursor, count)
end

function M.backspace_at(text, cursor)
  local list = chars(text)
  cursor = clamp_cursor(cursor or #list + 1, #list)
  if cursor <= 1 then return text, cursor end
  table.remove(list, cursor - 1)
  return table.concat(list), cursor - 1
end

function M.prefix(text, cursor)
  local list = chars(text)
  cursor = clamp_cursor(cursor or #list + 1, #list)
  return table.concat(list, "", 1, cursor - 1)
end

-- The caret a tap lands on: width_of(prefix) is the prefix's width in px. Picks the nearest gap.
function M.cursor_at(text, px, width_of)
  local list, at, best = chars(text), 1, math.huge
  for i = 0, #list do
    local d = math.abs(px - width_of(table.concat(list, "", 1, i)))
    if d < best then best, at = d, i + 1 end
  end
  return at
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

-- Installed-app fields over a panel that keeps its own value per field (the Studio). ---------------------
-- values is { [field id] = text }; fd is a field spec (the same ones place_js takes). No Defold calls.

-- The phone keyboard a field asks for: "password" | "email" | "number" | "default".
function M.native_kind(fd)
  if fd.password or fd.secret then return "password" end
  if fd.keyboard == "email" or fd.autocomplete == "email" then return "email" end
  if fd.keyboard == "number" then return "number" end
  return "default"
end

-- One keyboard event into fd's value (kind "text" with typed, "backspace" or "enter"; the length limit and
-- control-character stripping are M.edit's). Returns true when Enter submits a one-line field.
function M.native_edit(values, fd, kind, typed)
  local v, submit = M.edit(values[fd.id] or "", kind, typed, fd.max, fd.tag == "textarea")
  values[fd.id] = v
  return submit
end

-- The same answer parse_read gives the web path: { [id] = text } (every field, "" when empty) and the key.
function M.native_read(fields, values, key)
  local list = {}
  for i, fd in ipairs(fields) do list[i] = values and values[fd.id] or "" end
  list[#fields + 1] = key or ""
  return M.parse_read(fields, list)
end

-- A fresh values table for fields, taking seed[id] where it is a string, cut to the field's limit.
function M.native_seed(fields, seed)
  local values = {}
  for _, fd in ipairs(fields) do
    local v = seed and seed[fd.id]
    if type(v) ~= "string" then v = "" end
    local list = chars(v)
    while fd.max and #list > fd.max do list[#list] = nil end
    values[fd.id] = table.concat(list)
  end
  return values
end

-- The longest ending of text that is at most w wide (width_of measures a string): a one-line field shows
-- the end of what was typed, where the caret is.
function M.tail_fit(text, w, width_of)
  local list = chars(text)
  -- Binary search the first start that fits (a shorter ending is never wider).
  local lo, hi = 1, #list + 1
  while lo < hi do
    local mid = math.floor((lo + hi) / 2)
    if width_of(table.concat(list, "", mid)) > w then lo = mid + 1 else hi = mid end
  end
  return table.concat(list, "", lo)
end

-- The gui keyboard type for a field; g is Defold's gui table (kept out of this module's requires).
function M.keyboard_type(fd, g)
  local kind = M.native_kind(fd)
  return kind == "password" and g.KEYBOARD_TYPE_PASSWORD or kind == "email" and g.KEYBOARD_TYPE_EMAIL
    or kind == "number" and g.KEYBOARD_TYPE_NUMBER or g.KEYBOARD_TYPE_DEFAULT
end

-- shortcut: Defold has no keyboard-height API, so the native on-screen keyboard's top is an ESTIMATE
-- (iPhone: landscape ~57% of the screen height, portrait ~42%). Replace with the real value if Defold
-- ever sends a keyboard-height event. Returns the y (same unit as w/h, down from the top) of the
-- visible stage's bottom edge: h when the keyboard is down.
M.KEYBOARD_LANDSCAPE, M.KEYBOARD_PORTRAIT = 0.57, 0.42
function M.visible_bottom(w, h, keyboard_up)
  if not keyboard_up then return h end
  return h - h * ((w > h) and M.KEYBOARD_LANDSCAPE or M.KEYBOARD_PORTRAIT)
end

-- How far (layout px, >= 0) to translate the whole card UP so the focused field's bottom sits `margin`
-- above the keyboard top. 0 when the field already clears it. The card's top is kept at or below the
-- safe top when that is possible; when it is not, the field stays visible (its bottom reaches the
-- keyboard top) and the card top gives way.
function M.kb_lift(field_bottom, keyboard_top, margin, card_top, safe_top)
  if not (field_bottom and keyboard_top) then return 0 end
  margin, card_top, safe_top = margin or 0, card_top or 0, safe_top or 0
  local want = field_bottom + margin - keyboard_top
  if want <= 0 then return 0 end
  local shift = math.min(want, math.max(0, card_top - safe_top))
  local must = field_bottom - keyboard_top
  if shift < must then shift = must end
  return shift
end

-- What a native field draws: text (dots for a password, the end of a long line, a "|" caret while focused)
-- and whether it is the grey placeholder.
function M.native_shown(fd, text, focused, w, width_of)
  text = text or ""
  if text == "" and not focused then return fd.placeholder or "", true end
  local s = text
  if M.native_kind(fd) == "password" then s = ("\226\128\162"):rep(#chars(text)) end
  if fd.tag ~= "textarea" then
    local caret = focused and "|" or ""
    s = M.tail_fit(s .. caret, w, width_of)
    return s, false
  end
  return s .. (focused and "|" or ""), false
end

return M
