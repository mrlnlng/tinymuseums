---
name: build-ios-ipa
description: "Use when asked to build, rebuild or refresh the Tiny Museums iOS app (.ipa) from the latest gamma branch for phone testing. Builds origin/gamma in a clean git worktree with the gamma server settings and copies the IPA to apps/visitor-defold/dist/ios-debug/. Covers the mistakes that make paintings, NPCs and buttons silently fail."
---

# Build the Tiny Museums iOS IPA (from origin/gamma)

Output: `apps/visitor-defold/dist/ios-debug/Tiny Museums.ipa`. It is **unsigned**; the owner signs and installs it with iloader. You cannot test it on a device unless the iPhone is plugged in (see "Read the phone log").

## Two rules that prevent a dead app

1. **Always pass the server settings overlay.** A native build with no `api_base` / `art_base` cannot load paintings or NPCs, and buttons look dead. A plain `scripts/build.sh ios` produces exactly that broken app.
2. **Always use `VARIANT=debug`** for test builds. A release build prints nothing, not even Lua errors, so a failure cannot be diagnosed.

Never hand the owner `dist/ios/Tiny Museums.ipa`. That is the old plain release build with no server settings. Only `dist/ios-debug/` is the right folder. Say the full path when you hand it over.

## Steps

Build from the pushed tip in a throwaway worktree. The owner's working tree has uncommitted edits and unpushed commits that must not leak in, and must not be touched.

```bash
cd /home/shan/tiny-museum
S=<scratchpad dir>                      # any temp dir outside the repo
git fetch -q origin gamma
git log --oneline -1 origin/gamma       # report this commit to the owner

printf '[tiny]\napi_base = https://gamma.d1wkk955zsue1z.amplifyapp.com/\nart_base = https://gamma.d1wkk955zsue1z.amplifyapp.com/__defold/\n[network]\nhttp_cache_enabled = 0\n' > $S/ios-net.settings

git worktree add --detach $S/gamma-ios origin/gamma
cd $S/gamma-ios/apps/visitor-defold
SETTINGS=$S/ios-net.settings VARIANT=debug scripts/build.sh ios dist/ios-debug > $S/ios-debug.log 2>&1; echo EXIT $?

cp "dist/ios-debug/Tiny Museums.ipa" /home/shan/tiny-museum/apps/visitor-defold/dist/ios-debug/
cd /home/shan/tiny-museum && git worktree remove --force $S/gamma-ios && git worktree prune
```

- The build takes about 1-2 minutes. `scripts/build.sh` downloads bob.jar and Java 25 on first run in a fresh worktree, and sends the native extensions to Defold's build server (needs internet).
- Run it in the background if your tool has a timeout; wait for `EXIT 0`.
- Check the overlay took effect: `strings "dist/ios-debug/Tiny Museums.app/game.projectc" | grep api_base` must print the amplifyapp URL.
- If the owner asks for the working tree or their unpushed commits instead, ask which source they want (origin/gamma, origin/gamma merged with local commits, or the tree as-is) before building. Default is origin/gamma.

## Verify before saying "done"

- `EXIT 0` in the log and the `.ipa` exists with a fresh timestamp.
- The `api_base` check above.
- Server is up: `curl -s -o /dev/null -w '%{http_code}\n' -A TinyMuseums 'https://gamma.d1wkk955zsue1z.amplifyapp.com/api/hall?stable=1&after=0&limit=2'` prints 200.

Report: the commit built, the full IPA path and size, that it is unsigned, and that it was not run on a device. Do not claim it works until the owner has installed it.

## If the owner says paintings / NPCs / buttons are broken

First ask which IPA file they installed. The usual cause is the wrong file (`dist/ios/` instead of `dist/ios-debug/`).

## Read the phone log (iPhone plugged in over USB)

```bash
idevice_id -l                                   # lists the phone if connected
timeout 60 idevicesyslog -p TinyMuseums > $S/sys.log 2>&1
```

Ask the owner to force-quit and reopen the app during the capture; the app prints most lines at startup. Engine and script lines look like `TinyMuseums[pid] <Notice>: DEBUG:SCRIPT: ...`. If a capture has no such lines at all, the installed app is not a debug build (wrong file). Filter UIKit noise with `grep -v UIKitCore`.

## Facts

- Project: `apps/visitor-defold` (Defold, bob 1.14.1). `apps/visitor-defold/REPORT.md` has the toolchain details.
- Signing is not done here; the CI signing workflow `.github/workflows/defold-ios.yml` is separate.
- Release IPA (no logs): same command without `VARIANT=debug`, still with the overlay.
