# Icing on Top: playing and building it

The bakery is a game inside the museum client (`apps/visitor-defold`), over the hall. It opens from the
computer in the hall ("Icing on Top") or straight from an address ending in `?play=bakery`.

## Play it on this computer

From the repo root. The first two lines are needed once, the build again after a change (about half a minute).

```bash
npm ci
apps/visitor-defold/toolchain/fetch-bob.sh
apps/visitor-defold/scripts/build.sh html5
node apps/visitor-defold/scripts/stage-museum.mjs 4173 apps/visitor-defold/dist/html5/TinyMuseums
```

Then open <http://localhost:4173/museum?play=bakery>. In WSL, use the same address in the Windows browser. Ctrl+C stops it.

This is the real release bundle. The hall's paintings, the member and the stamps are stand-ins from the script, so
no database or other server is needed; other visitors and the chat are not there. The bakery's own save is in the
browser, per address: `localhost:4173` and `127.0.0.1:4173` have separate saves.

- Leaving the game takes `?play=bakery` out of the address, so a reload stays in the hall. A reload while playing comes
  back to the game.
- `http://localhost:4173/museum` opens the hall alone; the computer is by the guest board.

A new player's first order is a lesson: an arrow points at each step and the clock stands still. The first order with
toppings teaches those. A save from before the lessons skips them; Pause, then "Show me how" plays them again.

## Builds

From `apps/visitor-defold`:

| Target | Command | Notes |
|---|---|---|
| Browser | `scripts/build.sh html5` | `dist/html5/TinyMuseums`. The bakery's art and sound are `packs/bakery.zip`, fetched when it is first opened. |
| Desktop (Windows, the Steam target) | `SETTINGS=<overlay> VARIANT=debug scripts/build.sh windows dist/windows-debug` | Needs the internet: the engine is built on Defold's build server. |
| iOS | `.claude/skills/build-ios-ipa/SKILL.md` | Unsigned `.ipa`; the skill has the exact steps. |

Without a server overlay a native build has no paintings or visitors; the iOS skill shows the overlay's lines
(`api_base` and `art_base`), and the same file works for Windows. Native builds carry the bakery's art inside, so there is
no download, and they have no address: open the game from the computer.

## Checks

```bash
cd apps/visitor-defold
toolchain/build-luajit.sh && scripts/test.sh
SETTINGS=bench/defold/test-hooks.settings scripts/build.sh html5 dist/html5-hooks
rm -rf /tmp/bakery-staged && node scripts/stage-amplify-web.mjs dist/html5-hooks/TinyMuseums /tmp/bakery-staged
node scripts/lab-bakery.mjs /tmp/bakery-staged /tmp/bakery-shots   # both ways in, retry, both ways up, leaving; about 40 s
```
