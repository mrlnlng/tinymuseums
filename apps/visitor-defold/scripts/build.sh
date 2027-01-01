#!/usr/bin/env bash
# Release bundle for one platform: scripts/build.sh <html5|windows|android|ios> [out-dir]
# Every platform but html5 has native extensions (tmsecure/, extension-iac), so its engine is built on
# Defold's build server (BUILD_SERVER, default https://build.defold.com): bob sends the extensions' source.
# Output goes to dist/<platform>/ unless an out-dir is given. VARIANT=debug keeps engine and Lua logs
# (a release build prints nothing, not even script errors). SETTINGS=<file> overlays project settings, as
# bench/defold/test-hooks.settings does for the art-loading tests. TEST_SWITCHES=1 adds Settings' Admin mode
# (settings/test-switches.settings; the hooks settings turn it on too): gamma and dev builds only.
set -euo pipefail
cd "$(dirname "$0")/.."
toolchain/fetch-bob.sh >/dev/null
. toolchain/versions.sh

case "${1:-}" in
  html5)   platform=wasm-web ;;
  windows) platform=x86_64-win32 ;;
  android) platform=arm64-android ;;
  ios)     platform=arm64-ios ;;
  *) echo "usage: $0 <html5|windows|android|ios> [out-dir]" >&2; exit 2 ;;
esac
# html5 ends with a second, small build for the links that open a game (GAME_LINK=1, scripts/gen-web-input.mjs), in
# <out-dir>/game-link: scripts/stage-amplify-web.mjs serves it to them in place of the museum.
kind="${GAME_LINK:+-game-link}"
native=()
web=()
live=()
if [ "$1" = html5 ]; then
  # web.settings repeats game.project's custom_resources without the atelier's framed paintings: the page
  # serves those, from pieces/ below. (A settings file cannot hold a comment.)
  native=(--settings settings/web.settings --exclude-build-folder tmsecure)
  # Line A: the browser build gets a generated rooms component with the pond, atelier, member room and
  # studio proxies excluded and non-loaded logic proxies that keep every script, GUI script and Lua
  # module in the first download. The checked-in main/rooms.go and every native build are untouched.
  node scripts/gen-web-input.mjs
  web=(--settings "web-input/${GAME_LINK:+game-link/}bootstrap.settings")
  # Bob publishes the excluded resources into build/liveupdate; the bundle step below moves the zip
  # beside index.html and writes packs/manifest.json for the client. Bob writes that zip only when the
  # archive changes, so keep the previous one for the no-op incremental build (same inputs, same zip).
  previous_pack=""
  if [ -d "build/liveupdate$kind" ]; then
    previous_pack="$(find "build/liveupdate$kind" -maxdepth 1 -name '*.zip' -print -quit)"
    if [ -n "$previous_pack" ]; then
      cp -f "$previous_pack" "build/liveupdate$kind-previous.zip"
      previous_pack="$(pwd)/build/liveupdate$kind-previous.zip"
    fi
  fi
  rm -rf "build/liveupdate$kind"
  mkdir -p "build/liveupdate$kind"
  printf '[liveupdate]\nmode = Zip\nzip-filepath = %s\n' "$(pwd)/build/liveupdate$kind" > liveupdate.settings
  trap 'rm -f liveupdate.settings' EXIT
  live=(--liveupdate yes)
else
  native=(--build-server "${BUILD_SERVER:-https://build.defold.com}")
fi
# The build server returns an Android engine with full debug info (34 MB, about 3.4 MB of code), and bob
# bundles armv7 beside arm64 by default. The APK stores native libraries uncompressed, so both went into
# the download at full size: strip the engine and ship arm64 only (every Play device since 2019 runs it).
if [ "$1" = android ]; then
  native+=(--strip-executable --architectures arm64-android)
  # bob signs the APK with the jarsigner beside the java running it, and the fetched JRE has none. Any
  # JDK's jarsigner will do (bob itself needs Java 25, the signer does not): JARSIGNER=<path> or PATH's.
  if [ ! -x toolchain/jre/bin/jarsigner ]; then
    signer="${JARSIGNER:-$(command -v jarsigner || true)}"
    [ -n "$signer" ] || { echo "android needs a JDK's jarsigner: install one or set JARSIGNER" >&2; exit 2; }
    ln -sfn "$(readlink -f "$signer")" toolchain/jre/bin/jarsigner
  fi
