local T = require "lua.text_input"

local FIELDS = {
  { id = "message", tag = "textarea", max = 280, placeholder = "Write your note…", label = "Your note" },
  { id = "name", tag = "input", max = 40, placeholder = "Your name", autocomplete = "name" },
}
local BOX = { x = 1, y = 2, w = 3, h = 4, px = 16, line_height = "1.2", color = "#000", weight = "400" }

local function has(s, part) ok(s:find(part, 1, true), part .. " in " .. s) end

test("text input: the installed-app cursor inserts, moves by character and backspaces where it sits", function()
  local text, cursor = "abc", 4
  text, cursor = T.insert(text, 2, "XY", 10); eq(text, "aXYbc"); eq(cursor, 4)
  text, cursor = T.insert(text, cursor, "é", 10); eq(text, "aXYébc"); eq(cursor, 5)
  eq(T.move(text, cursor, "left"), 4); eq(T.move(text, cursor, "right"), 6)
  eq(T.move(text, cursor, "home"), 1); eq(T.move(text, 3, "end"), 7)
  eq(T.prefix("aébc", 3), "aé")
  text, cursor = T.backspace_at("aébc", 3); eq(text, "abc"); eq(cursor, 2)
  eq(T.backspace_at("abc", 1), "abc")
  text, cursor = T.insert("abc", 2, "12", 5); eq(text, "a12bc"); eq(cursor, 4)
  eq(T.insert("abc", 4, "x", 3), "abc")
  local widths = { 0, 5, 11 }
  eq(T.cursor_at("ab", 6, function(prefix) return widths[#prefix + 1] or 99 end), 2)
end)

test("text input: the page's fields are made once per group and id, laid over the canvas", function()
  local js = T.place_js("tm-gb", FIELDS, { message = BOX, name = BOX }, true, "message")
  has(js, 'f("tm-gb-message","textarea","tm-gb")'); has(js, 'f("tm-gb-name","input","tm-gb")')
  has(js, "e.maxLength=280;"); has(js, 'e.placeholder="Write your note…"'); has(js, 'e.autocomplete="name"')
  has(js, "at(e,[1.00,2.00,3.00,4.00,16.00,\"1.2\",\"#000\",\"400\"])")
  has(js, "e.value='';"); has(js, "e.focus();")
  has(js, '#tm-gb-message::placeholder,#tm-gb-name::placeholder{color:#6b6b6b;opacity:1}')
  -- The boxes (and the font size and a px line-height) are GUI design units; the page converts
  -- them through the frame's window and adds the canvas's own page offset. A unitless line-height
  -- and "normal" scale with the font and are left alone.
  has(js, 'function tmCss(b){var f=window.__tmScreen')
  has(js, 'var p=f.toCss(b[0],844-b[1])')
  has(js, 'b[2]/s,b[3]/s,b[4]/s,lh,b[6],b[7]')
  has(js, "if(typeof lh==='number')lh=lh/s")
  has(js, "/px$/.test(lh)")
  has(js, "e.style.fontSize=q[4]+'px'")
  has(js, "e.style.lineHeight=(typeof q[5]==='number'?q[5]+'px':q[5])")
  has(js, "var q=tmCss(b),c=document.getElementById('canvas').getBoundingClientRect()")
  -- The fields sit in the game's frame, offset from it by the canvas's place in it, so a phone's
  -- keyboard panning the page moves them with the canvas (they were page-fixed and lagged behind).
  has(js, "function host(){return document.getElementById('app-container')||document.body}")
  has(js, "if(e.parentNode!==h)h.appendChild(e);e.style.position=h===document.body?'fixed':'absolute'")
  has(js, "var r=h.getBoundingClientRect();ox=r.left+h.clientLeft;oy=r.top+h.clientTop")
  has(js, "e.style.left=(c.left-ox+q[0])+'px';e.style.top=(c.top-oy+q[1])+'px'")
  ok(not js:find("document.body.appendChild", 1, true), "fields are not appended to the page body")
  has(js, 'window.__tmFields["tm-gb"]={els:{"message":document.getElementById("tm-gb-message")')
  has(js, 'window.__tmFieldLay=function(){')
  has(js, "window.addEventListener('resize'")
  local again = T.place_js("tm-gb", FIELDS, { message = BOX, name = BOX }, false, nil)
  ok(not again:find("e.value=''", 1, true) and not again:find("e.focus()", 1, true))
end)

test("text input: hiding the fields that left keeps the listed ones and never blurs", function()
  local js = T.hide_others_js("tm-sheet", { "tm-sheet-code" })
  has(js, "document.querySelectorAll('[id^=\"tm-sheet-\"]')")
  has(js, '["tm-sheet-code"].indexOf(e.id)<0')
  has(js, "e.style.display='none'")
  ok(not js:find("blur", 1, true), "hide_others_js never blurs")
  has(T.hide_others_js("tm-sheet", {}), "[]")
end)

test("text input: a redraw only sets a differing value and never refocuses the active field", function()
  local js = T.place_js("tm-sheet", { { id = "code", max = 6, value = "123" } }, { code = BOX }, false, "code")
  has(js, 'var v="123";if(e.value!==v)e.value=v;')
  has(js, "if(document.activeElement!==e)e.focus();")
  local reset = T.place_js("tm-sheet", { { id = "code", max = 6 } }, { code = BOX }, true, nil)
  has(reset, "if(e.value!=='')e.value='';")
end)

test("text input: reading takes the values and the last key; a bad answer is nothing", function()
  has(T.read_js("tm-chat", { { id = "line" } }), '(document.getElementById("tm-chat-line")||{}).value')
  -- A card with no fields still has to report Escape/Enter (bug card after sending).
  has(T.read_js("tm-gb", {}), "JSON.stringify([k])")
  local none, key = T.parse_read({}, { "escape" })
  eq(next(none), nil); eq(key, "escape")
  local v, key = T.parse_read(FIELDS, { "hello", "Lab", "submit" })
  eq(v.message, "hello"); eq(v.name, "Lab"); eq(key, "submit")
  eq(T.parse_read(FIELDS, nil), nil)
  has(T.escape_js("tm-gb", true), 'window.__tmOpen["tm-gb"]=true')
  has(T.hide_js("tm-gb", FIELDS), '["tm-gb-message","tm-gb-name"]')
end)

test("text input: an installed app types up to the limit, backspaces a whole character, Enter submits one line", function()
  local v, submit = T.edit("ab", "text", "cé\1", 3)
  eq(v, "abc"); eq(submit, false)
  eq((T.edit("né", "backspace")), "n")
  v, submit = T.edit("hi", "enter", nil, 40, false)
  eq(v, "hi"); eq(submit, true)
  v, submit = T.edit("hi", "enter", nil, 40, true)
  eq(v, "hi\n"); eq(submit, false)
  eq((T.edit("abc", "enter", nil, 3, true)), "abc")
end)

test("text input: a sheet email is a lowercase email field, a password stays a password", function()
  local js = T.place_js("tm-sheet", {
    { id = "email", max = 320, autocomplete = "email", keyboard = "email" },
    { id = "password", max = 128, password = true, autocomplete = "current-password" },
  }, { email = BOX, password = BOX }, false, nil)
  has(js, "e.type='email';e.setAttribute('inputmode','email');")
  has(js, "e.setAttribute('autocapitalize','none');e.setAttribute('autocorrect','off');e.spellcheck=false;")
  has(js, 'e.autocomplete="email"')
  has(js, "e.type='password';")
  has(js, 'e.autocomplete="current-password"')
end)

test("text input: a number field (birth month, year) asks the phone for its number pad", function()
  local js = T.place_js("tm-sheet", {
    { id = "month", max = 2, keyboard = "number", placeholder = "Month" },
  }, { month = BOX }, false, nil)
  has(js, "e.setAttribute('data-kb','number');e.pattern='[0-9]*';e.setAttribute('inputmode','numeric');")
end)

test("text input: an email field asks for the email keyboard and never capitalises or corrects", function()
  local js = T.place_js("tm-sheet", {
    { id = "email", max = 320, autocomplete = "email", keyboard = "email" },
  }, { email = BOX }, false, nil)
  has(js, "e.type='email';e.setAttribute('inputmode','email');")
  has(js, "e.setAttribute('autocapitalize','none');e.setAttribute('autocorrect','off');e.spellcheck=false;")
  has(js, 'e.autocomplete="email"')
end)

test("text input: a one-time code is numeric, autocompleted and normalised to six digits on paste", function()
  local js = T.place_js("tm-sheet", {
    { id = "code", max = 12, keyboard = "number", autocomplete = "one-time-code" },
  }, { code = BOX }, false, nil)
  -- Raw paste may be up to 12 characters ("123 456", "123-456"); the field strips the rest.
  has(js, "e.maxLength=12;")
  has(js, "e.setAttribute('data-kb','number');e.pattern='[0-9]*';e.setAttribute('inputmode','numeric');")
  has(js, 'e.autocomplete="one-time-code"')
  has(js, "e.value.replace(/\\D/g,'').slice(0,6)")
  has(js, "e.addEventListener('input',n);e.addEventListener('change',n);")
end)

test("text input: a field draws at the card's own scale (the page's maximum-scale=1 stops iOS focus zoom)", function()
  local small = { x = 1, y = 2, w = 3, h = 4, px = 13, line_height = "1.2", color = "#000", weight = "400" }
  local js = T.place_js("tm-sheet", {
    { id = "month", max = 2, keyboard = "number", placeholder = "Month" },
  }, { month = small }, false, nil)
  has(js, "e.style.fontSize=q[4]+'px'")
  assert(not js:find("Math.max(16", 1, true), "no 16 px floor: it doubles field text on a half-scale sideways card")
end)
