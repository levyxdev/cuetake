#!/bin/sh
# Clones the projects docs/references.md links to into references/, or brings them up to date: the latest version
# only, without the files an agent would load as its own instructions. A change made in a clone is discarded.
set -eu
cd "$(dirname "$0")/.."
mkdir -p references
export GIT_TERMINAL_PROMPT=0 GIT_LFS_SKIP_SMUDGE=1
sync() {
  dir="references/${1##*/}"
  if [ ! -d "$dir/.git" ]; then git clone -q --depth 1 --filter=blob:none --no-checkout "$1.git" "$dir"; else git -C "$dir" fetch -q --depth 1 origin HEAD && git -C "$dir" update-ref --no-deref HEAD FETCH_HEAD; fi
  set -- '/*' '!CLAUDE.md' '!AGENTS.md' '!.claude/'
  # Its films' media alone is over 3 GB.
  [ "$dir" = references/cinetic-films ] && set -- "$@" '!*.mp4' '!*.mov' '!*.webm' '!*.wav' '!*.gif' '!*.png' '!*.zip'
  git -C "$dir" sparse-checkout set --no-cone "$@"
  git -C "$dir" reset -q --hard
  echo "$dir $(git -C "$dir" log -1 --format='%h %cs')"
}
pids=
for url in $(grep -oE 'https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+' docs/references.md | sort -u); do sync "$url" & pids="$pids $!"; done
failed=0
for pid in $pids; do wait "$pid" || failed=1; done
exit $failed