fi
out="${2:-dist/$1}"
mkdir -p "$out"
set -x
# One build directory per platform: bob compiles shaders per target, and a shared build/default let an
# iOS build's shaders end up in an HTML5 bundle (the sprite shader failed to load).
bob() {
  toolchain/java -jar toolchain/bob.jar --platform "$platform" --variant "${VARIANT:-release}" --archive \
    --output "build/$platform$kind" \
    "${native[@]}" "${web[@]}" "${live[@]}" \
    ${SETTINGS:+--settings "$SETTINGS"} ${TEST_SWITCHES:+--settings settings/test-switches.settings} \
    --bundle-output "$out" "$@"
}
if [ "$1" != android ]; then
  bob resolve build bundle
  # The rooms' music and the pond Ipod's song are page audio on html5, kept out of the archive so the
  # first download does not grow (tools/export-audio.mjs writes them; native plays no room tracks yet).
  if [ "$1" = html5 ]; then
    # Line A: the excluded room resources, served beside index.html. The split writes the stable
    # packs/<name>.zip names, then the manifest (bytes, digest, engine marker) the client reads before
    # it downloads anything.
    packs="$out/TinyMuseums/packs"
    rm -rf "$packs"
    mkdir -p "$packs"
    pack="$(find "build/liveupdate$kind" -maxdepth 1 -name '*.zip' -print -quit)"
    if [ -z "$pack" ] && [ -n "$previous_pack" ] && [ -f "$previous_pack" ]; then
      pack="$previous_pack"
      echo "bob republished no liveupdate zip (no resource change); reusing $pack"
    fi
    [ -n "$pack" ] || { echo "bob published no liveupdate pack" >&2; exit 2; }
    # Line A: Bob publishes one zip for the whole split. game.graph.json says which deferred resource
    # belongs to which pack (scripts/pack-shape.mjs documents them).
    node scripts/split-liveupdate-pack.mjs "$pack" "build/$platform$kind/game.graph.json" "$packs" "$DEFOLD_VERSION" ${GAME_LINK:+pond,odyssey}
    rm -f "build/liveupdate$kind-previous.zip"
    for pack in "$packs"/*.zip; do
      node scripts/liveupdate-manifest.mjs "$pack" "$(basename "$pack" .zip)" "$DEFOLD_VERSION" "$packs/manifest.json"
    done
    # The same resources in the same places every build, so a release leaves most of a visitor's copy good.
    node scripts/order-archive.mjs "$out/TinyMuseums" "build/$platform$kind/game.graph.json"
    node scripts/base-archive.mjs "$out/TinyMuseums" "build/$platform$kind/game.graph.json" --check
    if [ -n "${GAME_LINK:-}" ]; then exit; fi
    # Beside index.html (bob writes the bundle into $out/TinyMuseums), as the page asks for audio/music/<name>.ogg.
    music="$out/TinyMuseums/audio/music"
    mkdir -p "$music"
    for name in atelier pond room pond-song odyssey-beach odyssey-sea; do cp -f "assets/audio/music/$name.ogg" "$music/"; done
    # The hall streams its NPC sheets and scenery art by page-relative URL (main/npcs/npcs.script,
    # lua/hall.lua): /pieces/npc-<id>-<walk|idle>.png and /pieces/scenery-<name>@<tier>.png. bob only
    # bundles referenced resources, so these unreferenced PNGs never reached the release bundle and
    # every NPC/door/scenery request 404ed (the labs mapped /pieces to assets/pieces and hid it). The
    # paintings stay on the live media route (image.pngUrls); only the page-served art is copied here.
    pieces="$out/TinyMuseums/pieces"
    mkdir -p "$pieces"
    cp -f assets/pieces/npc-*.png "$pieces/"
    cp -f assets/pieces/scenery-*.png "$pieces/"
    # The atelier's framed paintings, for the viewer (main/atelier/atelier.script page_picture).
    for name in bruce-painting-garden-framed bruce-painting-pond-framed cheese-shark-viewer cheese-pigeons-viewer brioche-frame kiki-frame; do
      cp -f "assets/atelier/$name.png" "$pieces/scenery-atelier-$name.png"
    done
    # The toolbar's page-served art: the owner's SVGs, their rasterized copies, the ui atlas home/
    # settings art, the stamp and Percy's idle frame. web/engine_template.html asks for toolbar/.
    toolbar="$out/TinyMuseums/toolbar"
    mkdir -p "$toolbar"
    cp -f assets/toolbar/*.png assets/toolbar/*.svg "$toolbar/"
    # The browser controls use the same outlined artwork as the in-game GUI.
    for name in box_pink btn_pill_cream btn_round_cream btn_round_pink i_home i_gear i_mail; do
      cp -f "assets/dobo/$name.png" "$toolbar/"
    done
    # The large sideways cast button belongs to the page and uses the same fishing artwork as the GUI.
    fishing_ui="$out/TinyMuseums/fishing-ui"
    mkdir -p "$fishing_ui"
    cp -f assets/pond/fishing-ui/{reel-wheel,icon-hook,icon-rod}.png assets/pond/fish-net.png "$fishing_ui/"
    cp -f assets/dobo/btn_round_{pink,turquoise,yellow}.png "$fishing_ui/"
    GAME_LINK=1 scripts/build.sh html5 "$out/game-link"
  fi
  exit
fi
# bob's Android bundler copies <output>/assets/ into the APK's assets/, which is meant for Android asset
# files. Our resource folder is also called /assets, so its compiled copies (11 MB, all already in
# game.arcd) went in loose beside the archive. Bundle in a second call with that folder moved aside.
bob resolve build
compiled="build/$platform/assets"
trap 'mv "$compiled.bundling" "$compiled"' EXIT
mv "$compiled" "$compiled.bundling"
bob bundle
