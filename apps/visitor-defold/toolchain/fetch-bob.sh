#!/usr/bin/env bash
# Downloads bob.jar for Defold $DEFOLD_VERSION and the Java 25 runtime for this host into toolchain/; toolchain/java links to it.
set -euo pipefail
cd "$(dirname "$0")"
. ./versions.sh
# macOS ships a BSD sha256sum that can't check a list piped on stdin, so use shasum there.
sha256() { if [ "$(uname -s)" != Darwin ] && command -v sha256sum >/dev/null; then sha256sum "$@"; else shasum -a 256 "$@"; fi; }

if ! sha256 --status -c bob.sha256 2>/dev/null; then
  curl -fL --retry 3 -o bob.jar "$BOB_URL"
  sha256 -c bob.sha256
fi

if [ ! -x java ]; then
  curl -fL --retry 3 -o jre.tar.gz "$JRE_URL"
  echo "$JRE_SHA256  jre.tar.gz" | sha256 -c
  rm -rf jre && mkdir jre && tar -xzf jre.tar.gz -C jre --strip-components=1 && rm jre.tar.gz
  # macOS archives nest the runtime under Contents/Home.
  if [ -x jre/Contents/Home/bin/java ]; then ln -sfn jre/Contents/Home/bin/java java; else ln -sfn jre/bin/java java; fi
fi
./java -version 2>&1 | head -1
