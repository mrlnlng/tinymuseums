# Tiny Museum iOS shell

A Capacitor app that opens the web visitor in a native iOS web view. It has no
game code of its own: `capacitor.config.ts` points it at a deployed site.

- **Which site it loads:** `CAP_SERVER_URL`, defaulting to gamma
  (`https://gamma.d1wkk955zsue1z.amplifyapp.com`). To see local changes live, run
  `cloudflared tunnel --url http://localhost:3000` and build with
  `CAP_SERVER_URL=https://….trycloudflare.com`.
- **Orientation:** iPhone is portrait only, matching the web visitor
  (`PLAY_SIDEWAYS = false` in `apps/web/src/shared/lib/screen-scale.ts`). The app's
  orientation is still an open owner decision.
- **Offline:** `www/index.html` is the fallback page shown without a connection.

## Building

Building needs macOS with Xcode. Nobody here works on a Mac, so the Codemagic
workflow `ios-shell-appetize` in `mharis337/tiny-museum-ios-sessions` runs
`npm run build:sim` (`scripts/build-sim.sh`) and uploads the Simulator build to
Appetize. Simulator builds are unsigned and need no Apple Developer account.

`npm run sync` (`cap sync ios`) works on Linux too, after a change to the config
or to Capacitor plugins.
