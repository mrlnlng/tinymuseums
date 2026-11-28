# Pinned toolchain. fetch.sh downloads each of these and refuses anything whose sha256 differs.
DEFOLD_VERSION=1.14.1
DEFOLD_SHA1=ee283d4dad9fa451dd6399d83602e1dc25133681  # engine/editor build of 1.14.1 (d.defold.com/stable/info.json)
BOB_URL=https://d.defold.com/archive/stable/$DEFOLD_SHA1/bob/bob.jar

# Bob 1.14.1 is class-file 69 (built with Temurin 25.0.4.1): it needs Java 25; the system Java 21 cannot run it.
JRE_URL=https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.4.1%2B1/OpenJDK25U-jre_x64_linux_hotspot_25.0.4.1_1.tar.gz

LUAJIT_COMMIT=ea9eb7edb5eac4a9d175d74523db34fac0fa5180  # v2.1 branch, 2026-10-30
LUAJIT_URL=https://github.com/LuaJIT/LuaJIT/archive/$LUAJIT_COMMIT.tar.gz
