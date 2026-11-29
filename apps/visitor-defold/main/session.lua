-- State that outlives a room ([script] shared_state = 1 shares modules across collections).
-- gen: moves on every room change; anything asynchronous records it and drops its result if it moved.
-- hooks: test builds only (tiny.test_hooks = 1).
return { gen = 0, hooks = sys.get_config_int("tiny.test_hooks", 0) == 1 }
