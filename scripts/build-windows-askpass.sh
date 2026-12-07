#!/bin/sh
set -eu

cd "$(dirname "$0")/../src/ssh/windows-askpass"

# Zig 0.15.2 cross-compiles the checked-in helpers for the npm package.
zig cc -target x86_64-windows-gnu -Os -s -Wall -Wextra -Werror \
  -o askpass-x64.exe askpass.c -ladvapi32 -lshell32
zig cc -target aarch64-windows-gnu -Os -s -Wall -Wextra -Werror \
  -o askpass-arm64.exe askpass.c -ladvapi32 -lshell32
