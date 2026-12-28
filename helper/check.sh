#!/bin/sh
# Refuses to publish unless helper/bin/cuetake-capture was built, for arm64 and x86_64, from this commit.
set -eu
cd "$(dirname "$0")"
fail() { echo "$1: run bun run build:helper on this commit" >&2; exit 1; }
[ "$(cat bin/built-from 2>/dev/null || true)" = "$(git rev-parse HEAD)" ] || fail "the helper was not built from this commit"
# An older SDK builds without a word a helper that hears no bars in music.
otool -L bin/cuetake-capture | grep -q MusicUnderstanding || fail "the helper was built without the macOS 27 SDK"
for arch in arm64 x86_64; do
  lipo -archs bin/cuetake-capture | grep -qw "$arch" || fail "the helper lacks $arch"
done
