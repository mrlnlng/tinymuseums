#!/usr/bin/env bash
# Builds the shell for the iOS Simulator (no signing) and zips App.app for Appetize.
# Runs on macOS with Xcode; Codemagic calls it from the ios-shell-appetize workflow.
set -euo pipefail

if [ "$(uname)" != "Darwin" ]; then
  echo "build-sim.sh needs macOS with Xcode (this is $(uname))." >&2
  exit 1
fi

cd "$(dirname "$0")"

npx cap sync ios

xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Debug \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/derived \
  CODE_SIGNING_ALLOWED=NO \
  build

APP=build/derived/Build/Products/Debug-iphonesimulator/App.app
ZIP=build/TinyMuseum-sim.zip
rm -f "$ZIP"
ditto -c -k --sequesterRsrc --keepParent "$APP" "$ZIP"
echo "Simulator build: $(pwd)/$ZIP"
