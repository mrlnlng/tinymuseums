# Pinned toolchain. fetch.sh downloads each of these and refuses anything whose sha256 differs.
DEFOLD_VERSION=1.14.1
DEFOLD_SHA1=ee283d4dad9fa451dd6399d83602e1dc25133681  # engine/editor build of 1.14.1 (d.defold.com/stable/info.json)
BOB_URL=https://d.defold.com/archive/stable/$DEFOLD_SHA1/bob/bob.jar

# Bob 1.14.1 is class-file 69 (built with Temurin 25.0.4.1): it needs Java 25; the system Java 21 cannot run it.
case "$(uname -s)-$(uname -m)" in
  Linux-x86_64)   JRE_ARCH=x64_linux;     JRE_SHA256=1731a34baadec5479258ea0202e4d5d865d2efeee60cb0c7d7eb056fe96ca219 ;;
  Linux-aarch64)  JRE_ARCH=aarch64_linux; JRE_SHA256=34828cbb93ed31c281c84ecb31ddab655d11a802f263c1fc019d42e9e0230fed ;;
  Darwin-x86_64)  JRE_ARCH=x64_mac;       JRE_SHA256=099cbc182af99ab454991a4230f0bdbf2b2ee3f61ce462d637aceaa12709380d ;;
  Darwin-arm64)   JRE_ARCH=aarch64_mac;   JRE_SHA256=5b02bcc908da092e7e00b9772d4f9bbb87f44a60b7c90f7cf5a91a1d98f37e1b ;;
  *) echo "no pinned Java 25 runtime for $(uname -s)-$(uname -m)" >&2; exit 1 ;;
esac
JRE_URL=https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.4.1%2B1/OpenJDK25U-jre_${JRE_ARCH}_hotspot_25.0.4.1_1.tar.gz

LUAJIT_COMMIT=ea9eb7edb5eac4a9d175d74523db34fac0fa5180  # v2.1 branch, 2026-10-30
LUAJIT_URL=https://github.com/LuaJIT/LuaJIT/archive/$LUAJIT_COMMIT.tar.gz
