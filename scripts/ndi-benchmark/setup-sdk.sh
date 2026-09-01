#!/usr/bin/env bash
# Download and extract NDI SDK v6 for Linux into scripts/ndi-benchmark/vendor/ndi-sdk.
# Windows/macOS: set NDI_SDK_DIR to an already-installed SDK instead.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
VENDOR="$ROOT/vendor"
SDK_DIR="$VENDOR/ndi-sdk"
TMP="${TMPDIR:-/tmp}/versai-ndi-sdk-$$"

mkdir -p "$VENDOR"
if [[ -f "$SDK_DIR/include/Processing.NDI.Lib.h" ]]; then
  echo "NDI SDK already present at $SDK_DIR"
  exit 0
fi

mkdir -p "$TMP"
cd "$TMP"
URL="https://downloads.ndi.tv/SDK/NDI_SDK_Linux/Install_NDI_SDK_v6_Linux.tar.gz"
echo "Downloading $URL ..."
curl -L "$URL" -f --retry 5 -o Install_NDI_SDK_v6_Linux.tar.gz
tar -xzf Install_NDI_SDK_v6_Linux.tar.gz
yes | PAGER=cat ./Install_NDI_SDK_v6_Linux.sh >/dev/null
rm -rf "$SDK_DIR"
mv "NDI SDK for Linux" "$SDK_DIR"
rm -rf "$TMP"
echo "Installed NDI SDK to $SDK_DIR"
ls -la "$SDK_DIR/lib/"*"/libndi.so"* 2>/dev/null | head -20
