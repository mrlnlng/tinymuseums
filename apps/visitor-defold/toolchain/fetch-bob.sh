#!/usr/bin/env bash
# Downloads bob.jar for Defold $DEFOLD_VERSION and the Java 25 runtime it needs into toolchain/.
set -euo pipefail
cd "$(dirname "$0")"
. ./versions.sh

if ! sha256sum --status -c bob.sha256 2>/dev/null; then
  curl -fL --retry 3 -o bob.jar "$BOB_URL"
  sha256sum -c bob.sha256
fi

if [ ! -x jre/bin/java ]; then
  curl -fL --retry 3 -o jre.tar.gz "$JRE_URL"
  sha256sum -c jre.sha256
  rm -rf jre && mkdir jre && tar -xzf jre.tar.gz -C jre --strip-components=1 && rm jre.tar.gz
fi
jre/bin/java -version 2>&1 | head -1
