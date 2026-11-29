-- The installed app's member session, shared by every room ([script] shared_state = 1). Written only by
-- main/account/account.script; rooms read it and reload their member when version moves.
return { token = nil, member = nil, version = 0 }
