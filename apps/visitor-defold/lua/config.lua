-- The slice of apps/web/src/features/hall/scene/config.ts that movement and the camera read.
-- Values are copied verbatim; keep them in step with the TS until the web visitor is retired.
return {
  world = { viewHeight = 6.4, minVisibleWidth = 3.6, floorTopRatio = 0.7766 },
  character = {
    height = 1.36, centerY = 0.12, z = 0.7,
    followStartDistance = 0.7, followStopDistance = 0.05, arriveSeconds = 0.5, maxTrailDistance = 4.8,
  },
  move = { maxSpeed = 2.4, maxScrollSpeed = 7.0, damping = 7.0, walkSpeed = 3.4, keyAccel = 40, lookAhead = 0.3 },
  jump = {
    height = 0.55, gravity = 22, crouchSeconds = 0.07, landSeconds = 0.22,
    squash = 0.14, stretch = 0.1, landSquash = 0.16,
    combo = { count = 4, heightMultiplier = 1.35, speedMultiplier = 1.15, windowSeconds = 1.1 },
  },
}
