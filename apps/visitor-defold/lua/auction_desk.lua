local M = {}

function M.state(data)
  if type(data) ~= "table" or type(data.price) ~= "number" or type(data.paintings) ~= "table" then return nil end
  local state = { price = data.price, paintings = {} }
  for _, painting in ipairs(data.paintings) do
    if type(painting) == "table" and type(painting.id) == "string" then
      local title = type(painting.title) == "string" and painting.title ~= "" and painting.title or "Untitled"
      state.paintings[#state.paintings + 1] = { id = painting.id, title = title }
    end
  end
  return state
end

function M.speech(view, selected, state)
  if view == "sold" then return "Thank you! It will look wonderful in my gallery." end
  if view == "offer" then
    return ("Thank you for bringing me %s! I can give you %d stamps for it."):format(selected.title, state.price)
  end
  if state and #state.paintings == 0 then return "Bring me a painting when you finish one!" end
  return "Hello, artist! Which painting would you like to sell to me?"
end

return M
